const REDACTION = "[REDACTED_SECRET]";

// Keep every output/export/log path going through this utility. Do not add
// feature-specific secret handling elsewhere; centralizing redaction makes it
// harder to accidentally leak provider keys in future changes.
const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}\b/gi,
  /\b(OPENAI_API_KEY|ANTHROPIC_API_KEY|API_KEY|TOKEN|SECRET|PASSWORD)\s*=\s*["']?[^"'\s\r\n]+["']?/gi,
  /\b(password|passphrase)\s*[:=]\s*["']?[^"'\s\r\n]{8,}["']?/gi,
  /("?(?:apiKey|token|secret|authorization|password|passphrase)"?\s*:\s*")([^"]+)(")/gi,
  /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/=-]{12,}\b/gi,
];

function redactSecrets(value) {
  if (typeof value !== "string" || !value) return value || "";

  return SECRET_PATTERNS.reduce((text, pattern) => {
    if (pattern.source.includes("(?:apiKey|token|secret|authorization|password|passphrase)")) {
      return text.replace(pattern, `$1${REDACTION}$3`);
    }
    return text.replace(pattern, REDACTION);
  }, value);
}

function containsSecret(value) {
  if (typeof value !== "string" || !value) return false;
  return SECRET_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(value);
  });
}

function maskSecret(value) {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (trimmed.length <= 8) return "...";
  const prefix = trimmed.startsWith("sk-") ? "sk-" : "";
  return `${prefix}...${trimmed.slice(-4)}`;
}

function redactObject(value) {
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value)) return value.map(redactObject);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (/apikey|token|secret|authorization|password|passphrase/i.test(key)) {
          return [key, REDACTION];
        }
        return [key, redactObject(item)];
      }),
    );
  }
  return value;
}

module.exports = {
  REDACTION,
  containsSecret,
  maskSecret,
  redactObject,
  redactSecrets,
};
