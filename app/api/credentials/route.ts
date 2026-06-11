import { NextResponse } from "next/server";

import {
  deleteStoredApiKey,
  getCredentialStatus,
  saveStoredApiKey,
} from "@/lib/credentials";
import { maskSecret, redactSecrets } from "@/lib/redaction";

export async function GET() {
  try {
    return NextResponse.json(await getCredentialStatus());
  } catch (err) {
    return NextResponse.json(
      {
        error: redactSecrets(
          err instanceof Error ? err.message : "Credential storage unavailable.",
        ),
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: { apiKey?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (apiKey.length < 8) {
    return NextResponse.json(
      { error: "Enter a valid provider API key." },
      { status: 400 },
    );
  }

  try {
    await saveStoredApiKey(apiKey);
    return NextResponse.json({
      apiKeyConfigured: true,
      maskedKey: maskSecret(apiKey),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: redactSecrets(
          err instanceof Error ? err.message : "Could not save API key.",
        ),
      },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  try {
    await deleteStoredApiKey();
    return NextResponse.json({ apiKeyConfigured: false, maskedKey: "" });
  } catch (err) {
    return NextResponse.json(
      {
        error: redactSecrets(
          err instanceof Error ? err.message : "Could not delete API key.",
        ),
      },
      { status: 500 },
    );
  }
}
