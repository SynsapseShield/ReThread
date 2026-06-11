const { redactObject, redactSecrets } = require("./redaction.js");

const historyKindLabels = {
  "project-log": "Project log",
  "sticky-note": "Sticky note",
  "one-off": "One-off",
};

function sanitizeHistoryEntry(entry) {
  return {
    id: entry.id,
    title: redactSecrets(entry.title || ""),
    kind: entry.kind,
    createdAt: entry.createdAt,
    context: redactSecrets(entry.context || ""),
    report: redactSecrets(entry.report || ""),
  };
}

function sanitizeHistoryEntries(entries) {
  return entries.map(sanitizeHistoryEntry);
}

function formatHistoryAsMarkdown(entries, formatDate = (value) => value) {
  return sanitizeHistoryEntries(entries)
    .map((entry) => {
      const report = entry.report ? `\n\n## Recovery Report\n\n${entry.report}` : "";
      return `# ${entry.title}

- Type: ${historyKindLabels[entry.kind] || entry.kind}
- Saved: ${formatDate(entry.createdAt)}

## Project Context

${entry.context || "_No context saved._"}${report}`;
    })
    .join("\n\n---\n\n");
}

function createSafeHistoryBackup(entries, metadata = {}) {
  return {
    metadata: redactObject({
      provider: metadata.provider || "local",
      aiMode: Boolean(metadata.aiMode),
      localIlm: Boolean(metadata.localIlm),
      apiKeyConfigured: Boolean(metadata.apiKeyConfigured),
      exportedAt: new Date().toISOString(),
    }),
    entries: sanitizeHistoryEntries(entries),
  };
}

module.exports = {
  createSafeHistoryBackup,
  formatHistoryAsMarkdown,
  sanitizeHistoryEntries,
};
