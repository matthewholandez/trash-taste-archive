import type { CueChunk, CleanedParagraph } from "@/lib/transcript/paragraphs";
import { validateParagraphs } from "@/lib/transcript/paragraphs";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemini-3.5-flash";
const TRANSPORT_RETRY_DELAYS_MS = [2000, 8000, 30000];
const MAX_CONTENT_RETRIES = 2;

type ChatMessage = {
  role: "system" | "user";
  content: string;
};

type OpenRouterMessage = {
  message?: {
    content?: unknown;
  };
};

type OpenRouterResponse = {
  choices?: OpenRouterMessage[];
};

class ResponseFormatUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResponseFormatUnsupportedError";
  }
}

function getOpenRouterApiKey(): string {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENROUTER_API_KEY");
  }

  return apiKey;
}

export function getOpenRouterModel(): string {
  return process.env.OPENROUTER_MODEL ?? DEFAULT_MODEL;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function responseFormatSchema() {
  return {
    type: "json_schema",
    json_schema: {
      name: "cleaned_transcript_chunk",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["paragraphs"],
        properties: {
          paragraphs: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["seconds", "text"],
              properties: {
                seconds: { type: "number" },
                text: { type: "string" },
              },
            },
          },
        },
      },
    },
  };
}

function systemPrompt(): string {
  return [
    "You clean up raw auto-generated YouTube captions from a podcast (Trash Taste) into a readable transcript, in the style of Acquired.fm transcripts.",
    "Input is caption cues as [seconds] text lines.",
    "Merge them into natural paragraphs, about 2-6 sentences each, with one thought or exchange per paragraph.",
    "Fix punctuation, capitalization, and obvious mis-transcriptions.",
    'Remove fillers such as "um" and "uh", stutters, and duplicated phrases.',
    "Do NOT add speaker labels or names.",
    "Do NOT summarize, paraphrase beyond light cleanup, invent, or drop substantive content.",
    "Each paragraph's seconds value must be the [seconds] of the first cue it draws from.",
    'Return ONLY {"paragraphs":[{"seconds":<n>,"text":"..."}]}.',
  ].join(" ");
}

function buildUserPrompt(
  chunk: CueChunk,
  previousParagraph: string | null,
  correctiveInstruction: string | null,
): string {
  const lines = chunk.cues.map(
    (cue) => `[${Math.floor(cue.seconds)}] ${cue.text}`,
  );
  const sections: string[] = [];

  if (previousParagraph) {
    sections.push(
      `Previous paragraph (context only - do NOT repeat): "${previousParagraph}"`,
    );
  }

  if (correctiveInstruction) {
    sections.push(correctiveInstruction);
  }

  sections.push(`Caption cues:\n${lines.join("\n")}`);

  return sections.join("\n\n");
}

function stripCodeFences(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);

  return fenced?.[1]?.trim() ?? trimmed;
}

function parseAssistantJson(content: string): unknown {
  return JSON.parse(stripCodeFences(content));
}

function extractAssistantContent(body: string): string {
  let parsed: OpenRouterResponse;

  try {
    parsed = JSON.parse(body) as OpenRouterResponse;
  } catch (error) {
    throw new Error(
      `OpenRouter returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const content = parsed.choices?.[0]?.message?.content;

  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("OpenRouter returned no assistant content");
  }

  return content;
}

async function postChatCompletion(
  messages: ChatMessage[],
  useResponseFormat: boolean,
): Promise<string> {
  const body = {
    model: getOpenRouterModel(),
    messages,
    temperature: 0.2,
    ...(useResponseFormat ? { response_format: responseFormatSchema() } : {}),
  };
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= TRANSPORT_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const response = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${getOpenRouterApiKey()}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://trash-taste.vercel.app",
          "X-Title": "Trash Taste Transcript Generator",
        },
        body: JSON.stringify(body),
      });
      const responseBody = await response.text();

      if (response.ok) {
        return extractAssistantContent(responseBody);
      }

      if (useResponseFormat && response.status === 400) {
        throw new ResponseFormatUnsupportedError(responseBody);
      }

      if (
        isRetryableStatus(response.status) &&
        attempt < TRANSPORT_RETRY_DELAYS_MS.length
      ) {
        const delay = TRANSPORT_RETRY_DELAYS_MS[attempt]!;
        console.warn(
          `OpenRouter error (${response.status}), retry ${attempt + 1}/${TRANSPORT_RETRY_DELAYS_MS.length} in ${delay}ms`,
        );
        await sleep(delay);
        lastError = new Error(`OpenRouter error (${response.status}): ${responseBody}`);
        continue;
      }

      throw new Error(`OpenRouter error (${response.status}): ${responseBody}`);
    } catch (error) {
      if (error instanceof ResponseFormatUnsupportedError) {
        throw error;
      }

      if (attempt < TRANSPORT_RETRY_DELAYS_MS.length) {
        const delay = TRANSPORT_RETRY_DELAYS_MS[attempt]!;
        console.warn(
          `OpenRouter request failed, retry ${attempt + 1}/${TRANSPORT_RETRY_DELAYS_MS.length} in ${delay}ms`,
        );
        await sleep(delay);
        lastError = error instanceof Error ? error : new Error(String(error));
        continue;
      }

      throw error;
    }
  }

  throw lastError ?? new Error("OpenRouter request failed");
}

async function completeWithSchemaFallback(messages: ChatMessage[]): Promise<string> {
  try {
    return await postChatCompletion(messages, true);
  } catch (error) {
    if (!(error instanceof ResponseFormatUnsupportedError)) {
      throw error;
    }

    console.warn("OpenRouter rejected response_format; retrying without it.");
    return postChatCompletion(messages, false);
  }
}

export async function cleanChunkWithLlm(
  chunk: CueChunk,
  previousParagraph: string | null,
): Promise<CleanedParagraph[]> {
  let correctiveInstruction: string | null = null;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_CONTENT_RETRIES; attempt += 1) {
    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt() },
      {
        role: "user",
        content: buildUserPrompt(chunk, previousParagraph, correctiveInstruction),
      },
    ];
    const content = await completeWithSchemaFallback(messages);

    try {
      return validateParagraphs(parseAssistantJson(content), chunk);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      correctiveInstruction = [
        `Your previous response could not be used: ${lastError.message}.`,
        "Return valid JSON only, keep all substantive content, and include a non-empty paragraphs array with seconds and text.",
      ].join(" ");
    }
  }

  throw lastError ?? new Error("Could not clean transcript chunk");
}
