import { authedRoute } from "@/lib/api/route";
import { ok, readJson } from "@/lib/api/http";
import { markDraftPosted } from "@/lib/services/drafts";
import { markPostedSchema } from "@/lib/services/schemas";

type Params = { id: string };

export const PUT = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, markPostedSchema);
  return ok(
    await markDraftPosted({
      user,
      draftId: params.id,
      postedUrl: input.posted_url || null,
      converted: input.converted
    })
  );
});
