import { authedRoute } from "@/lib/api/route";
import { ok, readJson } from "@/lib/api/http";
import { editDraft } from "@/lib/services/drafts";
import { draftEditSchema } from "@/lib/services/schemas";

type Params = { id: string };

export const PUT = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, draftEditSchema);
  return ok(await editDraft({ user, draftId: params.id, draftText: input.draft_text }));
});
