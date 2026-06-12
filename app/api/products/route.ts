import { authedRoute } from "@/lib/api/route";
import { created, ok, readJson } from "@/lib/api/http";
import { createProduct, listProducts } from "@/lib/services/products";
import { productCreateSchema } from "@/lib/services/schemas";

export const GET = authedRoute(async (_request, { user }) => {
  return ok(await listProducts(user));
});

export const POST = authedRoute(async (request, { user }) => {
  const input = await readJson(request, productCreateSchema);
  return created(await createProduct(user, input));
});
