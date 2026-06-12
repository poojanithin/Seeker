import { z } from "zod";
import { authedRoute } from "@/lib/api/route";
import { ok } from "@/lib/api/http";
import { listConversations } from "@/lib/services/conversations";

const querySchema = z.object({
  productId: z.string().uuid().optional().nullable()
});

export const GET = authedRoute(async (request, { user }) => {
  const url = new URL(request.url);
  const query = querySchema.parse({ productId: url.searchParams.get("productId") });

  return ok(await listConversations({ user, productId: query.productId }));
});
