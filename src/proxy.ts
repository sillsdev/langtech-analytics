import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/security/headers";

/** Gives every page its own nonce. Next.js reads it from the request and adds it to its scripts. */
export function proxy(request: NextRequest) {
  const nonce = crypto.randomUUID();
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: "/((?!_next/static|_next/image).*)" };
