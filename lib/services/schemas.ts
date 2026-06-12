import { z } from "zod";

export const uuidSchema = z.string().uuid();

const trimmedText = (max: number) => z.string().trim().min(1).max(max);
const optionalTrimmedText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const optionalUrl = z.string().trim().url().optional().or(z.literal(""));

export const productCreateSchema = z.object({
  name: trimmedText(120),
  url: optionalUrl,
  what_it_does: trimmedText(4000),
  pain_it_solves: trimmedText(4000),
  who_has_pain: trimmedText(4000),
  never_sound_like: optionalTrimmedText(2000)
});

export const productUpdateSchema = productCreateSchema.partial().extend({
  product_brain: z.record(z.unknown()).optional(),
  enabled_autonomy_phase: z.literal(1).optional()
});

export const voiceExampleCreateSchema = z.object({
  source_label: optionalTrimmedText(120),
  example_text: trimmedText(12000).min(20)
});

export const knownProductCreateSchema = z.object({
  name: trimmedText(120),
  url: optionalUrl,
  what_it_solves: trimmedText(4000),
  audience: optionalTrimmedText(2000),
  relationship_disclosure: trimmedText(500)
});

export const draftEditSchema = z.object({
  draft_text: trimmedText(2000)
});

export const draftCreateSchema = z.object({
  signal_id: z.string().uuid(),
  draft_mode: z
    .enum(["founder_distribution_help", "user_connector_question", "user_direct_recommendation"])
    .optional()
});

export const draftRejectSchema = z.object({
  rejection_reason: trimmedText(1000)
});

export const markPostedSchema = z.object({
  posted_url: optionalUrl,
  converted: z.boolean().optional()
});
