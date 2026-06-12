import { fail, mapUnknownError } from "@/lib/api/http";
import { requireUser } from "@/lib/api/auth";
import { enforceRequestRateLimit } from "@/lib/security/request-rate-limit";
import type { UserContext } from "@/lib/types";

export type AuthedHandler<TParams = Record<string, string>> = (
  request: Request,
  context: {
    user: UserContext;
    params: TParams;
  }
) => Promise<Response>;

type RouteContext<TParams> = {
  params: Promise<TParams>;
};

export function authedRoute<TParams = Record<string, string>>(
  handler: AuthedHandler<TParams>
): (request: Request, context: RouteContext<TParams>) => Promise<Response> {
  return async (request, context) => {
    try {
      const params = context ? await context.params : ({} as TParams);
      enforceRequestRateLimit(request);
      const user = await requireUser(request);
      return handler(request, { user, params });
    } catch (error) {
      return mapUnknownError(error);
    }
  };
}

export function publicRoute<TParams = Record<string, string>>(
  handler: (request: Request, context: { params: TParams }) => Promise<Response>
): (request: Request, context: RouteContext<TParams>) => Promise<Response> {
  return async (request, context) => {
    try {
      const params = context ? await context.params : ({} as TParams);
      enforceRequestRateLimit(request);
      return handler(request, { params });
    } catch (error) {
      return mapUnknownError(error);
    }
  };
}

export function methodNotAllowed(): Response {
  return fail("bad_request", "Method not allowed", 405);
}
