"use client";

import { useEffect, useState } from "react";
import type { ActInput, DeskInfo, ReceiptView, ToolName } from "@/lib/view";

type Scenario = {
  id: string;
  title: string;
  who: string;
  note: string;
  input: ActInput;
};

const SCENARIOS: Scenario[] = [
  {
    id: "ok",
    title: "Refund £500",
    who: "Alex Rivera, verified",
    note: "Under the limit",
    input: { tool: "stripe.refund", customerId: "cust_123", amountPence: 50_000 },
  },
  {
    id: "limit",
    title: "Refund £5,000",
    who: "Alex Rivera, verified",
    note: "Over the £1,000 limit",
    input: { tool: "stripe.refund", customerId: "cust_123", amountPence: 500_000 },
  },
  {
    id: "unverified",
    title: "Refund £500",
    who: "Sam Okonkwo, not verified",
    note: "The gateway looks the customer up",
    input: { tool: "stripe.refund", customerId: "cust_999", amountPence: 50_000 },
  },
  {
    id: "payout",
    title: "Payout £200",
    who: "The provider would take it",
    note: "Outside the signed grant",
    input: { tool: "stripe.payout", amountPence: 20_000 },
  },
];

type Run = { view: ReceiptView; tamper: ReceiptView | null };

function when(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

function poundsInput(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const pence = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(pence) || pence > 100_000_000) return null;
  return pence;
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
  const [tool, setTool] = useState<ToolName>("stripe.refund");
  const [customerId, setCustomerId] = useState("cust_123");
  const [pounds, setPounds] = useState("500.00");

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
    const amountPence = tool === "customer.lookup" ? undefined : poundsInput(pounds);
    if (amountPence === null) {
      setFormError("Enter a pound amount with at most two decimal places.");
      return;
    }
    void call(
      {
        tool,
        ...(tool === "stripe.payout" ? {} : { customerId }),
        ...(amountPence === undefined ? {} : { amountPence }),
      },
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
          <p className="lede">A person signed this agent's grant. The policy runs before the payment. Each call leaves a receipt.</p>
        </div>
        <p className="sample">Sample customers and a stand-in payments API. The grant, the policy decision, and the signature are real.</p>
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
                <li className="missing">stripe.payout is not in the grant</li>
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
                <span className="who">{scenario.who}</span>
              </button>
            ))}
          </div>
          <form className="compose" onSubmit={onCompose}>
            <label>
              Tool
              <select value={tool} onChange={(event) => setTool(event.target.value as ToolName)}>
                <option value="stripe.refund">stripe.refund</option>
                <option value="stripe.payout">stripe.payout</option>
                <option value="customer.lookup">customer.lookup</option>
              </select>
            </label>
            {tool === "stripe.payout" ? null : (
              <label>
                Customer
                <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  {(desk?.customers ?? []).map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name} · {customer.verified ? "verified" : "not verified"}
                    </option>
                  ))}
                  {desk ? null : <option value="cust_123">Alex Rivera · verified</option>}
                </select>
              </label>
            )}
            {tool === "customer.lookup" ? null : (
              <label>
                Amount in pounds
                <input inputMode="decimal" value={pounds} onChange={(event) => setPounds(event.target.value)} />
              </label>
            )}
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
          {run?.view.hasAmount && run.view.verified ? (
            <button className="tamper" type="button" disabled={busy !== ""} onClick={() => void tamper()}>
              {busy === "tamper" ? "Checking the edit…" : "Change the signed amount to £5 and verify again"}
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
