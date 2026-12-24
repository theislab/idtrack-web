// The language a visitor reads the site's code in: chosen once, kept in the browser, and followed by every sample of
// the site at once, an answer's and a list's as well as the documentation's.
import { useSyncExternalStore } from "react";

/** The languages a sample may be in (`json`: what a request sends or answers, never a choice to keep). */
export type LanguageKey = "curl" | "python" | "r" | "javascript" | "json";

const KEY = "idtrack-api-language";

/** The languages to choose from, as the site names them. */
export const LANGUAGES = [
  { key: "curl", label: "curl" },
  { key: "python", label: "Python" },
  { key: "r", label: "R" },
  { key: "javascript", label: "JavaScript" },
] as const satisfies readonly { key: LanguageKey; label: string }[];

const KEYS: ReadonlySet<string> = new Set(LANGUAGES.map((l) => l.key));

let chosen: LanguageKey | null | undefined;
const followers = new Set<() => void>();

function readLanguage(): LanguageKey | null {
  try {
    const kept = window.localStorage.getItem(KEY);
    return kept !== null && KEYS.has(kept) ? (kept as LanguageKey) : null;
  } catch {
    return null; // The browser keeps nothing: the choice lasts for this page.
  }
}

export function chooseLanguage(language: LanguageKey): void {
  if (!KEYS.has(language)) return;
  chosen = language;
  try {
    window.localStorage.setItem(KEY, language);
  } catch {
    // As above.
  }
  for (const tell of followers) tell();
}

function follow(tell: () => void): () => void {
  followers.add(tell);
  return () => followers.delete(tell);
}

/** The language chosen, or null while none is (a sample then shows its first). */
export function useLanguage(): LanguageKey | null {
  return useSyncExternalStore(
    follow,
    () => (chosen === undefined ? (chosen = readLanguage()) : chosen),
    () => null,
  );
}
