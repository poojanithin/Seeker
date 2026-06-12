import { rateLimited } from "@/lib/api/errors";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

export function enforceRequestRateLimit(request: Request, limit = 120, windowMs = 60_000): void {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = forwarded || request.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, {
      count: 1,
      resetAt: now + windowMs
    });
    return;
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    throw rateLimited("Too many API requests. Slow down and retry shortly.");
  }
}
