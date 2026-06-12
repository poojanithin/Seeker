import { authedRoute } from "@/lib/api/route";
import { ok, readJson } from "@/lib/api/http";
import { getOwnedProduct } from "@/lib/db/owned";
import { productUpdateSchema } from "@/lib/services/schemas";
import { updateProduct } from "@/lib/services/products";

type Params = { id: string };

export const GET = authedRoute<Params>(async (_request, { user, params }) => {
  return ok(await getOwnedProduct(user, params.id));
});

export const PUT = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, productUpdateSchema);
  return ok(await updateProduct(user, params.id, input));
});
