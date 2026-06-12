import { authedRoute } from "@/lib/api/route";
import { ok } from "@/lib/api/http";
import { getConversation } from "@/lib/services/conversations";

type Params = { id: string };

export const GET = authedRoute<Params>(async (_request, { user, params }) => {
  return ok(await getConversation(user, params.id));
});
