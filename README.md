# Where Was I?

A small single-page project recovery tool. Paste messy notes, chat excerpts,
unfinished tasks, ideas, roadmap scraps, or blockers, then get a structured
markdown recovery report.

## Features

- Large textarea for project context
- App icon and calm identity mark
- Built-in sample notes for first-time testing
- Setup hints for recovery mode, notes, and history
- Privacy & Data Awareness screen with local-first behavior explained
- First-run data awareness and first AI-assisted request notices
- Server-side AI API route so the API key is not exposed to the browser
- Loading and error states
- Lightweight markdown report rendering with headings, lists, bold text, inline code, and code blocks
- Local context history with names, timestamps, and entry types
- Sticky-note style entries for one-off reminders
- Search and filter for saved history
- Edit saved history entries
- Export history as markdown
- Export and import JSON history backups
- Optional "do not save this recovery" privacy mode
- OS credential storage for provider API keys
- Local-only mode that does not require an API key
- Local ILM support for Ollama or OpenAI-compatible local servers
- Copy to clipboard
- Download as `.md`
- No database, auth, or payments

## Product Feel

ReThread is designed as a calm continuity recovery environment, not a
productivity dashboard or chatbot. The UX goal is to help someone move from
fragmented project context back into a clear place to resume.

See [docs/UX_DESIGN.md](docs/UX_DESIGN.md) for the full design direction,
including layout, palette, microcopy, animation, and future Tailwind/shadcn/ui
guidance.

## Setup

Install dependencies:

```bash
npm install
```

Run the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Desktop App

ReThread can also be packaged as a local desktop app for macOS and Windows.

Development flow:

```bash
npm run dev
npm run desktop:dev
```

Build installers:

```bash
npm run dist:mac
npm run dist:win
npm run dist:linux
```

Desktop builds use Electron and run the Next.js app on a local server inside the
app. Users can choose local-only mode, connect to a local ILM, or add their own
OpenAI API key or another OpenAI-compatible provider endpoint in Settings. API
keys are stored in OS credential storage, not browser local storage.

App icons are generated from `build/icon-source.png` and wired for macOS
(`build/icon.icns`), Windows (`build/icon.ico`), Linux (`build/icon.png`), and
the in-app browser icon (`public/icon.png`).

Linux currently builds as an AppImage for the MVP. Add a public homepage and
maintainer email before enabling `.deb` packaging.

## How It Works

The browser posts pasted project context to `app/api/recover/route.ts`. The
server route sends that text to the OpenAI Responses API with a recovery prompt
and returns markdown to the page.

Users can also bring their own model provider. OpenAI is the default. Hosted and
local OpenAI-compatible providers should expose a `/chat/completions` endpoint.
Ollama-compatible local ILMs can use `http://127.0.0.1:11434/api/chat`.

Suggested local ILM presets:

- Local OpenAI-compatible ILM: `http://127.0.0.1:1234/v1/chat/completions`
- Local Ollama ILM: `http://127.0.0.1:11434/api/chat`

Context history is stored in browser `localStorage`, not a database. Entries
stay on the same device/browser and can be loaded back into the textarea later.
Use the JSON backup export/import if you want to move local history between
browsers or devices.

## Privacy & History

Saved history stays in the browser's local storage and is not encrypted by the
app. Anyone with access to the same browser profile may be able to view saved
entries.

Local-only recovery does not require an API key and does not send notes to an AI
provider. Local ILM recovery sends selected context only to the local endpoint
you configure. Hosted provider recovery sends selected context directly to the
configured AI provider. Review pasted notes before using AI-assisted mode,
especially if they include private, client, legal, medical, financial, or
workplace information.

API keys are stored using OS credential storage: Keychain on macOS and
Credential Manager on Windows. ReThread does not collect, proxy, export, copy, or
reveal saved API keys.

ReThread currently does not use background telemetry and does not include a
crash reporter or debug export.

ReThread is an assistive organization and continuity recovery tool. It does not
provide legal, medical, financial, employment, security, or professional advice.
AI-generated outputs may be incomplete or inaccurate; review important results
before relying on them.

See [docs/SECURITY.md](docs/SECURITY.md) for contributor safety rules.

Deleting a history entry removes it from local browser storage.

Turn on "Do not save this recovery to history" before recovering a sensitive
one-off context. The recovery can still be copied or downloaded, but it will not
be automatically logged.

## Recovery Report Sections

1. Current State
2. What Changed
3. Unresolved Threads
4. Next 3 Actions
5. Risks / Blockers
6. Recovery Roadmap
7. Reentry Prompt
