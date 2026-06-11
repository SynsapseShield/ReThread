export const REDACTION: "[REDACTED_SECRET]";
export function containsSecret(value: string): boolean;
export function maskSecret(value: string): string;
export function redactObject<T>(value: T): T;
export function redactSecrets(value: string): string;
