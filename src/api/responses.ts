/** An answer in JSON. Figures may be drafts, so nothing on the way may keep a copy. */
export function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** A refusal that says in plain words what is wrong. */
export function problem(status: number, text: string, headers?: Record<string, string>) {
  return json(status, { problem: text }, headers);
}

/** Runs an endpoint. If it fails, the caller learns only that it did; the reason goes to the log. */
export async function answer(endpoint: () => Promise<Response>): Promise<Response> {
  try {
    return await endpoint();
  } catch (error) {
    // Only where it went wrong. An error from the database also has fields that hold values, such as
    // the hash of a token.
    console.error("A request failed.", error instanceof Error ? error.stack : "Unknown error");
    return problem(500, "Something went wrong on our side.");
  }
}
