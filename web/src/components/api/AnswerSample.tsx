// An answer of this server in the convert endpoint's Response tab (DESIGN.md, "The API page"): the page's first
// request (a conversion of the graph in view, with its path), as JSON or drawn, behind one switch. The answer the
// first request already holds is shown; else the request is asked once, when the tab is opened.
import { useEffect, useId, useState } from "react";
import { send, type Exchange } from "../../api/client";
import { requestUrl, sameRequest, type RequestSpec } from "../../lib/apiExamples";
import { beginWait } from "../../lib/pending";
import { Button } from "../ui";
import { conversionOf } from "./answerLines";
import { DrawnAnswer } from "./DrawnAnswer";
import { JsonText } from "./Exchange";

export interface Sample {
  /** The request (the page's first request). */
  spec: RequestSpec;
  /** Its answer, where the first request has been sent. */
  answer: { spec: RequestSpec; exchange: Exchange } | null;
}

export function AnswerSample({ origin, sample }: { origin: string; sample: Sample }) {
  const { spec } = sample;
  const held = sample.answer && sameRequest(sample.answer.spec, spec) ? sample.answer.exchange : null;
  // This tab's own answer of the request, by its address (none: being asked).
  const [own, setOwn] = useState<{ url: string; answer: Exchange | "failed" } | null>(null);
  const [view, setView] = useState<"json" | "drawn">("json");
  const [asked, setAsked] = useState(0);
  const id = useId();
  const address = requestUrl("", spec);
  const url = requestUrl(origin, spec);
  // The request is asked again only when it changes, or when "Try again" is pressed.
  useEffect(() => {
    if (held) return;
    const controller = new AbortController();
    const done = beginWait();
    send("GET", url, null, controller.signal).then(
      (exchange) => {
        done();
        setOwn({ url, answer: exchange });
      },
      () => {
        done();
        if (!controller.signal.aborted) setOwn({ url, answer: "failed" });
      },
    );
    return () => {
      done();
      controller.abort();
    };
  }, [held, url, asked]);
  const mine = own?.url === url ? own.answer : null;
  const exchange = held ?? (typeof mine === "object" ? mine : null);
  const result = exchange ? conversionOf(exchange.raw) : null;
  return (
    <section className="answer-sample" aria-labelledby={`${id}-title`}>
      {/* The request is the drawing's signature line's (and the JSON's own `query_id`): named once, by its case. */}
      <h4 id={`${id}-title`} className="answer-sample__title">
        An answer of this server: the first request
      </h4>
      {mine === "failed" && !held ? (
        <p className="answer-sample__failed" role="status">
          No answer came from the server.{" "}
          <Button
            onClick={() => {
              setOwn(null);
              setAsked((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </p>
      ) : !exchange ? (
        <p className="answer-sample__wait muted" role="status">
          Asking…
        </p>
      ) : (
        <>
          <div className="segmented" role="radiogroup" aria-label="The answer: JSON or drawn">
            {(["json", "drawn"] as const).map((v) => (
              <label key={v} className="segmented__option">
                <input
                  type="radio"
                  name={`${id}-view`}
                  value={v}
                  checked={view === v}
                  disabled={v === "drawn" && !result}
                  onChange={() => {
                    setView(v);
                  }}
                />
                <span>{v === "json" ? "JSON" : "Drawn"}</span>
              </label>
            ))}
          </div>
          {view === "drawn" && result ? (
            <DrawnAnswer
              raw={exchange.raw}
              result={result}
              request={`GET ${address}`}
              penKey={`answer-sample|${address}`}
              what="An answer of this server: its JSON"
            />
          ) : (
            <pre
              className="exchange__body exchange__body--indented answer-sample__json"
              role="region"
              tabIndex={0}
              aria-label="An answer of this server: its JSON"
            >
              <JsonText raw={exchange.raw} />
            </pre>
          )}
        </>
      )}
    </section>
  );
}
