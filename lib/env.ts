import { z } from "zod";

const optionalUrl = z.string().url().optional().or(z.literal(""));

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_URL: optionalUrl,
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SEEKER_OWNER_USER_ID: z.string().uuid().optional().or(z.literal("")),
  SEEKER_OWNER_TOKEN_SHA256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional()
    .or(z.literal("")),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-3-5-sonnet-latest"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o"),
  OLLAMA_URL: optionalUrl,
  OLLAMA_MODEL: z.string().default("llama3"),
  REDDIT_CLIENT_ID: z.string().optional(),
  REDDIT_CLIENT_SECRET: z.string().optional(),
  REDDIT_REDIRECT_URI: optionalUrl,
  REDDIT_USER_AGENT: z.string().default("Seeker/0.1 by founder"),
  REDIS_URL: optionalUrl,
  SEEKER_APP_URL: optionalUrl
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}

export function requireEnv<K extends keyof ServerEnv>(
  env: ServerEnv,
  key: K,
  reason: string
): NonNullable<ServerEnv[K]> {
  const value = env[key];
  if (value === undefined || value === "") {
    throw new Error(`${String(key)} is required: ${reason}`);
  }

  return value as NonNullable<ServerEnv[K]>;
}
