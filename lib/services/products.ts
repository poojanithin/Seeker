import { createLlmProvider } from "@/lib/llm/provider";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, throwDbError, writeAnalyticsEvent, writeAuditLog } from "@/lib/db/owned";
import type { JsonValue, ProductRecord, UserContext } from "@/lib/types";
import type { z } from "zod";
import type { productCreateSchema, productUpdateSchema } from "@/lib/services/schemas";

type ProductCreateInput = z.infer<typeof productCreateSchema>;
type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

async function generateProductBrain(input: ProductCreateInput): Promise<JsonValue> {
  const provider = createLlmProvider();
  return provider.completeJson({
    task: "product_brain",
    schemaName: "ProductBrain",
    temperature: 0.1,
    system:
      "You create concise, auditable product brains for a founder-led community workflow. Never invent claims. Return JSON only.",
    prompt: [
      `Product: ${input.name}`,
      `URL: ${input.url || "not provided"}`,
      `What it does: ${input.what_it_does}`,
      `Pain solved: ${input.pain_it_solves}`,
      `Who has the pain: ${input.who_has_pain}`,
      `Never sound like: ${input.never_sound_like || "not provided"}`,
      "Return fields: pain_signal_vocabulary, relevant_communities, persona_snapshots, disallowed_claims, founder_voice_profile, warm_moment_criteria, product_mention_boundaries."
    ].join("\n")
  });
}

export async function listProducts(user: UserContext): Promise<ProductRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  throwDbError(error, "Failed to list products");
  return (data ?? []) as ProductRecord[];
}

export async function createProduct(user: UserContext, input: ProductCreateInput): Promise<ProductRecord> {
  const supabase = getSupabaseAdmin();
  const productBrain = await generateProductBrain(input);

  const { data, error } = await supabase
    .from("products")
    .insert({
      user_id: user.id,
      name: input.name,
      url: input.url || null,
      what_it_does: input.what_it_does,
      pain_it_solves: input.pain_it_solves,
      who_has_pain: input.who_has_pain,
      never_sound_like: input.never_sound_like || null,
      product_brain: productBrain,
      enabled_autonomy_phase: 1,
      eligible_autonomy_phase: 1
    })
    .select("*")
    .single();

  throwDbError(error, "Failed to create product");
  const product = data as ProductRecord;

  await writeAnalyticsEvent(product.id, "product_created", {
    autonomy_phase: 1
  });
  await writeAuditLog({
    user,
    productId: product.id,
    action: "product.created",
    metadata: { name: product.name }
  });

  return product;
}

export async function updateProduct(
  user: UserContext,
  productId: string,
  input: ProductUpdateInput
): Promise<ProductRecord> {
  await getOwnedProduct(user, productId);

  const supabase = getSupabaseAdmin();
  const update = {
    ...input,
    url: input.url === "" ? null : input.url,
    never_sound_like: input.never_sound_like === "" ? null : input.never_sound_like,
    enabled_autonomy_phase: 1
  };

  const { data, error } = await supabase
    .from("products")
    .update(update)
    .eq("id", productId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  throwDbError(error, "Failed to update product");

  await writeAuditLog({
    user,
    productId,
    action: "product.updated",
    metadata: { autonomy_phase_locked: true }
  });

  return data as ProductRecord;
}
