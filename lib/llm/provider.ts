import { getServerEnv, type ServerEnv } from "@/lib/env";
import type { JsonValue } from "@/lib/types";

export type LlmTask =
  | "product_brain"
  | "founder_voice"
  | "signal_score"
  | "reply_draft"
  | "warm_moment";

export type CompleteTextInput = {
  task: LlmTask;
  system: string;
  prompt: string;
  temperature?: number;
};

export type CompleteJsonInput = CompleteTextInput & {
  schemaName: string;
};

export interface LlmProvider {
  completeText(input: CompleteTextInput): Promise<string>;
  completeJson<T extends JsonValue>(input: CompleteJsonInput): Promise<T>;
}

type FetchJsonOptions = {
  url: string;
  init: RequestInit;
  timeoutMs?: number;
  retries?: number;
};

async function fetchJson({ url, init, timeoutMs = 25_000, retries = 2 }: FetchJsonOptions): Promise<unknown> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal
      });

      if (response.status === 429 || response.status >= 500) {
        throw new Error(`LLM provider returned ${response.status}`);
      }

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`LLM provider request failed: ${response.status} ${text.slice(0, 200)}`);
      }

      return response.json();
    } catch (error) {
      lastError = error;
      if (attempt === retries) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("LLM provider request failed");
}

function extractJson<T extends JsonValue>(text: string): T {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced?.[1] ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  const jsonText = start >= 0 && end >= start ? candidate.slice(start, end + 1) : candidate;

  return JSON.parse(jsonText) as T;
}

function assertObject(value: unknown, provider: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${provider} returned an unexpected response`);
  }

  return value as Record<string, unknown>;
}

export class AnthropicProvider implements LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string
  ) {}

  async completeText(input: CompleteTextInput): Promise<string> {
    const body = {
      model: this.model,
      max_tokens: input.task === "reply_draft" ? 360 : 1200,
      temperature: input.temperature ?? 0.2,
      system: input.system,
      messages: [{ role: "user", content: input.prompt }]
    };

    const response = assertObject(
      await fetchJson({
        url: "https://api.anthropic.com/v1/messages",
        init: {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": this.apiKey,
            "anthropic-version": "2023-06-01"
          },
          body: JSON.stringify(body)
        }
      }),
      "Anthropic"
    );

    const content = response.content;
    if (!Array.isArray(content)) {
      throw new Error("Anthropic returned no content");
    }

    const textBlocks = content
      .map((block) => (assertObject(block, "Anthropic content").text as unknown))
      .filter((value): value is string => typeof value === "string");

    return textBlocks.join("\n").trim();
  }

  async completeJson<T extends JsonValue>(input: CompleteJsonInput): Promise<T> {
    const text = await this.completeText({
      ...input,
      prompt: `${input.prompt}\n\nReturn only valid JSON for schema ${input.schemaName}.`
    });

    return extractJson<T>(text);
  }
}

export class OpenAiProvider implements LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string
  ) {}

  async completeText(input: CompleteTextInput): Promise<string> {
    const response = assertObject(
      await fetchJson({
        url: "https://api.openai.com/v1/chat/completions",
        init: {
          method: "POST",
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            model: this.model,
            temperature: input.temperature ?? 0.2,
            messages: [
              { role: "system", content: input.system },
              { role: "user", content: input.prompt }
            ]
          })
        }
      }),
      "OpenAI"
    );

    const choices = response.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      throw new Error("OpenAI returned no choices");
    }

    const first = assertObject(choices[0], "OpenAI choice");
    const message = assertObject(first.message, "OpenAI message");
    if (typeof message.content !== "string") {
      throw new Error("OpenAI returned no message content");
    }

    return message.content.trim();
  }

  async completeJson<T extends JsonValue>(input: CompleteJsonInput): Promise<T> {
    const text = await this.completeText({
      ...input,
      prompt: `${input.prompt}\n\nReturn only valid JSON for schema ${input.schemaName}.`
    });

    return extractJson<T>(text);
  }
}

export class OllamaProvider implements LlmProvider {
  constructor(
    private readonly url: string,
    private readonly model: string
  ) {}

  async completeText(input: CompleteTextInput): Promise<string> {
    const response = assertObject(
      await fetchJson({
        url: `${this.url.replace(/\/$/, "")}/api/generate`,
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: this.model,
            stream: false,
            system: input.system,
            prompt: input.prompt,
            options: {
              temperature: input.temperature ?? 0.2
            }
          })
        },
        timeoutMs: 60_000,
        retries: 1
      }),
      "Ollama"
    );

    if (typeof response.response !== "string") {
      throw new Error("Ollama returned no response");
    }

    return response.response.trim();
  }

  async completeJson<T extends JsonValue>(input: CompleteJsonInput): Promise<T> {
    const text = await this.completeText({
      ...input,
      prompt: `${input.prompt}\n\nReturn only valid JSON for schema ${input.schemaName}.`
    });

    return extractJson<T>(text);
  }
}

export class DeterministicProvider implements LlmProvider {
  async completeText(input: CompleteTextInput): Promise<string> {
    if (input.task === "reply_draft") {
      const pain = input.prompt.match(/Pain tags:\s*(.+)/i)?.[1]?.split(",")[0]?.trim() ?? "the problem";
      return `That sounds like ${pain} showing up in a pretty practical way. The part I'd sanity-check first is where the current workflow breaks, because that usually tells you whether this is a process issue or a tool issue. What have you tried so far?`;
    }

    return "Deterministic local response";
  }

  async completeJson<T extends JsonValue>(input: CompleteJsonInput): Promise<T> {
    if (input.task === "signal_score") {
      return {
        score: 0.82,
        pain_tags: ["manual workflow", "high intent"],
        urgency: "high",
        why: "The post describes a repeated operational pain and asks for practical help."
      } as unknown as T;
    }

    if (input.task === "founder_voice") {
      return {
        sentence_length: "short to medium",
        formality: "casual and direct",
        vocabulary: ["practical", "specific", "low-fluff"],
        common_phrases: [],
        avoids: ["marketing language", "unsupported claims"],
        interaction_style: "asks one useful question when context is missing"
      } as unknown as T;
    }

    if (input.task === "product_brain") {
      return {
        pain_signal_vocabulary: ["manual workflow", "repeated failure", "hard to prioritize"],
        relevant_communities: ["r/startups", "r/SaaS", "r/indiehackers", "Hacker News"],
        persona_snapshots: ["Founder doing manual sales or community work"],
        disallowed_claims: ["personal experience not supplied by the founder"],
        warm_moment_criteria: ["specific follow-up", "asks how it was solved", "shares more detail"],
        product_mention_boundaries: ["never in opening replies", "only after warm moment with disclosure"]
      } as unknown as T;
    }

    if (input.task === "warm_moment") {
      return {
        is_warm_moment: false,
        reason: "The conversation has not reached two genuine exchanges yet."
      } as unknown as T;
    }

    return {} as T;
  }
}

export function createLlmProvider(env: ServerEnv = getServerEnv()): LlmProvider {
  if (env.ANTHROPIC_API_KEY) {
    return new AnthropicProvider(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL);
  }

  if (env.OPENAI_API_KEY) {
    return new OpenAiProvider(env.OPENAI_API_KEY, env.OPENAI_MODEL);
  }

  if (env.OLLAMA_URL) {
    return new OllamaProvider(env.OLLAMA_URL, env.OLLAMA_MODEL);
  }

  return new DeterministicProvider();
}
