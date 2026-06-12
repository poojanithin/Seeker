import { notFound } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { throwDbError, writeAuditLog } from "@/lib/db/owned";
import type { KnownProductRecord, UserContext } from "@/lib/types";
import type { z } from "zod";
import type { knownProductCreateSchema } from "@/lib/services/schemas";

type KnownProductCreateInput = z.infer<typeof knownProductCreateSchema>;

export async function listKnownProducts(user: UserContext): Promise<KnownProductRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("known_products")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  throwDbError(error, "Failed to list known products");
  return (data ?? []) as KnownProductRecord[];
}

export async function getKnownProduct(
  user: UserContext,
  knownProductId: string
): Promise<KnownProductRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("known_products")
    .select("*")
    .eq("id", knownProductId)
    .eq("user_id", user.id)
    .maybeSingle();

  throwDbError(error, "Failed to load known product");
  if (!data) {
    throw notFound("Known product not found");
  }

  return data as KnownProductRecord;
}

export async function createKnownProduct(
  user: UserContext,
  input: KnownProductCreateInput
): Promise<KnownProductRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("known_products")
    .insert({
      user_id: user.id,
      name: input.name,
      url: input.url || null,
      what_it_solves: input.what_it_solves,
      audience: input.audience || null,
      relationship_disclosure: input.relationship_disclosure
    })
    .select("*")
    .single();

  throwDbError(error, "Failed to create known product");
  const knownProduct = data as KnownProductRecord;

  await writeAuditLog({
    user,
    action: "known_product.created",
    metadata: {
      known_product_id: knownProduct.id,
      name: knownProduct.name
    }
  });

  return knownProduct;
}
