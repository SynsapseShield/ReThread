import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  REDACTION,
  containsSecret,
  maskSecret,
  redactObject,
  redactSecrets,
} = require("../lib/redaction.js");
const {
  createSafeHistoryBackup,
  formatHistoryAsMarkdown,
} = require("../lib/history-export.js");

const openAiKey = "sk-abcdefghijklmnopqrstuvwxyz1234567890";
const bearer = "Bearer abcdefghijklmnopqrstuvwxyz.1234567890";

test("redacts OpenAI-style keys", () => {
  assert.equal(redactSecrets(`key ${openAiKey}`), `key ${REDACTION}`);
});

test("redacts Bearer tokens", () => {
  assert.equal(redactSecrets(`Authorization: ${bearer}`), `Authorization: ${REDACTION}`);
});

test("redacts environment variable assignments", () => {
  assert.equal(redactSecrets(`OPENAI_API_KEY=${openAiKey}`), REDACTION);
  assert.equal(redactSecrets(`TOKEN=${bearer}`), REDACTION);
});

test("redacts JSON apiKey/token/secret fields", () => {
  const input = `{"apiKey":"${openAiKey}","token":"${bearer}","secret":"abc123456789xyz","password":"correct-horse-staple"}`;
  const output = redactSecrets(input);
  assert.equal(output.includes(openAiKey), false);
  assert.equal(output.includes(bearer), false);
  assert.equal(output.includes("correct-horse-staple"), false);
  assert.match(output, /\[REDACTED_SECRET\]/);
});

test("redacts password-like assignments", () => {
  assert.equal(redactSecrets("password=correct-horse-staple"), REDACTION);
});

test("safe history backup never contains raw keys", () => {
  const backup = createSafeHistoryBackup(
    [
      {
        id: "1",
        title: `title ${openAiKey}`,
        kind: "project-log",
        createdAt: "2026-05-18T00:00:00.000Z",
        context: `context ${openAiKey}`,
        report: `report ${bearer}`,
      },
    ],
    { provider: "openai", aiMode: true, localIlm: false, apiKeyConfigured: true, apiKey: openAiKey },
  );
  const json = JSON.stringify(backup);
  assert.equal(json.includes(openAiKey), false);
  assert.equal(json.includes(bearer), false);
});

test("markdown export never contains raw keys", () => {
  const markdown = formatHistoryAsMarkdown([
    {
      id: "1",
      title: "Example",
      kind: "project-log",
      createdAt: "2026-05-18T00:00:00.000Z",
      context: `secret ${openAiKey}`,
      report: `token ${bearer}`,
    },
  ]);
  assert.equal(markdown.includes(openAiKey), false);
  assert.equal(markdown.includes(bearer), false);
});

test("logs/debug objects redact raw keys", () => {
  const log = redactObject({
    headers: { authorization: bearer },
    apiKey: openAiKey,
    message: `failed with ${openAiKey}`,
  });
  const json = JSON.stringify(log);
  assert.equal(json.includes(openAiKey), false);
  assert.equal(json.includes(bearer), false);
});

test("input paste redaction behavior", () => {
  const pasted = `todo\n${openAiKey}`;
  assert.equal(containsSecret(pasted), true);
  assert.equal(redactSecrets(pasted).includes(openAiKey), false);
});

test("masked key display behavior", () => {
  assert.equal(maskSecret(openAiKey), "sk-...7890");
  assert.equal(maskSecret(openAiKey).includes(openAiKey), false);
});

test("safe backup may include local ILM metadata without secrets", () => {
  const backup = createSafeHistoryBackup([], {
    provider: "ollama",
    aiMode: true,
    localIlm: true,
    apiKeyConfigured: false,
  });
  assert.equal(backup.metadata.provider, "ollama");
  assert.equal(backup.metadata.localIlm, true);
  assert.equal(JSON.stringify(backup).includes("Authorization"), false);
});
