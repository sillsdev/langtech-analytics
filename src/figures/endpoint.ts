import type { Pool } from "pg";
import { readText } from "@/api/body";
import { json, problem } from "@/api/responses";
import { snapshot } from "@/database/database";
import {
  hasEnded,
  parsePeriod,
  periodAddress,
  quarterName,
  quarterOf,
  type Period,
} from "@/periods/period";
import { checkAccess, refuseToken, type Sender } from "@/products/access";
import { approvalStates, type ApprovalState } from "./approval";
import { parseFigures } from "./figures";
import { currentFigures } from "./storage";
import { storeFigures } from "./store";

/** The parts of `/v1/products/{product}/figures/{kind}/{period}`. */
interface Address {
  product: string;
  kind: string;
  period: string;
}

const maxBytes = 16 * 1024;

/** A product sends its figures for a period. They replace the ones it sent before. */
export const putFigures = (request: Request, address: Address, database: Pool, now: Date) =>
  takeFigures(request, address, database, now, "replace");

/** A product adds figures to a period, or updates some. The others for that period stay. */
export const patchFigures = (request: Request, address: Address, database: Pool, now: Date) =>
  takeFigures(request, address, database, now, "add");

async function takeFigures(
  request: Request,
  address: Address,
  database: Pool,
  now: Date,
  way: "replace" | "add",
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

  const done = await storeFigures(database, access.sender, read.period, sent.figures, way);
  if (done === "token withdrawn") return refuseToken();
  if (done === "final") {
    const quarter = quarterName(quarterOf(new Date(read.period.firstDay)));
    return problem(409, `This changes ${quarter}, which is final. Ask an approver to reopen it.`);
  }
  if (typeof done === "object") return problem(422, done.problem);
  return showFigures(database, access.sender, address.product, read.period);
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

  return showFigures(database, access.sender, address.product, read.period);
}

const statusNames: Record<ApprovalState["status"], string> = {
  draft: "draft",
  // Waits for approval like any other draft.
  corrected: "draft",
  "owner approved": "owner_approved",
  "department approved": "department_approved",
};

/** Answers with the figures that count now for a period. */
async function showFigures(
  database: Pool,
  { productId }: Sender,
  product: string,
  period: Period,
): Promise<Response> {
  // At one moment, or the status could be about other figures than the ones in the answer.
  const { metrics, state } = await snapshot(database, async (client) => ({
    metrics: await currentFigures(client, productId, period),
    state:
      period.kind === "quarter"
        ? (await approvalStates(client, [productId], period)).get(productId)
        : undefined,
  }));
  if (!metrics) return problem(404, "There are no figures for this period.");
  const status = state && statusNames[state.status];
  return json(200, { product, period: periodAddress(period), status, metrics });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
