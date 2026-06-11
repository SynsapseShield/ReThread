import { maskSecret } from "./redaction";

const SERVICE = "ReThread";
const ACCOUNT = "ai-provider-api-key";

// Never store API keys in localStorage, exported settings, project files, or
// logs. API keys must remain in OS credential storage and should be retrieved
// only at provider request time.
function getKeytar() {
  // Runtime require keeps Next/Turbopack from trying to bundle keytar's native
  // module into browser code.
  return eval("require")("keytar") as typeof import("keytar");
}

export async function getStoredApiKey() {
  return getKeytar().getPassword(SERVICE, ACCOUNT);
}

export async function saveStoredApiKey(apiKey: string) {
  await getKeytar().setPassword(SERVICE, ACCOUNT, apiKey);
}

export async function deleteStoredApiKey() {
  await getKeytar().deletePassword(SERVICE, ACCOUNT);
}

export async function getCredentialStatus() {
  const apiKey = await getStoredApiKey();
  return {
    apiKeyConfigured: Boolean(apiKey),
    maskedKey: apiKey ? maskSecret(apiKey) : "",
  };
}
