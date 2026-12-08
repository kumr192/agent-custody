import { act, closeDesk, info, verifySaved } from "../lib/desk";

const desk = await info();
if (desk.sample !== true || !desk.scopes.includes("stripe.refund") || desk.scopes.includes("stripe.payout")) {
  throw new Error("grant is not the support-agent grant");
}

const allowed = await act({ tool: "stripe.refund", customerId: "cust_123", amountPence: 50_000 });
if (!allowed.verified || allowed.status !== "executed") throw new Error(`£500 refund should run and verify: ${allowed.detail}`);

const over = await act({ tool: "stripe.refund", customerId: "cust_123", amountPence: 500_000 });
if (!over.verified || over.status !== "denied") throw new Error(`£5,000 refund should be denied and verify: ${over.detail}`);

const unverified = await act({ tool: "stripe.refund", customerId: "cust_999", amountPence: 50_000 });
if (!unverified.verified || unverified.status !== "denied") throw new Error(`unverified customer should be denied: ${unverified.detail}`);
if (!unverified.fields.some((field) => field.field === "fact.customer" && field.value.includes('"verified":false'))) {
  throw new Error("the gateway should record the customer fact it looked up");
}

const payout = await act({ tool: "stripe.payout", amountPence: 20_000 });
if (!payout.verified || payout.status !== "denied" || !payout.detail.includes("stripe.payout")) {
  throw new Error(`payout should be outside the grant: ${payout.detail}`);
}

const edited = await verifySaved(allowed.bundle, true);
if (edited.verified) throw new Error("a rewritten amount must not verify");
if (!edited.checks.some((check) => check.name.startsWith("receipt signature") && !check.ok)) {
  throw new Error("the signature check should fail after the edit");
}

console.log(`allowed ${allowed.receiptId}`);
console.log(`over limit ${over.receiptId}`);
console.log(`unverified ${unverified.receiptId}`);
console.log(`payout ${payout.receiptId}`);
console.log(`log ${payout.logSize}`);
await closeDesk();
console.log("OK");
