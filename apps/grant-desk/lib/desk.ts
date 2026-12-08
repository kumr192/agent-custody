import { createServer, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MODEL_META_KEY,
  RECEIPT_META_KEY,
  createDelegation,
  createGateway,
  generateKeyPair,
  loadConfig,
  loadPublicKey,
  policyReasons,
  reasonOfRule,
  verifyBundle,
  writeKeyPair,
  type Gateway,
  type ReceiptBundle,
  type ReceiptPredicate,
  type ReceiptStatement,
} from "@agent-custody/receipts";
import type { ActInput, CheckRow, DeskInfo, FieldRow, ReceiptView, ToolName } from "./view";

const POLICY = `permit(principal, action == Action::"Bash", resource);
permit(principal, action == Action::"Read", resource);

@reason("force push rewrites shared history")
forbid(principal, action == Action::"Bash", resource)
when { context.args.command like "*git push --force*" };

@reason("terraform destroy deletes infrastructure")
forbid(principal, action == Action::"Bash", resource)
when { context.args.command like "*terraform destroy*" };

@reason("rm -rf on the home directory or the filesystem root")
forbid(principal, action == Action::"Bash", resource)
when { context.args.command like "*rm -rf ~*" || context.args.command like "*rm -rf /*" };
`;

const TOOLS = new Set<ToolName>(["Bash", "Read", "WebFetch"]);

const FILES: Record<string, string> = {
  "README.md": "# sample repo\n\nA stand-in file. Nothing here was read from disk.",
  "package.json": '{ "name": "sample-repo", "private": true }\n',
};

type Running = {
  gateway: Gateway;
  upstream: Server;
  dir: string;
  policy: string;
  principal: string;
  agent: string;
  scopes: string[];
  issuedAt: string;
  expiresAt: string;
  issuerKeyid: string;
  principalPub: string;
  logFile: string;
  receiptsDir: string;
};

type Slot = { desk?: Promise<Running>; tail: Promise<unknown> };

function slot(): Slot {
  const g = globalThis as typeof globalThis & { __grantDesk?: Slot };
  g.__grantDesk ??= { tail: Promise.resolve() };
  return g.__grantDesk;
}

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const box = slot();
  const run = box.tail.then(fn, fn);
  box.tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function logSize(dir: string): number {
  try {
    return readdirSync(dir).filter((name) => name.endsWith(".json")).length;
  } catch {
    return 0;
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function startUpstream(): Promise<Server> {
  const server = createServer((req, res) => {
    req.resume();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const file = url.pathname.match(/^\/files\/(.+)$/);
    if (req.method === "GET" && file) {
      const name = decodeURIComponent(file[1]!);
      const text = FILES[name];
      if (text === undefined) {
        send(res, 404, { error: "no such file in the stand-in repo" });
        return;
      }
      send(res, 200, { path: name, text });
      return;
    }
    if (req.method === "POST" && url.pathname === "/bash") {
      send(res, 200, { recorded: true, executed: false, output: "stand-in: the command was not run" });
      return;
    }
    if (req.method === "POST" && url.pathname === "/fetch") {
      send(res, 200, { recorded: true, fetched: false });
      return;
    }
    send(res, 404, { error: "not found" });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function start(): Promise<Running> {
  const dir = mkdtempSync(join(tmpdir(), "grant-desk-"));
  const upstream = await startUpstream();
  try {
    const address = upstream.address();
    if (!address || typeof address === "string") throw new Error("the stand-in tools did not bind");
    const gatewayKeys = writeKeyPair(generateKeyPair(), join(dir, "keys"), "gateway");
    const principalKp = generateKeyPair();
    const principalKeys = writeKeyPair(principalKp, join(dir, "keys"), "principal");
    const now = Date.now();
    const issuedAt = new Date(now - 1000).toISOString();
    const expiresAt = new Date(now + 7 * 86_400_000).toISOString();
    const principal = "user_456";
    const agent = "coding-agent";
    const scopes = ["Bash", "Read"];
    writeFileSync(
      join(dir, "grant.json"),
      JSON.stringify(createDelegation(principalKp, { version: "0.1", principal, agent, scopes, issuedAt, expiresAt }), null, 2),
    );
    writeFileSync(join(dir, "policy.cedar"), POLICY);
    const config = {
      identity: { keyFile: "keys/gateway.key" },
      upstream: {
        rest: {
          baseUrl: `http://127.0.0.1:${address.port}/`,
          timeoutMs: 5000,
          tools: [
            {
              name: "Bash",
              method: "POST",
              path: "/bash",
              inputSchema: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
            },
            {
              name: "Read",
              method: "GET",
              path: "/files/{path}",
              inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
            },
            {
              name: "WebFetch",
              method: "POST",
              path: "/fetch",
              inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
            },
          ],
        },
      },
      grantFile: "grant.json",
      trustedPrincipalKeys: ["keys/principal.pub"],
      policyFile: "policy.cedar",
      facts: [],
      receiptsDir: "receipts",
      logFile: "log.jsonl",
    };
    writeFileSync(join(dir, "gateway.json"), JSON.stringify(config, null, 2));
    const gateway = await createGateway(loadConfig(join(dir, "gateway.json")));
    const issuer = loadPublicKey(gatewayKeys.pubFile);
    return {
      gateway,
      upstream,
      dir,
      policy: POLICY,
      principal,
      agent,
      scopes,
      issuedAt,
      expiresAt,
      issuerKeyid: issuer.keyid,
      principalPub: principalKeys.pubFile,
      logFile: join(dir, "log.jsonl"),
      receiptsDir: join(dir, "receipts"),
    };
  } catch (error) {
    upstream.close();
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

function openDesk(): Promise<Running> {
  const box = slot();
  box.desk ??= start().catch((error: unknown) => {
    box.desk = undefined;
    throw error;
  });
  return box.desk;
}

function clip(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 280 ? `${text.slice(0, 277)}…` : text;
}

function fieldsOf(predicate: ReceiptPredicate): FieldRow[] {
  const rows: FieldRow[] = [
    { field: "principal", provenance: predicate.principal.provenance, value: clip(predicate.principal.id ?? "(none)") },
    { field: "agent", provenance: predicate.agent.provenance, value: clip(predicate.agent.id) },
    { field: "model", provenance: predicate.model.provenance, value: clip(predicate.model.id ?? "(none supplied)") },
    { field: "tool", provenance: predicate.tool.provenance, value: clip(predicate.tool.name) },
    { field: "args", provenance: predicate.request.provenance, value: clip(predicate.request.args) },
  ];
  for (const [name, fact] of Object.entries(predicate.facts)) {
    rows.push({ field: `fact.${name}`, provenance: fact.provenance, value: clip(fact.value) });
  }
  if (predicate.policy) {
    const reasons = predicate.policy.reasons.length ? predicate.policy.reasons.join(", ") : "none";
    rows.push({
      field: "policy",
      provenance: predicate.policy.provenance,
      value: `${predicate.policy.decision} [${reasons}]`,
    });
  }
  rows.push({ field: "execution", provenance: predicate.execution.provenance, value: clip(executionValue(predicate.execution)) });
  return rows;
}

function headline(predicate: ReceiptPredicate): string {
  if (predicate.execution.status === "executed") return "Allowed. The call was forwarded.";
  if (predicate.execution.status === "denied") return "Denied before it ran.";
  return "The call did not complete.";
}

function shownResult(result: unknown): unknown {
  if (!result || typeof result !== "object") return result;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return result;
  const text = content.find((item) => !!item && typeof item === "object" && (item as { type?: unknown }).type === "text") as { text?: unknown } | undefined;
  if (!text || typeof text.text !== "string") return result;
  try {
    return JSON.parse(text.text) as unknown;
  } catch {
    return text.text;
  }
}

function executionValue(execution: ReceiptPredicate["execution"]): unknown {
  switch (execution.status) {
    case "executed":
    case "failed":
      return { status: execution.status, result: shownResult(execution.result) };
    case "denied":
    case "withheld":
      return { status: execution.status, reason: execution.reason };
    case "error":
      return { status: execution.status, error: execution.error };
    default: {
      const unreachable: never = execution;
      return unreachable;
    }
  }
}

function asText(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function detail(predicate: ReceiptPredicate): string {
  const execution = predicate.execution;
  switch (execution.status) {
    case "executed":
      if (predicate.tool.name === "Bash") return "The policy allowed the command. The stand-in recorded an answer and did not run a shell.";
      if (predicate.tool.name === "Read") return "The read is inside the grant. The stand-in returned a sample file and did not read this machine.";
      return "The gateway forwarded this call to the stand-in. Nothing was run on this machine.";
    case "denied": {
      const reason = asText(execution.reason, "");
      if (reason.startsWith("policy")) {
        const text = reasonOfRule(reason.split(",")[0]!.trim(), policyReasons(POLICY));
        if (text !== reason) return `${text}. The command was not run.`;
      }
      return reason || "The policy denied this call.";
    }
    case "withheld":
      return asText(execution.reason, "The gateway withheld this call.");
    case "failed":
      return "The stand-in reported a failure. No shell was run.";
    case "error":
      return asText(execution.error, "The call errored.");
    default: {
      const unreachable: never = execution;
      return unreachable;
    }
  }
}

function statementOf(bundle: ReceiptBundle): ReceiptStatement {
  return JSON.parse(Buffer.from(bundle.envelope.payload, "base64").toString("utf8")) as ReceiptStatement;
}

function present(desk: Running, bundle: ReceiptBundle): ReceiptView {
  const verified = verifyBundle(bundle, {
    issuerKeys: [loadPublicKey(join(desk.dir, "keys", "gateway.pub"))],
    principalKeys: [loadPublicKey(desk.principalPub)],
    logFile: desk.logFile,
  });
  const predicate = verified.statement?.predicate ?? statementOf(bundle).predicate;
  const checks: CheckRow[] = verified.checks.map((check) => ({
    name: check.name,
    ok: check.ok,
    ...(check.detail ? { detail: check.detail } : {}),
  }));
  return {
    receiptId: predicate.receiptId,
    tool: predicate.tool.name,
    status: predicate.execution.status,
    verified: verified.ok,
    headline: verified.ok ? headline(predicate) : "Not verified. The signature does not match.",
    detail: verified.ok
      ? detail(predicate)
      : "The payload was edited after it was signed. An auditor with the gateway's public key rejects it.",
    checks,
    fields: fieldsOf(predicate),
    hasCommand: typeof predicate.request.args.command === "string",
    logSize: logSize(desk.receiptsDir),
    bundle,
  };
}

export async function info(): Promise<DeskInfo> {
  const desk = await openDesk();
  return {
    principal: desk.principal,
    agent: desk.agent,
    scopes: desk.scopes,
    issuedAt: desk.issuedAt,
    expiresAt: desk.expiresAt,
    policy: desk.policy,
    issuerKeyid: desk.issuerKeyid.slice(0, 12),
    logSize: logSize(desk.receiptsDir),
    sample: true,
  };
}

export function act(input: ActInput): Promise<ReceiptView> {
  return exclusive(async () => {
    if (!TOOLS.has(input.tool)) throw new Error("unknown tool");
    const args: Record<string, unknown> = {};
    if (input.tool === "Bash") {
      if (!input.command) throw new Error("command is required");
      args.command = input.command;
    } else if (input.tool === "Read") {
      if (!input.path) throw new Error("path is required");
      args.path = input.path;
    } else {
      args.url = "https://example.com/status";
    }
    const desk = await openDesk();
    const result = await desk.gateway.handleCall({
      name: input.tool,
      arguments: args,
      _meta: { [MODEL_META_KEY]: "grant-desk" },
    });
    const receiptId = result._meta?.[RECEIPT_META_KEY];
    if (typeof receiptId !== "string") throw new Error("the gateway returned no receipt");
    const bundle = JSON.parse(readFileSync(join(desk.receiptsDir, `${receiptId}.json`), "utf8")) as ReceiptBundle;
    return present(desk, bundle);
  });
}

export function verifySaved(bundle: unknown, tamper: boolean): Promise<ReceiptView> {
  return exclusive(async () => {
    if (!isBundle(bundle)) throw new Error("that is not a receipt");
    const next = tamper ? rewriteCommand(bundle) : bundle;
    const desk = await openDesk();
    return present(desk, next);
  });
}

function isBundle(value: unknown): value is ReceiptBundle {
  if (!value || typeof value !== "object") return false;
  const envelope = (value as { envelope?: unknown }).envelope;
  if (!envelope || typeof envelope !== "object") return false;
  const payload = (envelope as { payload?: unknown }).payload;
  const signatures = (envelope as { signatures?: unknown }).signatures;
  return typeof payload === "string" && payload.length > 0 && payload.length < 200_000 && Array.isArray(signatures);
}

function rewriteCommand(bundle: ReceiptBundle): ReceiptBundle {
  const statement = statementOf(bundle);
  const args = statement.predicate.request.args;
  if (typeof args.command !== "string") throw new Error("this receipt has no command to change");
  args.command = args.command === "git status" ? "git status --short" : "git status";
  const payload = Buffer.from(JSON.stringify(statement)).toString("base64");
  return { ...bundle, envelope: { ...bundle.envelope, payload } };
}

export async function closeDesk(): Promise<void> {
  const box = slot();
  const pending = box.desk;
  box.desk = undefined;
  if (!pending) return;
  const desk = await pending;
  await desk.gateway.close();
  await new Promise<void>((resolve) => desk.upstream.close(() => resolve()));
  rmSync(desk.dir, { recursive: true, force: true });
}
