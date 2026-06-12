import { authedRoute } from "@/lib/api/route";
import { ok, readJson } from "@/lib/api/http";
import { rejectDraft } from "@/lib/services/drafts";
import { draftRejectSchema } from "@/lib/services/schemas";

type Params = { id: string };

export const PUT = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, draftRejectSchema);
  return ok(await rejectDraft({ user, draftId: params.id, reason: input.rejection_reason }));
});
