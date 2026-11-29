// A request's code in the page's language (curl, Python, R or JavaScript: one menu chooses it for every request of the
// page, the choice kept in the browser), and blocks of code, each with its copy button.
import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { LANGUAGES, type RequestSpec } from "../../lib/apiExamples";
import { codeTokens, type CodeLanguage } from "../../lib/codeTokens";
import { CopyButton } from "../ui";
import { Menu } from "../v2/Menu";

export type LanguageKey = (typeof LANGUAGES)[number]["key"];

const KEY = "idtrack-api-language";

function readLanguage(): LanguageKey {
  try {
    const value = window.localStorage.getItem(KEY);
    return LANGUAGES.some((l) => l.key === value) ? (value as LanguageKey) : "curl";
  } catch {
    return "curl";
  }
}

const LanguageContext = createContext<{ language: LanguageKey; choose: (l: LanguageKey) => void }>({
  language: "curl",
  choose: () => undefined,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LanguageKey>(readLanguage);
  const value = useMemo(
    () => ({
      language,
      choose: (l: LanguageKey) => {
        setLanguage(l);
        try {
          window.localStorage.setItem(KEY, l);
        } catch {
          // Storage off: the choice lasts for this page.
        }
      },
    }),
    [language],
  );
  return <LanguageContext value={value}>{children}</LanguageContext>;
}

/** The language each choice's code is read in. */
const TAB_LANGUAGE: Record<LanguageKey, CodeLanguage> = {
  curl: "bash",
  python: "python",
  r: "r",
  javascript: "javascript",
};

/** Code with its comments, strings, numbers and the language's words set apart (in the ink scale: lib/codeTokens.ts);
 *  its text is the code exactly. */
function Code({ code, language }: { code: string; language?: CodeLanguage | undefined }) {
  if (!language) return <code>{code}</code>;
  return (
    <code>
      {codeTokens(code, language).map((t, i) =>
        t.kind === "plain" ? (
          t.text
        ) : (
          <span key={i} className={`code-${t.kind}`}>
            {t.text}
          </span>
        ),
      )}
    </code>
  );
}

/** A block of code with its copy button. */
export function CodeBlock({
  code,
  what,
  label,
  language,
}: {
  code: string;
  what: string;
  label?: string;
  language?: CodeLanguage;
}) {
  return (
    <div className="code-block">
      {label ? <p className="code-block__label">{label}</p> : null}
      <pre className="code-block__pre" role="region" tabIndex={0} aria-label={what}>
        <Code code={code} language={language} />
      </pre>
      <div className="code-block__copy">
        <CopyButton text={code} what={what} />
      </div>
    </div>
  );
}

/** The page's choice of language for its requests' code: a menu (a box ending in ▾), the choice kept in the browser and
 *  followed by every request's code on the page. */
export function LanguageMenu() {
  const { language, choose } = use(LanguageContext);
  const current = LANGUAGES.find((l) => l.key === language) ?? LANGUAGES[0];
  return (
    <Menu
      className="code-language"
      label={`The requests' code in ${current.label}; choose another language`}
      trigger={current.label}
    >
      {(close) => (
        <div className="code-language__list" role="group" aria-label="The language of the requests' code">
          {LANGUAGES.map((l) => (
            <button
              key={l.key}
              type="button"
              className="code-language__choice"
              aria-pressed={l.key === language}
              onClick={() => {
                choose(l.key);
                close();
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
    </Menu>
  );
}

/** One request's code, in the language the page shows (its menu, `LanguageMenu`), with its copy button. */
export function RequestCode({ origin, spec, what }: { origin: string; spec: RequestSpec; what: string }) {
  const { language } = use(LanguageContext);
  const current = LANGUAGES.find((l) => l.key === language) ?? LANGUAGES[0];
  const code = current.write(origin, spec);
  return (
    <div className="code-block">
      <p className="code-block__label">{current.label}</p>
      {/* A curl line is one command: its long address wraps in place rather than run out of view. */}
      <pre
        className={`code-block__pre${current.key === "curl" ? " code-block__pre--wrap" : ""}`}
        role="region"
        tabIndex={0}
        aria-label={`${what} in ${current.label}`}
      >
        <Code code={code} language={TAB_LANGUAGE[current.key]} />
      </pre>
      <div className="code-block__copy">
        <CopyButton text={code} what={`${what} in ${current.label}`} />
      </div>
    </div>
  );
}
