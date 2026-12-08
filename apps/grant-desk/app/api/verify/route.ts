import { verifySaved } from "@/lib/desk";
import { jsonError, readJson, rejectWrite } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const rejected = rejectWrite(request);
  if (rejected) return rejected;
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError(400, "The body must be a JSON object.");
  const record = body as Record<string, unknown>;
  if (record.tamper !== undefined && record.tamper !== true) return jsonError(400, "tamper must be true when it is set.");
  try {
    return Response.json(await verifySaved(record.bundle, record.tamper === true), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "that is not a receipt" || message === "this receipt has no command to change") return jsonError(400, message);
    console.error("grant desk verify failed", error);
    return jsonError(500, "The receipt could not be checked. Try again.");
  }
}
