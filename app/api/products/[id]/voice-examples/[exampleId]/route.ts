import { authedRoute } from "@/lib/api/route";
import { noContent } from "@/lib/api/http";
import { deleteVoiceExample } from "@/lib/services/voice-examples";

type Params = { id: string; exampleId: string };

export const DELETE = authedRoute<Params>(async (_request, { user, params }) => {
  await deleteVoiceExample(user, params.id, params.exampleId);
  return noContent();
});
