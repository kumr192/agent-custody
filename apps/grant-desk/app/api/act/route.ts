import { act } from "@/lib/desk";
import { jsonError, readJson, rejectWrite } from "@/lib/guard";
import type { ActInput, ToolName } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOOLS = new Set<ToolName>(["Bash", "Read", "WebFetch"]);
const PATH = /^(README\.md|package\.json)$/;

function inputOf(body: unknown): ActInput | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "The body must be a JSON object.";
  const record = body as Record<string, unknown>;
  if (typeof record.tool !== "string" || !TOOLS.has(record.tool as ToolName)) return "Choose Bash, Read, or WebFetch.";
  const tool = record.tool as ToolName;
  if (tool === "WebFetch") return { tool };
  if (tool === "Read") {
    if (typeof record.path !== "string" || !PATH.test(record.path)) return "Read README.md or package.json.";
    return { tool, path: record.path };
  }
  if (typeof record.command !== "string") return "Name the command.";
  const command = record.command;
  if (command.length < 1 || command.length > 180) return "The command must be 1 to 180 characters.";
  if (/[\u0000-\u001f\u007f]/.test(command)) return "The command cannot contain control characters.";
  return { tool, command };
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
