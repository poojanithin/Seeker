import { z } from "zod";
import { authedRoute } from "@/lib/api/route";
import { ok, readJson } from "@/lib/api/http";
import { postDraftNow } from "@/lib/services/drafts";

type Params = { id: string };

const postNowSchema = z.object({
  confirm: z.literal(true)
});

export const PUT = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, postNowSchema);
  return ok(await postDraftNow({ user, draftId: params.id, confirm: input.confirm }));
});
