import { z, ZodError, type ZodTypeAny } from "zod";
import { AppError } from "@/lib/api/errors";
import type { ApiErrorCode, ApiFailure, ApiSuccess, JsonValue } from "@/lib/types";

export function ok<T>(data: T, init?: ResponseInit): Response {
  return Response.json({ data } satisfies ApiSuccess<T>, {
    status: 200,
    ...init
  });
}

export function created<T>(data: T): Response {
  return ok(data, { status: 201 });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function fail(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: JsonValue
): Response {
  return Response.json(
    {
      error: {
        code,
        message,
        details
      }
    } satisfies ApiFailure,
    { status }
  );
}

export function mapUnknownError(error: unknown): Response {
  if (error instanceof AppError) {
    return fail(error.code, error.message, error.status, error.details);
  }

  if (error instanceof ZodError) {
    return fail(
      "bad_request",
      "Request validation failed",
      400,
      JSON.parse(JSON.stringify(error.flatten()))
    );
  }

  if (error instanceof Error) {
    if (error.message.includes("required")) {
      return fail("configuration_error", error.message, 503);
    }

    return fail("internal_error", error.message, 500);
  }

  return fail("internal_error", "Unknown internal error", 500);
}

export async function readJson<TSchema extends ZodTypeAny>(
  request: Request,
  schema: TSchema
): Promise<z.infer<TSchema>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new ZodError([
      {
        code: "custom",
        path: [],
        message: "Expected application/json"
      }
    ]);
  }

  const body = await request.json();
  return schema.parse(body);
}

export function getRequiredSearchParam(url: URL, name: string): string {
  const value = url.searchParams.get(name);
  if (!value) {
    throw new ZodError([
      {
        code: "custom",
        path: [name],
        message: `${name} is required`
      }
    ]);
  }

  return value;
}
