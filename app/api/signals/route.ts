import { z } from "zod";
import { authedRoute } from "@/lib/api/route";
import { created, ok, readJson } from "@/lib/api/http";
import { createSignalFromScout, listSignals, signalCandidateSchema } from "@/lib/services/signals";

const listQuerySchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  signalType: z.enum(["founder_distribution_pain", "user_solution_pain"]).optional().nullable()
});

export const GET = authedRoute(async (request, { user }) => {
  const url = new URL(request.url);
  const query = listQuerySchema.parse({
    productId: url.searchParams.get("productId"),
    signalType: url.searchParams.get("signalType")
  });

  return ok(await listSignals({ user, productId: query.productId, signalType: query.signalType }));
});

export const POST = authedRoute(async (request, { user }) => {
  const input = await readJson(request, signalCandidateSchema);
  return created(await createSignalFromScout(user, input));
});
