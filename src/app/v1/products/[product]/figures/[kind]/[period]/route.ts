import { answer } from "@/api/responses";
import { database } from "@/database/database";
import { getFigures, patchFigures, putFigures } from "@/figures/endpoint";

type Context = RouteContext<"/v1/products/[product]/figures/[kind]/[period]">;

export function GET(request: Request, { params }: Context) {
  return answer(async () => getFigures(request, await params, database()));
}

export function PUT(request: Request, { params }: Context) {
  return answer(async () => putFigures(request, await params, database(), new Date()));
}

export function PATCH(request: Request, { params }: Context) {
  return answer(async () => patchFigures(request, await params, database(), new Date()));
}
