# ReThread Security Notes

ReThread is local-first, but local-first does not mean secrets can be casual.

Contributor rules:

- Never log API keys, bearer tokens, authorization headers, or provider secrets.
- Never serialize secrets into project files, exports, history entries, settings
  snapshots, crash reports, debug output, or localStorage.
- Never add reveal, copy, or export-key features.
- Always run user-visible, exported, copied, logged, or provider-bound text
  through the centralized redaction utility in `lib/redaction.js`.
- Keep the user-facing redaction marker as `[REDACTED_SECRET]` unless there is
  a deliberate product decision to change the copy everywhere.
- Keep safety copy practical and plain-language. Avoid exaggerated security
  claims or promises of flawless results.
- API keys must be stored only through OS credential storage via
  `lib/credentials.ts`.
- Retrieve keys only at request time and use them only in the Authorization
  header.

The UI may show whether a key is configured and may display a masked key hint.
It must never display the full key after save.
