import { authedRoute } from "@/lib/api/route";
import { ok } from "@/lib/api/http";
import { getSignal } from "@/lib/services/signals";

type Params = { id: string };

export const GET = authedRoute<Params>(async (_request, { user, params }) => {
  return ok(await getSignal(user, params.id));
});
