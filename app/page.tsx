"use client";

import { useEffect, useMemo, useState } from "react";

import { containsSecret, redactSecrets } from "@/lib/redaction";
import {
  createSafeHistoryBackup,
  formatHistoryAsMarkdown as formatHistoryAsMarkdownUtil,
} from "@/lib/history-export";

const examplePlaceholder = `Paste notes, chat excerpts, unfinished tasks, roadmap scraps, bug notes, or anything else you need to recover from.

No need to clean it up first.`;

const sampleNotes = `Project: ReThread

Notes:
- New local-first desktop app for recovering project continuity after interruption.
- MVP includes recovery report, local history, privacy mode, exports/imports, secure key storage, and local ILM support.
- Need to make the first-run experience feel calmer and more obvious.

Unfinished:
- Verify desktop installers across Mac, Linux, and Windows.
- Add final release notes.
- Confirm signing/notarization plan.

Blockers:
- Windows and macOS signing are not configured yet.
- Linux .deb packaging needs a public homepage and maintainer email.

Next idea:
Create a short demo recovery entry for first-time users.`;

const MAX_CONTEXT_LENGTH = 20000;
const HISTORY_KEY = "where-was-i-history";
const SETTINGS_KEY = "where-was-i-settings";
const SAFETY_SEEN_KEY = "where-was-i-safety-seen";
const AI_NOTICE_SEEN_KEY = "where-was-i-ai-notice-seen";

type HistoryKind = "project-log" | "sticky-note" | "one-off";
type HistoryFilter = "all" | HistoryKind;
type AiMode = "local" | "api";
type Provider = "openai" | "custom" | "local-openai" | "ollama";

type HistoryEntry = {
  id: string;
  title: string;
  kind: HistoryKind;
  createdAt: string;
  context: string;
  report: string;
};

type LocalSettings = {
  aiMode: AiMode;
  provider: Provider;
  model: string;
  baseUrl: string;
};

const historyKindLabels: Record<HistoryKind, string> = {
  "project-log": "Project log",
  "sticky-note": "Sticky note",
  "one-off": "One-off",
};

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

function renderMarkdown(markdown: string) {
  const lines = markdown.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let orderedItems: string[] = [];
  let codeLines: string[] = [];
  let isCodeBlock = false;

  function flushList() {
    if (!listItems.length) return;
    blocks.push(
      <ul key={`list-${blocks.length}`}>
        {listItems.map((item, index) => (
          <li key={`${item}-${index}`}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  }

  function flushOrderedList() {
    if (!orderedItems.length) return;
    blocks.push(
      <ol key={`ordered-${blocks.length}`}>
        {orderedItems.map((item, index) => (
          <li key={`${item}-${index}`}>{renderInlineMarkdown(item)}</li>
        ))}
      </ol>,
    );
    orderedItems = [];
  }

  function flushCodeBlock() {
    if (!codeLines.length) return;
    blocks.push(
      <pre key={`code-${blocks.length}`}>
        <code>{codeLines.join("\n")}</code>
      </pre>,
    );
    codeLines = [];
  }

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      flushList();
      flushOrderedList();
      if (isCodeBlock) {
        flushCodeBlock();
        isCodeBlock = false;
      } else {
        isCodeBlock = true;
      }
      return;
    }
    if (isCodeBlock) {
      codeLines.push(line);
      return;
    }
    if (!trimmed) {
      flushList();
      flushOrderedList();
      return;
    }
    const unorderedItem = trimmed.match(/^[-*]\s+(.+)$/);
    const orderedItem = trimmed.match(/^\d+\.\s+(.+)$/);
    if (unorderedItem || orderedItem) {
      if (unorderedItem) {
        flushOrderedList();
        listItems.push(unorderedItem[1] || "");
      } else if (orderedItem) {
        flushList();
        orderedItems.push(orderedItem[1] || "");
      }
      return;
    }
    flushList();
    flushOrderedList();
    if (trimmed.startsWith("### ")) {
      blocks.push(<h3 key={index}>{renderInlineMarkdown(trimmed.slice(4))}</h3>);
    } else if (trimmed.startsWith("## ")) {
      blocks.push(<h2 key={index}>{renderInlineMarkdown(trimmed.slice(3))}</h2>);
    } else if (trimmed.startsWith("# ")) {
      blocks.push(<h1 key={index}>{renderInlineMarkdown(trimmed.slice(2))}</h1>);
    } else {
      blocks.push(<p key={index}>{renderInlineMarkdown(trimmed)}</p>);
    }
  });

  flushList();
  flushOrderedList();
  flushCodeBlock();
  return blocks;
}

export default function Home() {
  const [context, setContext] = useState("");
  const [report, setReport] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [entryTitle, setEntryTitle] = useState("");
  const [entryKind, setEntryKind] = useState<HistoryKind>("project-log");
  const [historyMessage, setHistoryMessage] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [editingId, setEditingId] = useState("");
  const [doNotSave, setDoNotSave] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>("local");
  const [provider, setProvider] = useState<Provider>("openai");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [maskedKey, setMaskedKey] = useState("");
  const [model, setModel] = useState("gpt-5.1");
  const [baseUrl, setBaseUrl] = useState("");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [secretWarning, setSecretWarning] = useState("");
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aiNoticeOpen, setAiNoticeOpen] = useState(false);

  useEffect(() => {
    setFirstRunOpen(window.localStorage.getItem(SAFETY_SEEN_KEY) !== "true");

    const savedHistory = window.localStorage.getItem(HISTORY_KEY);
    if (savedHistory) {
      try {
        const parsedHistory = JSON.parse(savedHistory);
        if (Array.isArray(parsedHistory)) setHistory(redactHistory(parsedHistory));
      } catch {
        setHistoryMessage("Saved history could not be loaded.");
      }
    }

    const savedSettings = window.localStorage.getItem(SETTINGS_KEY);
    if (savedSettings) {
      try {
        const parsedSettings = JSON.parse(savedSettings) as Partial<LocalSettings>;
        if ("apiKey" in parsedSettings) {
          setSettingsMessage("A previously saved plaintext key setting was removed.");
        }
        if (parsedSettings.aiMode === "local" || parsedSettings.aiMode === "api") {
          setAiMode(parsedSettings.aiMode);
        }
        if (
          parsedSettings.provider === "openai" ||
          parsedSettings.provider === "custom" ||
          parsedSettings.provider === "local-openai" ||
          parsedSettings.provider === "ollama"
        ) {
          setProvider(parsedSettings.provider);
        }
        if (typeof parsedSettings.model === "string" && parsedSettings.model) {
          setModel(parsedSettings.model);
        }
        if (typeof parsedSettings.baseUrl === "string") {
          setBaseUrl(parsedSettings.baseUrl);
        }
      } catch {
        setSettingsMessage("Saved settings could not be loaded.");
      }
    }

    void refreshCredentialStatus();
  }, []);

  useEffect(() => {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(redactHistory(history)));
  }, [history]);

  useEffect(() => {
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ aiMode, provider, model, baseUrl }),
    );
  }, [aiMode, provider, model, baseUrl]);

  const trimmedContext = context.trim();
  const charactersRemaining = MAX_CONTEXT_LENGTH - context.length;
  const isOverLimit = charactersRemaining < 0;
  const canSubmit = useMemo(
    () => trimmedContext.length > 0 && !isLoading && !isOverLimit,
    [trimmedContext.length, isLoading, isOverLimit],
  );
  const canSave = useMemo(
    () => trimmedContext.length > 0 && !isOverLimit,
    [trimmedContext.length, isOverLimit],
  );
  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return history.filter((entry) => {
      const matchesKind = historyFilter === "all" || entry.kind === historyFilter;
      const searchableText = `${entry.title} ${entry.context} ${entry.report}`.toLowerCase();
      return matchesKind && (!query || searchableText.includes(query));
    });
  }, [history, historyFilter, historySearch]);

  async function recoverThread(skipAiNotice = false) {
    if (!trimmedContext) {
      setError("Paste some project context first.");
      return;
    }
    if (isOverLimit) {
      setError(
        `This is ${Math.abs(charactersRemaining).toLocaleString()} characters over the limit. Trim it a little and try again.`,
      );
      return;
    }
    if (
      aiMode === "api" &&
      !skipAiNotice &&
      window.localStorage.getItem(AI_NOTICE_SEEN_KEY) !== "true"
    ) {
      setAiNoticeOpen(true);
      setError("");
      return;
    }

    setIsLoading(true);
    setError("");
    setCopied(false);
    try {
      const response = await fetch("/api/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: redactSecrets(trimmedContext),
          aiMode,
          provider,
          model: model.trim(),
          baseUrl: baseUrl.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Something went wrong.");
      const safeReport = redactSecrets(data.report || "");
      setReport(safeReport);
      if (!doNotSave) saveHistoryEntry(safeReport);
    } catch (err) {
      setError(err instanceof Error ? redactSecrets(err.message) : "Something went sideways. Try again in a moment.");
    } finally {
      setIsLoading(false);
    }
  }

  function normalizeProvider(value: string): Provider {
    if (value === "custom" || value === "local-openai" || value === "ollama") {
      return value;
    }
    return "openai";
  }

  function defaultEndpointForProvider(value: Provider) {
    if (value === "local-openai") return "http://127.0.0.1:1234/v1/chat/completions";
    if (value === "ollama") return "http://127.0.0.1:11434/api/chat";
    return "";
  }

  function handleProviderChange(value: string) {
    const nextProvider = normalizeProvider(value);
    setProvider(nextProvider);
    setBaseUrl((current) => current || defaultEndpointForProvider(nextProvider));
    if (nextProvider === "ollama" && model === "gpt-5.1") setModel("llama3.1");
    if (nextProvider === "local-openai" && model === "gpt-5.1") setModel("local-model");
  }

  function makeFallbackTitle() {
    const firstLine = trimmedContext.split("\n").find(Boolean);
    if (!firstLine) return "Untitled note";
    return firstLine.length > 48 ? `${firstLine.slice(0, 48)}...` : firstLine;
  }

  function redactHistory(entries: HistoryEntry[]) {
    return entries.map((entry) => ({
      ...entry,
      title: redactSecrets(entry.title),
      context: redactSecrets(entry.context),
      report: redactSecrets(entry.report),
    }));
  }

  function saveHistoryEntry(reportText = report) {
    if (!canSave) {
      setHistoryMessage("Add context before saving a history entry.");
      return;
    }
    const entry: HistoryEntry = {
      id: crypto.randomUUID(),
      title: redactSecrets(entryTitle.trim() || makeFallbackTitle()),
      kind: entryKind,
      createdAt: new Date().toISOString(),
      context: redactSecrets(trimmedContext),
      report: redactSecrets(reportText),
    };
    setHistory((current) => {
      if (editingId) {
        return current.map((item) =>
          item.id === editingId
            ? { ...item, title: entry.title, kind: entry.kind, context: entry.context, report: entry.report }
            : item,
        );
      }
      return [entry, ...current].slice(0, 50);
    });
    setEntryTitle("");
    setEditingId("");
    setHistoryMessage(editingId ? "Updated history entry." : "Saved to context history.");
  }

  function loadHistoryEntry(entry: HistoryEntry) {
    setContext(redactSecrets(entry.context));
    setReport(redactSecrets(entry.report));
    setEntryTitle(redactSecrets(entry.title));
    setEntryKind(entry.kind);
    setEditingId("");
    setError("");
    setCopied(false);
    setHistoryMessage("Loaded from context history.");
  }

  function editHistoryEntry(entry: HistoryEntry) {
    loadHistoryEntry(entry);
    setEditingId(entry.id);
    setHistoryMessage("Editing history entry.");
  }

  function deleteHistoryEntry(id: string) {
    setHistory((current) => current.filter((entry) => entry.id !== id));
    setHistoryMessage("Removed from context history.");
  }

  function clearCurrentDraft() {
    setContext("");
    setReport("");
    setEntryTitle("");
    setEntryKind("project-log");
    setEditingId("");
    setError("");
    setCopied(false);
    setHistoryMessage("Current draft cleared.");
  }

  function loadSampleNotes() {
    setContext(redactSecrets(sampleNotes));
    setReport("");
    setEntryTitle("ReThread sample recovery");
    setEntryKind("project-log");
    setEditingId("");
    setError("");
    setCopied(false);
    setHistoryMessage("Sample notes loaded. You can edit them before recovering.");
  }

  function formatEntryDate(value: string) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }

  function exportHistory() {
    if (!history.length) {
      setHistoryMessage("No history entries to export yet.");
      return;
    }
    downloadText("where-was-i-history.md", formatHistoryAsMarkdownUtil(history, formatEntryDate), "text/markdown;charset=utf-8");
    setHistoryMessage("Exported history as markdown.");
  }

  function exportBackup() {
    if (!history.length) {
      setHistoryMessage("No history entries to export yet.");
      return;
    }
    const safeBackup = createSafeHistoryBackup(history, {
      provider,
      aiMode: aiMode === "api",
      localIlm: provider === "local-openai" || provider === "ollama",
      apiKeyConfigured,
    });
    downloadText("where-was-i-history-backup.json", JSON.stringify(safeBackup, null, 2), "application/json;charset=utf-8");
    setHistoryMessage("Exported importable history backup.");
  }

  function isHistoryEntry(value: unknown): value is HistoryEntry {
    if (typeof value !== "object" || value === null) return false;
    const item = value as Partial<HistoryEntry>;
    return (
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.createdAt === "string" &&
      typeof item.context === "string" &&
      typeof item.report === "string" &&
      (item.kind === "project-log" || item.kind === "sticky-note" || item.kind === "one-off")
    );
  }

  async function importBackup(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const importedEntries = Array.isArray(parsed)
        ? parsed
        : typeof parsed === "object" && parsed !== null && "entries" in parsed && Array.isArray(parsed.entries)
          ? parsed.entries
          : [];
      if (!importedEntries.length || !importedEntries.every(isHistoryEntry)) {
        setHistoryMessage("Import failed. Choose a Where Was I history JSON backup.");
        return;
      }
      setHistory((current) => {
        const existingIds = new Set(current.map((entry) => entry.id));
        const imported = redactHistory(importedEntries).filter((entry) => !existingIds.has(entry.id));
        return [...imported, ...current].slice(0, 100);
      });
      setHistoryMessage(`Imported ${importedEntries.length.toLocaleString()} history entries.`);
    } catch {
      setHistoryMessage("Import failed. Choose a valid JSON backup file.");
    }
  }

  function downloadText(filename: string, text: string, type: string) {
    const blob = new Blob([redactSecrets(text)], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copyReport() {
    if (!report) return;
    await navigator.clipboard.writeText(redactSecrets(report));
    setCopied(true);
  }

  function downloadReport() {
    if (report) downloadText("where-was-i-recovery-report.md", report, "text/markdown;charset=utf-8");
  }

  function handleContextChange(value: string) {
    if (containsSecret(value)) {
      setSecretWarning("This looked like an API key or secret, so ReThread redacted it before processing.");
      setContext(redactSecrets(value));
      return;
    }
    setContext(value);
  }

  function dismissFirstRun() {
    window.localStorage.setItem(SAFETY_SEEN_KEY, "true");
    setFirstRunOpen(false);
  }

  function continueWithAiRecovery() {
    window.localStorage.setItem(AI_NOTICE_SEEN_KEY, "true");
    setAiNoticeOpen(false);
    void recoverThread(true);
  }

  function switchToLocalOnlyFromNotice() {
    setAiMode("local");
    setAiNoticeOpen(false);
    setSettingsMessage("Switched to Local-only mode.");
  }

  async function refreshCredentialStatus() {
    try {
      const response = await fetch("/api/credentials");
      const data = await response.json();
      if (response.ok) {
        setApiKeyConfigured(Boolean(data.apiKeyConfigured));
        setMaskedKey(data.maskedKey || "");
      }
    } catch {
      setSettingsMessage("Credential status could not be checked.");
    }
  }

  async function saveApiKey() {
    if (!apiKeyInput.trim()) {
      setSettingsMessage("Paste a key before saving.");
      return;
    }
    try {
      const response = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKeyInput.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save API key.");
      setApiKeyInput("");
      setApiKeyConfigured(true);
      setMaskedKey(data.maskedKey || "");
      setSettingsMessage("API key saved to secure credential storage.");
    } catch (err) {
      setSettingsMessage(err instanceof Error ? redactSecrets(err.message) : "Could not save API key.");
    }
  }

  async function deleteApiKey() {
    try {
      const response = await fetch("/api/credentials", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete API key.");
      setApiKeyInput("");
      setApiKeyConfigured(false);
      setMaskedKey("");
      setSettingsMessage("API key deleted from secure credential storage.");
    } catch (err) {
      setSettingsMessage(err instanceof Error ? redactSecrets(err.message) : "Could not delete API key.");
    }
  }

  async function testConnection() {
    try {
      const response = await fetch("/api/credentials/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, baseUrl }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Connection test failed.");
      setSettingsMessage("Connection looks good.");
    } catch (err) {
      setSettingsMessage(err instanceof Error ? redactSecrets(err.message) : "Connection test failed.");
    }
  }

  return (
    <main className="page-shell">
      <section className="intro">
        <div className="brand-row">
          <img alt="" aria-hidden="true" className="app-icon" src="/icon.png" />
          <div>
            <p className="eyebrow">Project recovery</p>
            <h1>Where Was I?</h1>
          </div>
        </div>
        <div className="intro-copy">
          <p>
            Paste the messy middle of a project and get a calm markdown report
            that shows the current state, open threads, and next actions.
          </p>
          <div className="intro-actions" aria-label="App information">
            <button className="quiet-button" onClick={loadSampleNotes}>Load Sample Notes</button>
            <button className="text-button" onClick={() => setAboutOpen((current) => !current)}>
              {aboutOpen ? "Hide Privacy & Data" : "Privacy & Data Awareness"}
            </button>
          </div>
        </div>
      </section>

      {aboutOpen ? (
        <section className="about-panel" aria-label="Privacy and data awareness">
          <div>
            <p className="eyebrow">Privacy & Data Awareness</p>
            <h2>Continuity recovery, with clear data choices</h2>
            <p>
              ReThread is designed to help you recover continuity while keeping
              you aware of what data stays local and what may be sent to an AI provider.
            </p>
          </div>
          <div className="data-awareness-grid">
            <article><h3>What stays local</h3><ul><li>Notes in Local-only mode.</li><li>Saved recovery sessions, if you choose to store them locally.</li><li>App settings stored on your device.</li><li>API keys stored in your operating system&apos;s secure credential storage.</li></ul></article>
            <article><h3>What may leave your device</h3><ul><li>Selected notes are sent to an AI provider only when AI-assisted mode is used.</li><li>Provider requests are made directly from your device to your chosen provider.</li></ul></article>
            <article><h3>What ReThread does not do</h3><ul><li>Does not collect API keys.</li><li>Does not proxy AI requests through Ink & Lantern Studio servers.</li><li>Does not sell user notes.</li><li>Does not upload notes silently.</li><li>Does not include keys in exports.</li><li>Does not intentionally log secrets.</li></ul></article>
            <article><h3>User responsibility</h3><ul><li>Review sensitive content before using AI mode.</li><li>Provider terms apply when using external AI services.</li><li>Review AI-generated outputs before relying on them.</li></ul></article>
            <article><h3>AI limitations</h3><ul><li>Summaries may omit details.</li><li>Priorities may be wrong.</li><li>Unresolved threads may be misclassified.</li><li>You remain responsible for final decisions.</li></ul></article>
            <article><h3>Terms / Disclaimer</h3><p>ReThread is an assistive organization and continuity recovery tool. It does not provide legal, medical, financial, employment, security, or professional advice. AI-generated outputs may be incomplete or inaccurate. Review important results before relying on them.</p></article>
            <article><h3>Telemetry</h3><p>ReThread currently does not use background telemetry.</p></article>
            <article><h3>Crash / debug data</h3><p>ReThread does not currently include a crash reporter or debug export. If one is added later, it should redact secrets, avoid raw notes unless you choose to include them, and never include API keys or tokens.</p></article>
          </div>
        </section>
      ) : null}

      <section className="setup-hints" aria-label="Setup hints">
        <article><h2>1. Choose a mode</h2><p>Use local-only for private organization, local ILM for on-device models, or hosted provider mode when you want deeper AI help.</p></article>
        <article><h2>2. Drop in fragments</h2><p>Paste notes as-is. ReThread will redact likely secrets before processing and keep the report structured.</p></article>
        <article><h2>3. Save the thread</h2><p>Name important recoveries as project logs, or use sticky notes for quick reminders you want to find later.</p></article>
      </section>

      {firstRunOpen ? (
        <section className="safety-disclosure" aria-label="First-run data awareness">
          <div>
            <p className="eyebrow">Data awareness</p>
            <h2>Your workspace, your context</h2>
            <p>ReThread is local-first. Your pasted notes stay on your device by default, and Local-only mode does not send notes to an AI provider.</p>
            <p>If you enable AI-assisted mode, selected notes may be sent directly to the AI provider connected with your API key. ReThread does not collect or proxy API keys; keys are stored using your operating system&apos;s secure credential storage.</p>
            <p>AI summaries may be imperfect, so review important outputs before relying on them.</p>
          </div>
          <button onClick={dismissFirstRun}>I understand</button>
        </section>
      ) : null}

      {aiNoticeOpen ? (
        <section className="safety-disclosure" aria-label="AI-assisted recovery notice">
          <div>
            <p className="eyebrow">Before AI-assisted recovery</p>
            <h2>Review selected notes before continuing</h2>
            <p>AI-assisted recovery will send the selected notes to your chosen AI provider for processing. Review your notes before continuing, especially if they contain private, client, legal, medical, financial, or workplace information.</p>
          </div>
          <div className="notice-actions">
            <button onClick={continueWithAiRecovery}>Continue</button>
            <button className="quiet-button" onClick={switchToLocalOnlyFromNotice}>Use Local-only Mode</button>
          </div>
        </section>
      ) : null}

      <section className="workspace" aria-label="Project recovery workspace">
        <div className="input-panel">
          <div className="panel-title-row">
            <label htmlFor="project-context">Project context</label>
            <button className="text-button" onClick={() => setSettingsOpen((current) => !current)}>
              {settingsOpen ? "Hide Settings" : "Settings"}
            </button>
          </div>

          {settingsOpen ? (
            <div className="settings-panel">
              <div>
                <label htmlFor="ai-mode">Recovery mode</label>
                <select id="ai-mode" onChange={(event) => setAiMode(event.target.value === "api" ? "api" : "local")} value={aiMode}>
                  <option value="local">Local-only</option>
                  <option value="api">AI-assisted</option>
                </select>
                <div className="mode-copy" aria-live="polite">
                  {aiMode === "local" ? (
                    <p><strong>Local-only:</strong> Organize and recover context without sending notes to an AI provider.</p>
                  ) : (
                    <p><strong>AI-assisted:</strong> Use your own API key to generate recovery summaries. Selected notes may be sent directly to your chosen AI provider.</p>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="provider">Model provider</label>
                <select disabled={aiMode === "local"} id="provider" onChange={(event) => handleProviderChange(event.target.value)} value={provider}>
                  <option value="openai">OpenAI</option>
                  <option value="custom">Hosted OpenAI-compatible API</option>
                  <option value="local-openai">Local OpenAI-compatible ILM</option>
                  <option value="ollama">Local Ollama ILM</option>
                </select>
                <p className="helper-text">Provider availability does not imply endorsement, partnership, or official affiliation. You are responsible for your own provider account, API key, billing, and usage.</p>
              </div>
              {aiMode === "api" && provider !== "local-openai" && provider !== "ollama" ? (
                <div className="key-panel">
                  <p>Your API key is stored locally using your operating system&apos;s secure credential storage. ReThread does not collect, proxy, reveal, export, or log your key.</p>
                  <p>API key: <strong>{apiKeyConfigured ? maskedKey : "Not configured"}</strong></p>
                  <input autoComplete="off" aria-label="Replacement API key" onChange={(event) => setApiKeyInput(event.target.value)} placeholder={apiKeyConfigured ? "Paste a replacement key" : "Paste your provider API key"} type="password" value={apiKeyInput} />
                  <div className="key-actions">
                    <button disabled={!apiKeyInput.trim()} onClick={saveApiKey}>Replace Key</button>
                    <button disabled={!apiKeyConfigured} onClick={testConnection}>Test connection</button>
                    <button disabled={!apiKeyConfigured} onClick={deleteApiKey}>Delete key</button>
                  </div>
                </div>
              ) : null}
              <div>
                <label htmlFor="model">Model</label>
                <input disabled={aiMode === "local"} id="model" onChange={(event) => setModel(event.target.value)} placeholder={provider === "ollama" ? "llama3.1" : "gpt-5.1"} value={model} />
              </div>
              {provider === "custom" || provider === "local-openai" || provider === "ollama" ? (
                <div>
                  <label htmlFor="base-url">API endpoint</label>
                  <input disabled={aiMode === "local"} id="base-url" onChange={(event) => setBaseUrl(event.target.value)} placeholder={defaultEndpointForProvider(provider) || "https://provider.example/v1/chat/completions"} value={baseUrl} />
                </div>
              ) : null}
              <p className="helper-text">Local-only mode organizes notes without sending them to an AI provider. Local ILM mode talks only to the endpoint on this machine. Hosted provider mode retrieves your key from OS credential storage only when making the request.</p>
              {settingsMessage ? <p className="history-message">{settingsMessage}</p> : null}
            </div>
          ) : null}

          <textarea id="project-context" value={context} onChange={(event) => handleContextChange(event.target.value)} placeholder={examplePlaceholder} maxLength={MAX_CONTEXT_LENGTH + 1000} />
          {secretWarning ? <p className="warning">{secretWarning}</p> : null}
          <p className="helper-text">Tip: Review pasted notes before using AI mode. Remove anything you would not want sent to your selected provider.</p>
          <div className="actions">
            <button disabled={!canSubmit} onClick={() => void recoverThread()}>{isLoading ? "Recovering..." : "Recover My Thread"}</button>
            <button className="quiet-button" disabled={!context && !report} onClick={clearCurrentDraft}>Clear Current Draft</button>
            <span className={isOverLimit ? "limit-warning" : undefined}>{context.length.toLocaleString()} / {MAX_CONTEXT_LENGTH.toLocaleString()} characters</span>
          </div>
          <label className="checkbox-row"><input checked={doNotSave} onChange={(event) => setDoNotSave(event.target.checked)} type="checkbox" />Do not save this recovery to history</label>
          <p className="helper-text">Best with a messy but focused bundle of notes. If it is huge, recover one project slice at a time.</p>
          {error ? <p className="error">{error}</p> : null}
        </div>

        <div className="output-panel">
          <div className="output-header">
            <h2>Recovery report</h2>
            <div className="secondary-actions">
              <button disabled={!report} onClick={copyReport}>{copied ? "Copied" : "Copy"}</button>
              <button disabled={!report} onClick={downloadReport}>Download</button>
            </div>
          </div>
          <article className="markdown-output">
            {isLoading ? <p className="muted">Reading the thread back into shape...</p> : report ? renderMarkdown(report) : <p className="muted">Your structured recovery report will appear here.</p>}
          </article>
        </div>
      </section>

      <section className="history-panel" aria-label="Context history">
        <div className="history-header">
          <div><p className="eyebrow">Context history</p><h2>Log it before it drifts</h2></div>
          <button disabled={!canSave} onClick={() => saveHistoryEntry()}>{editingId ? "Update Entry" : "Save Current Context"}</button>
        </div>

        <div className="history-controls">
          <div><label htmlFor="entry-title">Entry name</label><input id="entry-title" value={entryTitle} onChange={(event) => setEntryTitle(event.target.value)} placeholder="Project log, sticky note, or task reminder" /></div>
          <div><label htmlFor="entry-kind">Entry type</label><select id="entry-kind" value={entryKind} onChange={(event) => setEntryKind(event.target.value as HistoryKind)}><option value="project-log">Project log</option><option value="sticky-note">Sticky note</option><option value="one-off">One-off reminder</option></select></div>
        </div>

        <div className="history-tools">
          <div><label htmlFor="history-search">Search history</label><input id="history-search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search names, notes, or reports" /></div>
          <div><label htmlFor="history-filter">Filter</label><select id="history-filter" value={historyFilter} onChange={(event) => setHistoryFilter(event.target.value as HistoryFilter)}><option value="all">All entries</option><option value="project-log">Project logs</option><option value="sticky-note">Sticky notes</option><option value="one-off">One-off reminders</option></select></div>
        </div>

        <div className="history-bulk-actions">
          <button disabled={!history.length} onClick={exportHistory}>Export Markdown</button>
          <button disabled={!history.length} onClick={exportBackup}>Export Backup</button>
          <label className="file-button" htmlFor="history-import">Import Backup</label>
          <input accept="application/json" id="history-import" onChange={(event) => { void importBackup(event.target.files?.[0]); event.target.value = ""; }} type="file" />
        </div>

        <p className="helper-text">Exports include your recovery summaries and project context. ReThread automatically redacts detected API keys and secrets, but you should review exports before sharing.</p>
        <p className="helper-text">Saved locally in this browser only. Use project logs for ongoing work and sticky notes for quick reminders.</p>
        <div className="privacy-note">
          <h3>Privacy & History</h3>
          <p>Saved history stays in this browser&apos;s local storage and is not encrypted by the app. Anyone with access to this browser profile may be able to view saved entries.</p>
          <p>Local-only recovery does not contact a provider. Local ILM recovery sends context to your configured local endpoint, and hosted provider recovery sends it directly to that provider. Avoid pasting passwords, private keys, secrets, or sensitive personal records.</p>
        </div>
        {historyMessage ? <p className="history-message">{historyMessage}</p> : null}

        <div className="history-list">
          {filteredHistory.length ? (
            filteredHistory.map((entry) => (
              <article className="history-entry" key={entry.id}>
                <div><p className="history-kind">{historyKindLabels[entry.kind]}</p><h3>{entry.title}</h3><p>{formatEntryDate(entry.createdAt)}</p></div>
                <div className="history-entry-actions"><button onClick={() => loadHistoryEntry(entry)}>Load</button><button onClick={() => editHistoryEntry(entry)}>Edit</button><button onClick={() => deleteHistoryEntry(entry.id)}>Delete</button></div>
              </article>
            ))
          ) : history.length ? (
            <p className="muted">No history entries match that search.</p>
          ) : (
            <p className="muted">No saved entries yet. Name the current context and save it when you want a breadcrumb back.</p>
          )}
        </div>
      </section>
    </main>
  );
}
