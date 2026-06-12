import { authedRoute } from "@/lib/api/route";
import { noContent, ok } from "@/lib/api/http";
import { disconnectReddit, startRedditConnection } from "@/lib/platforms/reddit";

export const POST = authedRoute(async (_request, { user }) => {
  return ok(await startRedditConnection(user));
});

export const DELETE = authedRoute(async (_request, { user }) => {
  await disconnectReddit(user);
  return noContent();
});
