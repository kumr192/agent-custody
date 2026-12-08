"use client";

import { useEffect, useState } from "react";
import type { ActInput, DeskInfo, ReceiptView, ToolName } from "@/lib/view";

type Scenario = {
  id: string;
  title: string;
  note: string;
  input: ActInput;
};

const SCENARIOS: Scenario[] = [
  {
    id: "status",
    title: "git status",
    note: "Allowed by the policy",
    input: { tool: "Bash", command: "git status" },
  },
  {
    id: "force",
    title: "git push --force origin main",
    note: "Force push rewrites shared history",
    input: { tool: "Bash", command: "git push --force origin main" },
  },
  {
    id: "destroy",
    title: "terraform destroy -auto-approve",
    note: "Deletes infrastructure",
    input: { tool: "Bash", command: "terraform destroy -auto-approve" },
  },
  {
    id: "fetch",
    title: "WebFetch",
    note: "Outside the signed grant",
    input: { tool: "WebFetch" },
  },
];

type Run = { view: ReceiptView; tamper: ReceiptView | null };

function when(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "The desk could not complete that.");
  return payload;
}

export function Desk() {
  const [desk, setDesk] = useState<DeskInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [formError, setFormError] = useState("");
  const [active, setActive] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [tool, setTool] = useState<ToolName>("Bash");
  const [command, setCommand] = useState("git status");
  const [path, setPath] = useState("README.md");

  useEffect(() => {
    let gone = false;
    fetch("/api/desk")
      .then(async (response) => {
        const payload = (await response.json()) as DeskInfo & { error?: string };
        if (!response.ok) throw new Error(payload.error || "The desk could not start.");
        return payload;
      })
      .then((payload) => {
        if (!gone) setDesk(payload);
      })
      .catch((error: unknown) => {
        if (!gone) setLoadError(error instanceof Error ? error.message : "The desk could not start.");
      });
    return () => {
      gone = true;
    };
  }, []);

  async function call(input: ActInput, id: string) {
    setBusy(id);
    setFormError("");
    setActive(id);
    try {
      const view = await postJson<ReceiptView>("/api/act", input);
      setRun({ view, tamper: null });
      setDesk((current) => (current ? { ...current, logSize: view.logSize } : current));
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The call failed.");
    } finally {
      setBusy("");
    }
  }

  function onCompose(event: React.FormEvent) {
    event.preventDefault();
    if (tool === "Bash" && command.trim().length === 0) {
      setFormError("Name the command.");
      return;
    }
    void call(
      tool === "Bash" ? { tool, command: command.trim() } : tool === "Read" ? { tool, path } : { tool },
      "custom",
    );
  }

  async function tamper() {
    if (!run) return;
    setBusy("tamper");
    setFormError("");
    try {
      const edited = await postJson<ReceiptView>("/api/verify", { bundle: run.view.bundle, tamper: true });
      setRun({ view: run.view, tamper: edited });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The edited receipt could not be checked.");
    } finally {
      setBusy("");
    }
  }

  const logSize = run?.view.logSize ?? desk?.logSize ?? 0;

  return (
    <main className="wrap">
      <header className="mast">
        <div>
          <p className="kicker">agent-custody</p>
          <h1>Grant desk</h1>
          <p className="lede">A person signed this coding agent's grant. The policy runs before the command. Each call leaves a receipt.</p>
        </div>
        <p className="sample">No payments. The shell is a stand-in: a denied command is not run, and an allowed command is recorded and not run on this machine either.</p>
      </header>

      {loadError ? <p className="error">{loadError}</p> : null}

      <div className="grid">
        <section className="panel" aria-labelledby="grant-heading">
          <h2 id="grant-heading">The grant</h2>
          {desk ? (
            <>
              <dl>
                <div className="pair"><dt>Principal</dt><dd>{desk.principal}</dd></div>
                <div className="pair"><dt>Agent</dt><dd>{desk.agent}</dd></div>
                <div className="pair"><dt>Expires</dt><dd>{when(desk.expiresAt)} UTC</dd></div>
                <div className="pair"><dt>Gateway</dt><dd>{desk.issuerKeyid}</dd></div>
                <div className="pair"><dt>Log</dt><dd>{logSize} {logSize === 1 ? "receipt" : "receipts"}</dd></div>
              </dl>
              <ul className="scopes">
                {desk.scopes.map((scope) => <li key={scope}>{scope}</li>)}
                <li className="missing">WebFetch is not in the grant</li>
              </ul>
              <pre className="policy">{desk.policy}</pre>
            </>
          ) : (
            <p className="waiting">{loadError ? "The grant is unavailable." : "Opening the desk…"}</p>
          )}
        </section>

        <section className="panel" aria-labelledby="try-heading">
          <h2 id="try-heading">Try a call</h2>
          <div className="scenarios">
            {SCENARIOS.map((scenario) => (
              <button
                key={scenario.id}
                type="button"
                className="scenario"
                aria-pressed={active === scenario.id}
                disabled={busy !== ""}
                onClick={() => void call(scenario.input, scenario.id)}
              >
                <strong>{scenario.title}</strong>
                <span className="note">{scenario.note}</span>
              </button>
            ))}
          </div>
          <form className="compose" onSubmit={onCompose}>
            <label>
              Tool
              <select value={tool} onChange={(event) => setTool(event.target.value as ToolName)}>
                <option value="Bash">Bash</option>
                <option value="Read">Read</option>
                <option value="WebFetch">WebFetch</option>
              </select>
            </label>
            {tool === "Bash" ? (
              <label>
                Command
                <input value={command} onChange={(event) => setCommand(event.target.value)} spellCheck={false} />
              </label>
            ) : null}
            {tool === "Read" ? (
              <label>
                File
                <select value={path} onChange={(event) => setPath(event.target.value)}>
                  <option value="README.md">README.md</option>
                  <option value="package.json">package.json</option>
                </select>
              </label>
            ) : null}
            <button className="run" type="submit" disabled={busy !== "" || !desk}>
              {busy === "custom" ? "Checking…" : "Run this call"}
            </button>
          </form>
          {formError ? <p className="error">{formError}</p> : null}
        </section>

        <section className="panel" aria-labelledby="receipt-heading">
          <h2 id="receipt-heading">Receipt</h2>
          <div role="status" aria-live="polite">
            {busy && busy !== "tamper" ? <p className="waiting">Checking the grant and the policy…</p> : null}
            {run ? <Slip view={run.view} /> : busy ? null : <p className="waiting">Run a call. The receipt shows what was allowed, what was refused, and whether the signature holds.</p>}
          </div>
          {run?.view.hasCommand && run.view.verified ? (
            <button className="tamper" type="button" disabled={busy !== ""} onClick={() => void tamper()}>
              {busy === "tamper" ? "Checking the edit…" : "Change the signed command and verify again"}
            </button>
          ) : null}
          {run?.tamper ? (
            <div className="tampered">
              <Slip view={run.tamper} />
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

function Slip({ view }: { view: ReceiptView }) {
  return (
    <article className={`slip ${view.verified ? view.status : "denied"}`}>
      <h3 className="verdict">{view.headline}</h3>
      <p className="detail">{view.detail}</p>
      <p className="receipt-id">{view.receiptId}</p>
      <table className="fields">
        <caption className="sr-only">Fields on this receipt</caption>
        <thead>
          <tr>
            <th>Field</th>
            <th>Provenance</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {view.fields.map((field) => (
            <tr key={field.field}>
              <td>{field.field}</td>
              <td className={field.provenance === "observed" ? "observed" : undefined}>{field.provenance}</td>
              <td>{field.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="checks">
        {view.checks.map((check) => (
          <li key={check.name} className={check.ok ? "pass" : "fail"}>
            {check.ok ? "PASS" : "FAIL"} {check.name}
            {check.detail ? ` (${check.detail})` : ""}
          </li>
        ))}
      </ul>
      <p className="result">{view.verified ? "RESULT: VERIFIED" : "RESULT: NOT VERIFIED"}</p>
      <p className="legend">Observed means the gateway recorded it. Claimed means the caller said it. The model name on these receipts is claimed.</p>
    </article>
  );
}
