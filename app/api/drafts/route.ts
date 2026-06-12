import { z } from "zod";
import { authedRoute } from "@/lib/api/route";
import { created, ok, readJson } from "@/lib/api/http";
import { createDraftForSignal, listDrafts } from "@/lib/services/drafts";
import { draftCreateSchema } from "@/lib/services/schemas";

const draftListQuerySchema = z.object({
  productId: z.string().uuid().optional().nullable()
});

export const GET = authedRoute(async (request, { user }) => {
  const url = new URL(request.url);
  const query = draftListQuerySchema.parse({
    productId: url.searchParams.get("productId")
  });

  return ok(await listDrafts({ user, productId: query.productId }));
});

export const POST = authedRoute(async (request, { user }) => {
  const input = await readJson(request, draftCreateSchema);
  return created(
    await createDraftForSignal({
      user,
      signalId: input.signal_id,
      draftMode: input.draft_mode
    })
  );
});
