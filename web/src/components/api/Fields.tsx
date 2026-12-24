// What an endpoint takes and answers, field by field, everything open: its parameters (with the controls of the form on
// an endpoint's own page), the fields of a schema as a tree, the columns of a table, and its errors.
import type { ReactNode } from "react";
import type { AnswerTrees, FieldNode, SaidBefore } from "../../lib/api/fields";
import type { Reference, ReferenceEndpoint } from "../../lib/api/reference";
import { codeHref } from "../../lib/docs/codes";
import { groupedInteger } from "../../lib/numbers";
import { headOf, type Parameter } from "../../lib/openapi";
import { Link, Mono } from "../ui";
import { useFold } from "../v2/fold";
import { Described, Words } from "./Described";

/** The most values a type names beside its field; more of them stand in the field's text. */
const VALUES_IN_TYPE = 3;

/** A type in words: `list of Candidate` is "list of objects", `integer | null` "integer or null"; and the values it
 *  takes where they are too many to stand in it. */
function typeOf(type: string, schemas: Reference["schemas"]): { words: string; values: string[] } {
  const values = [...type.matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? "");
  const many = values.length > VALUES_IN_TYPE;
  const words = (many ? type.replace(/"[^"]*"(?: \| "[^"]*")*/, "string") : type)
    .replace(/\b(list of|map of string to) ([A-Z]\w*)/g, (whole, group: string, name: string) =>
      Object.hasOwn(schemas, name) ? `${group} objects` : whole,
    )
    .replace(/\b[A-Z]\w*\b/g, (name) => (Object.hasOwn(schemas, name) ? "object" : name))
    .replaceAll(" | ", " or ");
  return { words, values: many ? values : [] };
}

/** The values a field takes; where they are a family of codes, its text leads to what each says. */
function Values({ values }: { values: readonly string[] }) {
  if (!values.length) return null;
  return (
    <p className="fields__same">
      One of{" "}
      {values.map((value, i) => (
        <span key={value}>
          {i ? ", " : ""}
          <Mono>{value}</Mono>
        </span>
      ))}
      .
    </p>
  );
}

function Fields({ reference, nodes }: { reference: Reference; nodes: readonly FieldNode[] }) {
  return (
    <ul className="fields">
      {nodes.map(({ field, held }) => (
        <li key={field.name}>
          <p className="fields__name">
            <Mono strong>{field.name}</Mono>{" "}
            <span className="fields__type">{typeOf(field.type, reference.schemas).words}</span>
          </p>
          <div className="fields__text">
            <Described text={field.description} />
            <Values values={typeOf(field.type, reference.schemas).values} />
            {held.map((h) => ("at" in h ? <Same key={h.at.id} at={h.at} /> : null))}
          </div>
          {held.map((h) =>
            "at" in h ? null : (
              <div key={h.id} id={h.id} className="fields__held">
                <Fields reference={reference} nodes={h.nodes} />
              </div>
            ),
          )}
        </li>
      ))}
    </ul>
  );
}

/** Where the fields of a schema stand that the page wrote out before. */
function Same({ at }: { at: { id: string; name: string } }) {
  return (
    <p className="fields__same">
      Its fields are those of <a href={`#${at.id}`}>{at.name}</a>.
    </p>
  );
}

/** The value of an argument that is left out, for reading. */
const written = (value: unknown) =>
  typeof value === "string" ? value : typeof value === "number" ? groupedInteger(value) : JSON.stringify(value);

/** One parameter: its name, whether it is needed, its control where the page has a form, and its text. */
export function ParameterRow({
  parameter,
  labelFor,
  folded = false,
  before,
  children,
}: {
  parameter: Pick<Parameter, "name" | "type" | "required" | "description" | "default" | "bounds">;
  /** The id of its control. */
  labelFor?: string;
  /** Beside a control its sentence stands alone, and its rules open under it. */
  folded?: boolean;
  /** Where the page said its rules before. */
  before?: SaidBefore | undefined;
  children?: ReactNode;
}) {
  const { name, type, required, description, bounds } = parameter;
  const { words, rules } = headOf(description);
  const usual = parameter.default === undefined || parameter.default === null ? null : written(parameter.default);
  return (
    <li id={labelFor === undefined ? undefined : `parameter-${name}`}>
      <p className="fields__name">
        {labelFor === undefined ? (
          <Mono strong>{name}</Mono>
        ) : (
          <label htmlFor={labelFor}>
            <Mono strong>{name}</Mono>
          </label>
        )}{" "}
        <span className="fields__type">
          {type.replaceAll(" | ", " or ")}
          {required ? ", required" : ""}
          {usual === null ? "" : `, ${usual} if left out`}
        </span>
      </p>
      <div className="fields__text">
        {children}
        {folded && rules ? (
          <Rules words={words}>
            <Described text={rules} />
            {bounds ? <p className="fields__same">Takes {bounds}.</p> : null}
          </Rules>
        ) : (
          <>
            <Described text={before ? [words, before.own].filter(Boolean).join("\n\n") : description} />
            {before ? (
              <p className="fields__same">
                {before.own ? "The rest" : "Its rules"} as of <a href={`#${before.slug}`}>{before.title}</a>.
              </p>
            ) : bounds ? (
              <p className="fields__same">Takes {bounds}.</p>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}

/** A parameter's sentence, and under it on a press the rules of what it takes. */
function Rules({ words, children }: { words: string; children: ReactNode }) {
  const fold = useFold(
    <span>
      <Words text={words} />
    </span>,
  );
  return (
    <div className="fields__rules">
      {fold.toggle}
      {fold.rest(children)}
    </div>
  );
}

/** What an endpoint answers, each of its forms. */
export function Answers({
  reference,
  endpoint,
  trees,
}: {
  reference: Reference;
  endpoint: ReferenceEndpoint;
  trees: AnswerTrees;
}) {
  return endpoint.answers.map((answer, i) => {
    const tree = trees.get(endpoint.slug)?.[i] ?? null;
    return (
      <div key={answer.type} className="answer-form">
        <p className="answer-form__type">
          <Mono>{answer.type}</Mono>
        </p>
        {answer.about ? <Described text={answer.about} /> : null}
        {tree === null ? null : "at" in tree ? (
          <Same at={tree.at} />
        ) : (
          <div id={tree.id}>
            <Fields reference={reference} nodes={tree.nodes} />
          </div>
        )}
        {answer.columns.length ? (
          <ul className="fields">
            {answer.columns.map((c) => (
              <li key={c.name}>
                <p className="fields__name">
                  <Mono strong>{c.name}</Mono>
                </p>
                <div className="fields__text">
                  <Described text={c.description} />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  });
}

/** The errors of a list of statuses, each code leading to what it means. */
export function Errors({ errors }: { errors: ReferenceEndpoint["errors"] }) {
  return (
    <ul className="error-codes">
      {errors.map((e) => (
        <li key={e.status}>
          <Mono strong>{e.status}</Mono>{" "}
          {e.codes.map((code, i) => (
            <span key={code}>
              {i ? ", " : ""}
              <Link to={codeHref("errors", code)}>
                <Mono>{code}</Mono>
              </Link>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}
