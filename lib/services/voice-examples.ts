import { createLlmProvider } from "@/lib/llm/provider";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, throwDbError, writeAnalyticsEvent, writeAuditLog } from "@/lib/db/owned";
import type { JsonValue, ProductRecord, UserContext, VoiceExampleRecord } from "@/lib/types";
import type { z } from "zod";
import type { voiceExampleCreateSchema } from "@/lib/services/schemas";

type VoiceExampleCreateInput = z.infer<typeof voiceExampleCreateSchema>;

function isObject(value: JsonValue): value is Record<string, JsonValue> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function updateFounderVoiceProfile(product: ProductRecord, examples: VoiceExampleRecord[]): Promise<void> {
  const provider = createLlmProvider();
  const profile = await provider.completeJson({
    task: "founder_voice",
    schemaName: "FounderVoiceProfile",
    temperature: 0.1,
    system:
      "Extract a compact writing-style profile from founder examples. Do not infer biography, results, or personal experience. Return JSON only.",
    prompt: examples
      .map((example, index) => `Example ${index + 1} (${example.source_label ?? "unknown"}):\n${example.example_text}`)
      .join("\n\n")
  });

  const supabase = getSupabaseAdmin();
  const currentBrain = isObject(product.product_brain) ? product.product_brain : {};
  const { error } = await supabase
    .from("products")
    .update({
      product_brain: {
        ...currentBrain,
        founder_voice_profile: profile
      }
    })
    .eq("id", product.id)
    .eq("user_id", product.user_id);

  throwDbError(error, "Failed to update founder voice profile");
}

export async function listVoiceExamples(
  user: UserContext,
  productId: string
): Promise<VoiceExampleRecord[]> {
  await getOwnedProduct(user, productId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("founder_voice_examples")
    .select("*")
    .eq("product_id", productId)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  throwDbError(error, "Failed to list voice examples");
  return (data ?? []) as VoiceExampleRecord[];
}

export async function createVoiceExample(
  user: UserContext,
  productId: string,
  input: VoiceExampleCreateInput
): Promise<VoiceExampleRecord> {
  const product = await getOwnedProduct(user, productId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("founder_voice_examples")
    .insert({
      user_id: user.id,
      product_id: productId,
      source_label: input.source_label || null,
      example_text: input.example_text
    })
    .select("*")
    .single();

  throwDbError(error, "Failed to create voice example");
  const example = data as VoiceExampleRecord;

  const examples = await listVoiceExamples(user, productId);
  await updateFounderVoiceProfile(product, examples);
  await writeAnalyticsEvent(productId, "voice_example_created", {
    example_count: examples.length
  });
  await writeAuditLog({
    user,
    productId,
    action: "voice_example.created",
    metadata: {
      source_label: input.source_label || null
    }
  });

  return example;
}

export async function deleteVoiceExample(
  user: UserContext,
  productId: string,
  exampleId: string
): Promise<void> {
  await getOwnedProduct(user, productId);
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("founder_voice_examples")
    .delete()
    .eq("id", exampleId)
    .eq("product_id", productId)
    .eq("user_id", user.id);

  throwDbError(error, "Failed to delete voice example");
  await writeAuditLog({
    user,
    productId,
    action: "voice_example.deleted",
    metadata: { example_id: exampleId }
  });
}
