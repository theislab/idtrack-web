// One piece of code of the site, in one language or several: the languages in the site's switch (the one chosen is
// kept for the whole site, lib/codeLanguage.ts), Copy always in view, the code on the page's ground with a line at its left. What Copy
// gives is what stands there, whole.
import type { ReactNode } from "react";
import type { CodeText } from "../../lib/api/code";
import { chooseLanguage, useLanguage } from "../../lib/codeLanguage";
import { codeTokens, type CodeLanguage } from "../../lib/codeTokens";
import { CopyButton } from "../ui";
import { Segmented } from "../v2/Segmented";
import "../../styles/code.css";

/** Code with its comments, strings, numbers and the language's words set apart (in the ink scale); its text is the code
 *  exactly. */
export function Code({ code, language }: { code: string; language: CodeLanguage }) {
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

export function CodeSample({
  samples,
  what = "the code",
  children,
}: {
  samples: readonly CodeText[];
  /** What the code does, as its Copy and its frame name it ("the request"). */
  what?: string;
  /** What stands under the code (a file it reads, the way on), given the sample shown. */
  children?: (shown: CodeText) => ReactNode;
}) {
  const language = useLanguage();
  const shown = samples.find((s) => s.key === language) ?? samples[0];
  if (!shown) return null;
  return (
    <div className="code">
      <div className="code__head">
        {samples.length > 1 ? (
          <Segmented
            label="The language of the code"
            options={samples.map((s) => ({ value: s.key, label: s.label }))}
            value={shown.key}
            onChange={chooseLanguage}
          />
        ) : (
          <span className="code__language">{shown.label}</span>
        )}
        <CopyButton text={shown.text} what={`${what} in ${shown.label}`} />
      </div>
      {/* Code wider than its frame scrolls in it, which a keyboard can reach. */}
      <pre role="group" tabIndex={0} aria-label={`${what} in ${shown.label}`}>
        <Code code={shown.text} language={shown.language} />
      </pre>
      {children?.(shown)}
    </div>
  );
}
