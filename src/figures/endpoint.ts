import type { Pool } from "pg";
import { readText } from "@/api/body";
import { json, problem } from "@/api/responses";
import { hasEnded, parsePeriod, periodAddress, type Period } from "@/periods/period";
import { checkAccess, refuseToken, type Sender } from "@/products/access";
import { approvalStates, type ApprovalState } from "./approval";
import { parseFigures, type Figures } from "./figures";
import { currentFigures, storeFigures } from "./storage";

/** The parts of `/v1/products/{product}/figures/{kind}/{period}`. */
interface Address {
  product: string;
  kind: string;
  period: string;
}

const maxBytes = 16 * 1024;

/** A product sends its figures for a period. They replace the ones it sent before. */
export async function putFigures(
  request: Request,
  address: Address,
  database: Pool,
  now: Date,
): Promise<Response> {
  const access = await checkAccess(request, address.product, database);
  if ("refusal" in access) return access.refusal;

  const read = parsePeriod(address.kind, address.period);
  if ("problem" in read) return problem(400, read.problem);
  if (!hasEnded(read.period, now)) {
    return problem(400, "This period has not ended yet. Periods run in UTC.");
  }

  const text = await readText(request, maxBytes);
  if (text === undefined) return problem(413, "The request is too large.");
  const body = parseJson(text);
  if (body === undefined) return problem(400, "The request is not valid JSON.");
  const sent = parseFigures(body);
  if ("problem" in sent) return problem(422, sent.problem);

  const done = await storeFigures(database, access.sender, read.period, sent.figures);
  if (!done) return refuseToken();
  return stored(database, access.sender, address.product, read.period, sent.figures);
}

/** A product reads back the figures that count now for a period. */
export async function getFigures(
  request: Request,
  address: Address,
  database: Pool,
): Promise<Response> {
  const access = await checkAccess(request, address.product, database);
  if ("refusal" in access) return access.refusal;

  const read = parsePeriod(address.kind, address.period);
  if ("problem" in read) return problem(400, read.problem);

  const figures = await currentFigures(database, access.sender.productId, read.period);
  return figures
    ? stored(database, access.sender, address.product, read.period, figures)
    : problem(404, "There are no figures for this period.");
}

const statusNames: Record<ApprovalState["status"], string> = {
  draft: "draft",
  // Waits for approval like any other draft.
  corrected: "draft",
  "owner approved": "owner_approved",
  "department approved": "department_approved",
};

async function stored(
  database: Pool,
  { productId }: Sender,
  product: string,
  period: Period,
  metrics: Figures,
): Promise<Response> {
  const answer = { product, period: periodAddress(period), metrics };
  if (period.kind !== "quarter") return json(200, answer);
  const state = (await approvalStates(database, [productId], period)).get(productId);
  return json(200, { ...answer, status: statusNames[state?.status ?? "draft"] });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
