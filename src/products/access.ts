import type { Pool } from "pg";
import { problem } from "@/api/responses";
import { checkToken } from "./products";

/** The product that a request comes from, and the token it was sent with. */
export interface Sender {
  productId: number;
  tokenId: number;
}

/**
 * Checks that a request has a right to the figures of the product in its address. Every endpoint for
 * products starts with this check.
 */
export async function checkAccess(
  request: Request,
  slug: string,
  database: Pool,
): Promise<{ sender: Sender } | { refusal: Response }> {
  const text = /^Bearer (\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  const token = text && (await checkToken(database, text));
  if (!token) return { refusal: refuseToken() };
  // The same answer for a product that doesn't exist, so nobody can find out which ones do.
  if (token.slug !== slug) {
    return { refusal: problem(403, "This token belongs to another product.") };
  }
  return { sender: { productId: token.productId, tokenId: token.id } };
}

export const refuseToken = () =>
  problem(401, "Send a valid product token.", { "WWW-Authenticate": "Bearer" });
