import { authedRoute } from "@/lib/api/route";
import { created, ok, readJson } from "@/lib/api/http";
import { knownProductCreateSchema } from "@/lib/services/schemas";
import { createKnownProduct, listKnownProducts } from "@/lib/services/known-products";

export const GET = authedRoute(async (_request, { user }) => {
  return ok(await listKnownProducts(user));
});

export const POST = authedRoute(async (request, { user }) => {
  const input = await readJson(request, knownProductCreateSchema);
  return created(await createKnownProduct(user, input));
});
