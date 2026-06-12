import { AppError, notFound } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import type { JsonValue, ProductRecord, UserContext } from "@/lib/types";

type DbError = {
  message: string;
  code?: string;
  details?: string;
};

export function throwDbError(error: DbError | null, fallback: string): void {
  if (!error) {
    return;
  }

  if (error.code === "PGRST116") {
    throw notFound();
  }

  throw new AppError("internal_error", fallback, 500, {
    code: error.code ?? "unknown"
  });
}

export async function getOwnedProduct(user: UserContext, productId: string): Promise<ProductRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", productId)
    .eq("user_id", user.id)
    .maybeSingle();

  throwDbError(error, "Failed to load product");
  if (!data) {
    throw notFound("Product not found");
  }

  return data as ProductRecord;
}

export async function getOwnedProductIds(user: UserContext): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("products").select("id").eq("user_id", user.id);
  throwDbError(error, "Failed to load products");

  return (data ?? []).map((row) => String(row.id));
}

export async function writeAnalyticsEvent(
  productId: string,
  eventType: string,
  metadata: Record<string, JsonValue> = {}
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("analytics_events").insert({
    product_id: productId,
    event_type: eventType,
    metadata
  });

  throwDbError(error, "Failed to write analytics event");
}

export async function writeAuditLog(input: {
  user: UserContext;
  productId?: string | null;
  action: string;
  metadata?: Record<string, JsonValue>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("audit_logs").insert({
    user_id: input.user.id,
    product_id: input.productId ?? null,
    action: input.action,
    metadata: input.metadata ?? {}
  });

  throwDbError(error, "Failed to write audit log");
}
