import { info } from "@/lib/desk";
import { jsonError } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return Response.json(await info(), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("grant desk failed to start", error);
    return jsonError(503, "The desk could not start. Try again in a moment.");
  }
}
