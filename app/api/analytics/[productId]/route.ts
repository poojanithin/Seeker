import { authedRoute } from "@/lib/api/route";
import { ok } from "@/lib/api/http";
import { getProductAnalytics } from "@/lib/services/analytics";

type Params = { productId: string };

export const GET = authedRoute<Params>(async (_request, { user, params }) => {
  return ok(await getProductAnalytics(user, params.productId));
});
