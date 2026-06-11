export function sanitizeHistoryEntries<T>(entries: T[]): T[];
export function formatHistoryAsMarkdown<T>(
  entries: T[],
  formatDate?: (value: string) => string,
): string;
export function createSafeHistoryBackup<T>(
  entries: T[],
  metadata?: Record<string, unknown>,
): { metadata: Record<string, unknown>; entries: T[] };
