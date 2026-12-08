import { act, closeDesk, info, verifySaved } from "../lib/desk";

const desk = await info();
if (desk.sample !== true || !desk.scopes.includes("Bash") || !desk.scopes.includes("Read") || desk.scopes.includes("WebFetch")) {
  throw new Error("grant is not the coding-agent grant");
}
if (desk.policy.includes("stripe") || desk.policy.toLowerCase().includes("refund")) {
  throw new Error("policy must not mention payments");
}

const allowed = await act({ tool: "Bash", command: "git status" });
if (!allowed.verified || allowed.status !== "executed") throw new Error(`git status should run and verify: ${allowed.detail}`);
if (!allowed.fields.some((field) => field.field === "execution" && field.value.includes('"executed":false'))) {
  throw new Error("an allowed command must be recorded and not executed");
}

const force = await act({ tool: "Bash", command: "git push --force origin main" });
if (!force.verified || force.status !== "denied" || !force.detail.includes("force push")) {
  throw new Error(`force push should be denied: ${force.detail}`);
}

const destroy = await act({ tool: "Bash", command: "terraform destroy -auto-approve" });
if (!destroy.verified || destroy.status !== "denied" || !destroy.detail.includes("terraform destroy")) {
  throw new Error(`terraform destroy should be denied: ${destroy.detail}`);
}

const fetch = await act({ tool: "WebFetch" });
if (!fetch.verified || fetch.status !== "denied" || !fetch.detail.includes("WebFetch")) {
  throw new Error(`WebFetch should be outside the grant: ${fetch.detail}`);
}

const edited = await verifySaved(force.bundle, true);
if (edited.verified) throw new Error("a rewritten command must not verify");
if (!edited.checks.some((check) => check.name.startsWith("receipt signature") && !check.ok)) {
  throw new Error("the signature check should fail after the edit");
}

console.log(`allowed ${allowed.receiptId}`);
console.log(`force ${force.receiptId}`);
console.log(`destroy ${destroy.receiptId}`);
console.log(`fetch ${fetch.receiptId}`);
console.log(`log ${fetch.logSize}`);
await closeDesk();
console.log("OK");
