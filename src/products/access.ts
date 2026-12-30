import type { Pool } from "pg";
import { problem } from "@/api/responses";
import { productOfToken } from "./products";

/**
 * Checks that a request has a right to the figures of the product in its address. Every endpoint for
 * products starts with this check.
 */
export async function checkAccess(
  request: Request,
  slug: string,
  database: Pool,
): Promise<{ productId: number } | { refusal: Response }> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  const product = token && (await productOfToken(database, token));
  if (!product) {
    const headers = { "WWW-Authenticate": "Bearer" };
    return { refusal: problem(401, "Send a valid product token.", headers) };
  }
  // The same answer for a product that doesn't exist, so nobody can find out which ones do.
  if (product.slug !== slug) {
    return { refusal: problem(403, "This token belongs to another product.") };
  }
  return { productId: product.id };
}
