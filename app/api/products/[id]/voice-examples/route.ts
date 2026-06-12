import { authedRoute } from "@/lib/api/route";
import { created, ok, readJson } from "@/lib/api/http";
import { voiceExampleCreateSchema } from "@/lib/services/schemas";
import { createVoiceExample, listVoiceExamples } from "@/lib/services/voice-examples";

type Params = { id: string };

export const GET = authedRoute<Params>(async (_request, { user, params }) => {
  return ok(await listVoiceExamples(user, params.id));
});

export const POST = authedRoute<Params>(async (request, { user, params }) => {
  const input = await readJson(request, voiceExampleCreateSchema);
  return created(await createVoiceExample(user, params.id, input));
});
