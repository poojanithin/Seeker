import { publicRoute } from "@/lib/api/route";
import { getRequiredSearchParam } from "@/lib/api/http";
import { finishRedditConnection } from "@/lib/platforms/reddit";

export const GET = publicRoute(async (request) => {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  if (error) {
    return Response.redirect(`/?reddit=error&reason=${encodeURIComponent(error)}`, 302);
  }

  const code = getRequiredSearchParam(url, "code");
  const state = getRequiredSearchParam(url, "state");
  const result = await finishRedditConnection({ code, state });

  return Response.redirect(result.redirectUrl, 302);
});
