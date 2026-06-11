import { NextResponse } from "next/server";

import { getStoredApiKey } from "@/lib/credentials";
import { redactSecrets } from "@/lib/redaction";

const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
const LOCAL_OPENAI_URL = "http://127.0.0.1:1234/v1/chat/completions";
const OLLAMA_CHAT_URL = "http://127.0.0.1:11434/api/chat";

export async function POST(request: Request) {
  let body: { provider?: unknown; baseUrl?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const provider =
    body.provider === "custom" ||
    body.provider === "local-openai" ||
    body.provider === "ollama"
      ? body.provider
      : "openai";
  const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  const apiKey = await getStoredApiKey();
  const isLocalProvider = provider === "local-openai" || provider === "ollama";

  if (!apiKey && !isLocalProvider) {
    return NextResponse.json(
      { error: "Add an API key before testing the connection." },
      { status: 400 },
    );
  }

  if (provider === "custom" && !baseUrl) {
    return NextResponse.json(
      { error: "Add a provider endpoint before testing the connection." },
      { status: 400 },
    );
  }

  try {
    const targetUrl =
      provider === "openai"
        ? OPENAI_MODELS_URL
        : provider === "ollama"
          ? baseUrl || OLLAMA_CHAT_URL
          : provider === "local-openai"
            ? baseUrl || LOCAL_OPENAI_URL
            : baseUrl;
    const usesOllamaApi = provider === "ollama";
    const response = await fetch(targetUrl, {
      method: provider === "openai" ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body:
        usesOllamaApi
          ? JSON.stringify({
              model: "llama3.1",
              messages: [{ role: "user", content: "connection test" }],
              stream: false,
            })
          : provider !== "openai"
          ? JSON.stringify({
              model: "connection-test",
              messages: [{ role: "user", content: "connection test" }],
              max_tokens: 1,
            })
          : undefined,
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Connection test did not succeed. Check the key and provider." },
        { status: response.status },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error: redactSecrets(
          err instanceof Error ? err.message : "Connection test failed.",
        ),
      },
      { status: 502 },
    );
  }
}
