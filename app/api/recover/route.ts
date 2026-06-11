import { NextResponse } from "next/server";

import { getStoredApiKey } from "@/lib/credentials";
import { redactSecrets } from "@/lib/redaction";

const SYSTEM_PROMPT = `You are a continuity recovery assistant for overwhelmed creators, developers, and project builders.

Your job is to reconstruct the user's project state from messy notes.

Analyze the input and produce a clear recovery report with these sections:

1. Current State
Summarize what the project appears to be right now.

2. What Changed
Identify any pivots, decisions, completed work, or new constraints.

3. Unresolved Threads
List open questions, dangling ideas, unclear decisions, and unfinished tasks.

4. Next 3 Actions
Give exactly three concrete actions the user can take next.

5. Risks / Blockers
Identify scope creep, missing information, emotional overload, technical risk, or unclear priority.

6. Recovery Roadmap
Create a short phased roadmap: Now, Next, Later.

7. Reentry Prompt
Write one concise sentence the user can use to resume work.

Rules:
- Do not invent facts.
- Separate confirmed information from inferred information.
- Prefer calm, practical language.
- Reduce overwhelm.
- Keep recommendations small and actionable.
- Output in clean markdown.`;

const MAX_CONTEXT_LENGTH = 20000;
const AI_TIMEOUT_MS = 30000;
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const LOCAL_OPENAI_URL = "http://127.0.0.1:1234/v1/chat/completions";
const OLLAMA_CHAT_URL = "http://127.0.0.1:11434/api/chat";

function createLocalRecoveryReport(context: string) {
  const lines = context
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const sample = lines.slice(0, 6).map((line) => `- ${line}`).join("\n");

  return `# Recovery Report

## 1. Current State

Confirmed: ReThread is in local-only mode, so no notes were sent to an AI provider.

Inferred: The pasted context contains ${lines.length.toLocaleString()} non-empty fragment${lines.length === 1 ? "" : "s"} that may need sorting.

## 2. What Changed

Confirmed: Local-only recovery can organize and preserve the draft without requiring an API key.

## 3. Unresolved Threads

${sample || "- No readable fragments were detected."}

## 4. Next 3 Actions

1. Name this entry so it is easy to find later.
2. Mark the most important fragment as the next place to resume.
3. Save it as a project log or sticky note.

## 5. Risks / Blockers

- Local-only mode cannot infer deeper project meaning without an AI provider.
- The notes may still need manual grouping.

## 6. Recovery Roadmap

Now: Preserve the fragments.

Next: Choose the most important unfinished thread.

Later: Use an AI provider if you want a deeper synthesis.

## 7. Reentry Prompt

Help me resume from the most important unfinished fragment in this saved context.`;
}

function extractOutputText(data: unknown): string {
  if (
    typeof data === "object" &&
    data !== null &&
    "output_text" in data &&
    typeof data.output_text === "string"
  ) {
    return data.output_text;
  }

  if (
    typeof data === "object" &&
    data !== null &&
    "output" in data &&
    Array.isArray(data.output)
  ) {
    return data.output
      .flatMap((item) => {
        if (
          typeof item === "object" &&
          item !== null &&
          "content" in item &&
          Array.isArray(item.content)
        ) {
          return item.content;
        }
        return [];
      })
      .map((content) => {
        if (
          typeof content === "object" &&
          content !== null &&
          "text" in content &&
          typeof content.text === "string"
        ) {
          return content.text;
        }
        return "";
      })
      .join("\n")
      .trim();
  }

  return "";
}

function extractChatText(data: unknown): string {
  if (
    typeof data === "object" &&
    data !== null &&
    "choices" in data &&
    Array.isArray(data.choices)
  ) {
    return data.choices
      .map((choice) => {
        if (
          typeof choice === "object" &&
          choice !== null &&
          "message" in choice &&
          typeof choice.message === "object" &&
          choice.message !== null &&
          "content" in choice.message &&
          typeof choice.message.content === "string"
        ) {
          return choice.message.content;
        }
        return "";
      })
      .join("\n")
      .trim();
  }

  return "";
}

function extractOllamaText(data: unknown): string {
  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof data.message === "object" &&
    data.message !== null &&
    "content" in data.message &&
    typeof data.message.content === "string"
  ) {
    return data.message.content.trim();
  }

  if (
    typeof data === "object" &&
    data !== null &&
    "response" in data &&
    typeof data.response === "string"
  ) {
    return data.response.trim();
  }

  return "";
}

export async function POST(request: Request) {
  let body: {
    context?: unknown;
    aiMode?: unknown;
    model?: unknown;
    provider?: unknown;
    baseUrl?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const context =
    typeof body.context === "string" ? redactSecrets(body.context).trim() : "";

  if (!context) {
    return NextResponse.json(
      { error: "Paste some project context first." },
      { status: 400 },
    );
  }

  if (context.length > MAX_CONTEXT_LENGTH) {
    return NextResponse.json(
      {
        error: `Project context is too long. Keep it under ${MAX_CONTEXT_LENGTH.toLocaleString()} characters.`,
      },
      { status: 413 },
    );
  }

  const aiMode =
    body.aiMode === "api" || body.aiMode === "local-ilm"
      ? body.aiMode
      : "local";
  if (aiMode === "local") {
    return NextResponse.json({ report: createLocalRecoveryReport(context) });
  }

  const requestModel = typeof body.model === "string" ? body.model.trim() : "";
  const provider =
    body.provider === "custom" ||
    body.provider === "local-openai" ||
    body.provider === "ollama"
      ? body.provider
      : "openai";
  const requestBaseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  const isLocalProvider = provider === "local-openai" || provider === "ollama";
  const apiKey = isLocalProvider ? "" : await getStoredApiKey();
  const model =
    requestModel ||
    (provider === "ollama" ? "llama3.1" : provider === "local-openai" ? "local-model" : "gpt-5.1");
  const baseUrl =
    requestBaseUrl ||
    (provider === "ollama"
      ? OLLAMA_CHAT_URL
      : provider === "local-openai"
        ? LOCAL_OPENAI_URL
        : provider === "custom"
          ? ""
          : OPENAI_RESPONSES_URL);

  if (!apiKey && !isLocalProvider) {
    return NextResponse.json(
      { error: "Add an API key in Settings before using provider mode." },
      { status: 500 },
    );
  }

  if ((provider === "custom" || isLocalProvider) && !baseUrl) {
    return NextResponse.json(
      { error: "Add your model provider endpoint in Settings." },
      { status: 500 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const usesResponsesApi = provider === "openai" && baseUrl === OPENAI_RESPONSES_URL;
    const usesOllamaApi = provider === "ollama";
    const response = await fetch(baseUrl || OPENAI_CHAT_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(
        usesOllamaApi
          ? {
              model,
              messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: context },
              ],
              stream: false,
            }
          : usesResponsesApi
          ? {
              model,
              instructions: SYSTEM_PROMPT,
              input: context,
              max_output_tokens: 1200,
            }
          : {
              model,
              messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: context },
              ],
              max_tokens: 1200,
            },
      ),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: redactSecrets(data.error?.message || "AI request failed.") },
        { status: response.status },
      );
    }

    const report = usesResponsesApi
      ? extractOutputText(data)
      : usesOllamaApi
        ? extractOllamaText(data)
        : extractChatText(data) || extractOutputText(data);

    if (!report) {
      return NextResponse.json(
        { error: "The report came back empty. Try a smaller or clearer set of notes." },
        { status: 502 },
      );
    }

    return NextResponse.json({ report: redactSecrets(report) });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json(
        { error: "The recovery took too long. Try a smaller bundle of notes." },
        { status: 504 },
      );
    }

    return NextResponse.json(
      { error: "Unable to reach the AI service. Check your connection and saved API key." },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
