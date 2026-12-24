// The lives of a line's two identifiers (DESIGN.md, "Several lists"), asked when it is opened: each from its own list to the
// target release, on one rule, with IDTrack's own class of each.
import { Fragment, useMemo } from "react";
import { api } from "../../api/client";
import { textOf } from "../../lib/answer/said";
import { coveredBy } from "../../lib/answer/record";
import { becameOf, weighedOf } from "../../lib/answer/words";
import { conversionQuery, convertHref } from "../../lib/convertParameters";
import { LIST, type JoinFeature } from "../../lib/join/pairs";
import { classTitle } from "../../lib/join/report";
import { alsoOf } from "../../lib/list/outcome";
import { lifeOfAnswer } from "../../lib/life/model";
import { commonName } from "../../lib/organismNames";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { useRequest } from "../../lib/useRequest";
import { useVocabulary } from "../../lib/vocabularyContext";
import { ErrorPanel } from "../ErrorPanel";
import { LifeRows, type LifeRow } from "../life/LifeRows";
import { Link, Mono } from "../ui";
import { parametersOf, type Setting } from "./setting";

export function Lives({ features, setting }: { features: readonly JoinFeature[]; setting: Setting }) {
  const { description } = setting;
  const { organism } = description;
  const vocabulary = useVocabulary();
  const { dates } = useReleaseDates();
  const said = {
    organism: commonName(organism)?.toLowerCase() ?? null,
    database: setting.summary.to_database,
    latest: description.snapshot_release,
  };
  const queries = features.map((f) => conversionQuery(parametersOf(f, setting)));
  const lives = useRequest(`${organism}:${JSON.stringify(queries)}`, async (signal, fresh) => {
    const answers = await Promise.all(queries.flatMap((q) => (q ? [api.convert(organism, q, { signal, fresh })] : [])));
    const [head] = answers;
    if (!head) throw new Error("no identifier to read");
    return { ...head, data: answers.map((answer) => answer.data) };
  });
  const rows = useMemo(
    (): LifeRow[] =>
      lives.state === "done"
        ? lives.answer.data.flatMap((result, i) => {
            const feature = features[i];
            const life = lifeOfAnswer(result);
            if (!feature || !life) return [];
            return [
              {
                key: feature.key,
                life,
                href: convertHref(organism, parametersOf(feature, setting)),
                name: `List ${feature.side.toUpperCase()}`,
                text: textOf(becameOf(result, said)),
              },
            ];
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the row's features and setting are one with its answers
    [lives, organism],
  );
  /** Which other genes had the names or have them too, and when: of equal names it is said once. */
  const others = useMemo(
    () =>
      lives.state === "done"
        ? [
            ...new Set(
              lives.answer.data.flatMap((result) => {
                const also = alsoOf(weighedOf(result, dates, coveredBy(description)));
                return also ? [`${also.lead}. ${also.text}`] : [];
              }),
            ),
          ]
        : [],
    [lives, dates, description],
  );
  // Both rows of a pair are most often of one class.
  const classes = [...new Map(features.map((f) => [f.reportClass, f]))];
  return (
    <div className="join-lives">
      {lives.state === "failed" ? (
        <ErrorPanel error={lives.error} context="The path" level={3} onRetry={lives.retry} />
      ) : lives.state !== "done" ? (
        <p role="status">Reading {features.length === 1 ? "its path" : "their paths"}…</p>
      ) : (
        <>
          {others.map((text) => (
            <p key={text} className="join-lives__others">
              {text}
            </p>
          ))}
          {rows.length === lives.answer.data.length ? (
            <LifeRows
              rows={rows}
              description={description}
              claim={
                features.length === 1
                  ? "The identifier from its list to the target"
                  : "Both identifiers, from their lists to one release"
              }
              drawAlong={`join:${features.map((f) => f.key).join(":")}`}
            />
          ) : (
            <ul className="join-lives__said">
              {lives.answer.data.map((result, i) => {
                const feature = features[i];
                return feature ? (
                  <li key={feature.key}>
                    <Link to={convertHref(organism, parametersOf(feature, setting))}>
                      {textOf(becameOf(result, said))}
                    </Link>
                  </li>
                ) : null;
              })}
            </ul>
          )}
          <p className="join-lives__class">
            In IDTrack’s report:{" "}
            {classes.map(([code, of], i) => (
              <Fragment key={code}>
                {i ? "; " : null}
                {classes.length > 1 ? `${LIST[of.side]}, ` : null}
                {classTitle(vocabulary, code) === code ? null : `${classTitle(vocabulary, code)} `}
                <Mono>{code}</Mono>
              </Fragment>
            ))}
            .
          </p>
        </>
      )}
    </div>
  );
}
