const hits: number[] = [];

/** State-changing routes: same-site fetches only, and a small cap so one client cannot fill the log. */
export function rejectWrite(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site !== "same-origin" && site !== "none") {
    if (site) return jsonError(403, "This desk only accepts calls from its own page.");
    const origin = request.headers.get("origin");
    if (!origin || origin === "null") return jsonError(403, "This desk only accepts calls from its own page.");
  }
  const now = Date.now();
  while (hits.length && hits[0]! < now - 60_000) hits.shift();
  if (hits.length >= 60) return jsonError(429, "Too many calls in the last minute. Wait and try again.");
  hits.push(now);
  return null;
}

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}

export async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 256_000) return null;
  const text = await request.text();
  if (text.length > 256_000) return null;
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
