import { act } from "@/lib/desk";
import { jsonError, readJson, rejectWrite } from "@/lib/guard";
import type { ActInput, ToolName } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOOLS = new Set<ToolName>(["stripe.refund", "stripe.payout", "customer.lookup"]);
const CUSTOMER = /^cust_[a-z0-9_]{1,40}$/;

function inputOf(body: unknown): ActInput | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "The body must be a JSON object.";
  const record = body as Record<string, unknown>;
  if (typeof record.tool !== "string" || !TOOLS.has(record.tool as ToolName)) return "Choose a refund, a payout, or a customer lookup.";
  const tool = record.tool as ToolName;
  let customerId: string | undefined;
  if (record.customerId !== undefined) {
    if (typeof record.customerId !== "string" || !CUSTOMER.test(record.customerId)) return "Customer ids look like cust_123.";
    customerId = record.customerId;
  }
  if (tool !== "stripe.payout" && !customerId) return "Name the customer.";
  let amountPence: number | undefined;
  if (record.amountPence !== undefined) {
    if (typeof record.amountPence !== "number" || !Number.isInteger(record.amountPence) || record.amountPence < 0 || record.amountPence > 100_000_000) {
      return "Amount must be a whole number of pence, up to £1,000,000.";
    }
    amountPence = record.amountPence;
  }
  if (tool !== "customer.lookup" && amountPence === undefined) return "Name the amount in pence.";
  return { tool, ...(customerId ? { customerId } : {}), ...(amountPence !== undefined ? { amountPence } : {}) };
}

export async function POST(request: Request): Promise<Response> {
  const rejected = rejectWrite(request);
  if (rejected) return rejected;
  const body = await readJson(request);
  if (body === null) return jsonError(400, "The body is not JSON, or it is too large.");
  const input = inputOf(body);
  if (typeof input === "string") return jsonError(400, input);
  try {
    return Response.json(await act(input), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("grant desk call failed", error);
    return jsonError(500, "The call could not be recorded. Try again.");
  }
}
