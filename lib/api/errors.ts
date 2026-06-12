import type { ApiErrorCode, JsonValue } from "@/lib/types";

export class AppError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status: number,
    public readonly details?: JsonValue
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function unauthorized(): AppError {
  return new AppError("unauthorized", "Authentication is required", 401);
}

export function forbidden(message = "You do not have access to this resource"): AppError {
  return new AppError("forbidden", message, 403);
}

export function notFound(message = "Resource not found"): AppError {
  return new AppError("not_found", message, 404);
}

export function conflict(message: string, details?: JsonValue): AppError {
  return new AppError("conflict", message, 409, details);
}

export function policyBlocked(message: string, details?: JsonValue): AppError {
  return new AppError("policy_blocked", message, 422, details);
}

export function rateLimited(message: string, details?: JsonValue): AppError {
  return new AppError("rate_limited", message, 429, details);
}

export function configurationError(message: string): AppError {
  return new AppError("configuration_error", message, 503);
}

export function upstreamError(message: string, details?: JsonValue): AppError {
  return new AppError("upstream_error", message, 502, details);
}
