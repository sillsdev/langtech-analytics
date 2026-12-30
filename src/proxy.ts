import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/security/headers";

/** Gives every page its own nonce. Next.js reads it from the request and adds it to its scripts. */
export function proxy(request: NextRequest) {
  const isDevelopment = process.env.NODE_ENV === "development";
  // Another website can let its own name lead to this computer. While developing, it could then sign in
  // as anyone.
  if (isDevelopment && !/^localhost(:\d+)?$/.test(request.headers.get("Host") ?? "")) {
    return new NextResponse("The development server only answers to localhost.", { status: 403 });
  }

  const nonce = crypto.randomUUID();
  const policy = contentSecurityPolicy(nonce, isDevelopment);

  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

// Not for the API. It has no scripts, and before a proxy Next.js first takes in the whole request, so
// anyone without a token could keep the server busy with large ones.
export const config = { matcher: "/((?!v1/|_next/static|_next/image).*)" };
