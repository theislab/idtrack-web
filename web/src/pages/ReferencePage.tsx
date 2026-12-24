// The API's endpoints (DESIGN.md, "The API"): each on a page of its own (/docs/api/reference/convert), which opens with its
// form, the request written in the reader's language as the fields change, and the answer; and all of them on one page
// (/docs/api/fields), open to the browser's search. Both are drawn from the OpenAPI document as the build read it
// (scripts/docs/reference.ts).
import { useId, useMemo, useState } from "react";
import { Described } from "../components/api/Described";
import { AnswerBody, AnswerOf } from "../components/api/Answer";
import { CodeSample } from "../components/api/CodeSample";
import { Answers, Errors, ParameterRow } from "../components/api/Fields";
import { SaveList } from "../components/api/Sample";
import { Blocks } from "../components/docs/Blocks";
import { DocsFrame } from "../components/docs/Frame";
import { Heading } from "../components/docs/PlaceMark";
import type { TextSection } from "../components/TextFrame";
import { Path, Run } from "../components/docs/Text";
import { UnknownWords } from "../components/shell/UnknownWords";
import { Button, Link, Mono, Select, TextInput } from "../components/ui";
import { DOCS_ORDER } from "../docs/order";
import { Segmented } from "../components/v2/Segmented";
import { carriedBody } from "../lib/api/carried";
import { codeOf } from "../lib/api/code";
import { answerTrees, bodyFields, inOrder, saidBefore } from "../lib/api/fields";
import { openedWith, organismOf, requestOf, withJsonBody } from "../lib/api/form";
import { REFERENCE, referenceHref } from "../lib/api/places";
import { shortPath, type RecordedAnswers, type Reference, type ReferenceEndpoint } from "../lib/api/reference";
import { answerForm, listText, sentBody, urlOf, type ApiRequest } from "../lib/api/request";
import { useSend } from "../lib/api/useSend";
import { plainOf } from "../lib/examples";
import type { DocPage } from "../lib/docs/types";
import { headOf, type Parameter } from "../lib/openapi";
import { comingOrganisms } from "../lib/organismNames";
import { useOrganisms } from "../lib/organisms";
import { navigate, useLocation } from "../lib/router";
import "../styles/api.css";

const [read] = Object.values(
  import.meta.glob<Reference>("../generated/reference.json", { eager: true, import: "default" }),
);
if (!read) throw new Error("src/generated/reference.json is not there: npm run docs");
const reference: Reference = read;

const [written] = Object.values(
  import.meta.glob<DocPage>("../generated/docs/fields.json", { eager: true, import: "default" }),
);
if (!written) throw new Error("src/generated/docs/fields.json is not there: npm run docs");
const text: DocPage = written;

/** The reference's place among the documentation's pages, which its endpoints' pages stand under. */
const parent = DOCS_ORDER.find((p) => p.path === REFERENCE);

/** The fields of every answer, as the page of all endpoints writes them. */
const WHOLE = answerTrees(reference, reference.endpoints);

const endpointOf = (slug: string) => reference.endpoints.find((e) => e.slug === slug);

/** An endpoint in the list beside the text: the end of its path, which tells it from the others; the API's own address
 *  has none, and is its index. */
const railName = (path: string) => shortPath(path).replace(/^\/(?:organisms\/\{organism\}\/)?/, "") || "index";

/** Its method and path, with room to break at each part. */
function Address({ endpoint }: { endpoint: ReferenceEndpoint }) {
  return (
    <p className="endpoint-address mono">
      {endpoint.method} <Path text={endpoint.path} />
    </p>
  );
}

const sections = (to: (slug: string) => string | undefined): TextSection[] =>
  reference.endpoints.map((e) => ({ id: e.slug, title: railName(e.path), to: to(e.slug) }));

/** The JSON body of an endpoint that takes a list as text too: which of its parameters move into it. */
function ListBody({ endpoint }: { endpoint: ReferenceEndpoint }) {
  const names = (reference.schemas[endpoint.body?.schema ?? ""] ?? []).map((f) => f.name);
  const shared = endpoint.parameters.filter((p) => names.includes(p.name)).map((p) => p.name);
  return (
    <p>
      Send one identifier a line as <Mono>text/plain</Mono>, with the parameters in the address; blank lines are left
      out. Or send <Mono>application/json</Mono>: an object of <Mono>identifiers</Mono>
      {shared.map((name) => (
        <span key={name}>
          , <Mono>{name}</Mono>
        </span>
      ))}
      .
    </p>
  );
}

/** What the parameters say that an endpoint before said of one of the same name. */
const BEFORE = saidBefore(reference);

function Entry({ endpoint }: { endpoint: ReferenceEndpoint }) {
  const body = bodyFields(reference, endpoint);
  return (
    <section className="docs-section endpoint-entry" aria-labelledby={endpoint.slug}>
      <Heading level={2} id={endpoint.slug} title={endpoint.title} />
      <Address endpoint={endpoint} />
      <Described text={endpoint.description} />
      <p>
        <Link to={`${REFERENCE}/${endpoint.slug}`}>Open its form</Link>
      </p>
      {endpoint.parameters.length ? (
        <>
          <h3>Parameters</h3>
          <ul className="fields">
            {inOrder(endpoint.parameters).map((p) => (
              <ParameterRow key={p.name} parameter={p} before={BEFORE.get(`${endpoint.slug} ${p.name}`)} />
            ))}
          </ul>
        </>
      ) : null}
      {endpoint.body ? (
        <>
          <h3>Body</h3>
          {endpoint.body.types.length > 1 ? <ListBody endpoint={endpoint} /> : null}
          <ul className="fields">
            {body.map((f) => (
              <ParameterRow
                key={f.name}
                parameter={{ ...f, default: undefined, bounds: null }}
                before={BEFORE.get(`${endpoint.slug} ${f.name}`)}
              />
            ))}
          </ul>
        </>
      ) : null}
      <h3>Answer</h3>
      <Answers reference={reference} endpoint={endpoint} trees={WHOLE} />
      {endpoint.errors.length ? (
        <>
          <h3>Errors</h3>
          <Errors errors={endpoint.errors} />
        </>
      ) : null}
    </section>
  );
}

/** Every endpoint on one page. */
export function FieldsPage() {
  return (
    <DocsFrame path={text.path} title={text.title} sections={[...text.sections, ...sections(() => undefined)]}>
      <header className="docs-head">
        <h1>{text.title}</h1>
        <p className="lede">
          <Run content={text.lede} />
        </p>
      </header>
      {text.sections.map((section) => (
        <section key={section.id} className="docs-section" aria-labelledby={section.id}>
          <Heading level={2} id={section.id} title={section.title} />
          <Blocks blocks={section.blocks} />
        </section>
      ))}
      {reference.endpoints.map((e) => (
        <Entry key={e.slug} endpoint={e} />
      ))}
    </DocsFrame>
  );
}

/** The control of one parameter: a choice where it takes a few words, else a field for what is typed. */
function Control({
  id,
  parameter: p,
  value,
  organisms,
  onChange,
}: {
  id: string;
  parameter: Parameter;
  value: string;
  organisms: readonly string[];
  onChange: (value: string) => void;
}) {
  const words = p.kind === "boolean" ? ["true", "false"] : p.name === "organism" ? organisms : p.enumValues;
  if (words.length) {
    // Those IDTrack supports and this server does not hold stand in the list, and cannot be chosen.
    const coming = p.name === "organism" ? comingOrganisms(organisms.map((organism) => ({ organism }))) : [];
    const all = words.includes(value) || !value ? words : [value, ...words];
    return (
      <Select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {p.required ? null : <option value="">left out</option>}
        {all.map((word) => (
          <option key={word}>{word}</option>
        ))}
        {coming.length ? (
          <optgroup label="Coming soon">
            {coming.map((o) => (
              <option key={o.organism} disabled>
                {o.organism}
              </option>
            ))}
          </optgroup>
        ) : null}
      </Select>
    );
  }
  return (
    <TextInput
      id={id}
      className="input--mono"
      value={value}
      placeholder={p.required ? undefined : "left out"}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

/** The body's control: the list as text, one identifier a line, or the JSON of a body with more in it. */
function BodyControl({
  id,
  endpoint,
  request,
  asJson,
  onChange,
  onJson,
}: {
  id: string;
  endpoint: ReferenceEndpoint;
  request: ApiRequest;
  asJson: boolean;
  onChange: (request: ApiRequest) => void;
  onJson: (json: boolean) => void;
}) {
  const { body } = request;
  if (!body) return null;
  const list = body.kind === "list";
  return (
    <li>
      <p className="fields__name">
        <label htmlFor={id}>
          <Mono strong>{list ? "identifiers" : "body"}</Mono>
        </label>{" "}
        <span className="fields__type">{list ? "one a line, required" : "JSON, required"}</span>
      </p>
      <div className="fields__text">
        <textarea
          id={id}
          className="input input--mono textarea"
          rows={list ? 6 : 8}
          spellCheck={false}
          value={list ? listText(body.names) : body.text}
          onChange={(event) => {
            const text = event.target.value;
            onChange({ ...request, body: list ? { ...body, names: text.split("\n") } : { kind: "json", text } });
          }}
        />
        {list ? (
          <>
            <Segmented
              label="How the list is sent"
              options={[
                { value: "text", label: "As text" },
                { value: "json", label: "As JSON" },
              ]}
              value={asJson ? "json" : "text"}
              onChange={(value) => {
                onJson(value === "json");
              }}
            />
            <ListBody endpoint={endpoint} />
          </>
        ) : (
          <ul className="fields">
            {bodyFields(reference, endpoint).map((f) => (
              <ParameterRow key={f.name} parameter={{ ...f, default: undefined, bounds: null }} />
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/** An endpoint's form beside its request and its answer. */
function Form({
  endpoint,
  opened,
  recorded,
  onSend,
}: {
  endpoint: ReferenceEndpoint;
  opened: ApiRequest;
  recorded: RecordedAnswers;
  onSend: (request: ApiRequest) => void;
}) {
  const id = useId();
  const { organisms } = useOrganisms();
  const { sent, press } = useSend();
  const [request, setRequest] = useState(opened);
  const [asJson, setAsJson] = useState(false);
  const fields = reference.schemas[endpoint.body?.schema ?? ""] ?? [];
  const plain = requestOf(request);
  const asked = asJson ? withJsonBody(plain, fields) : plain;
  // A parameter given alone (`x-excludes` of the document) empties those it cannot stand beside.
  const set = (p: Parameter, value: string) => {
    const others = value ? Object.fromEntries(p.excludes.map((name) => [name, ""])) : {};
    setRequest({ ...request, values: { ...request.values, ...others, [p.name]: value } });
  };
  const sending = sent.state === "sending";
  return (
    <form
      className="endpoint-form"
      aria-label="The request"
      onSubmit={(event) => {
        event.preventDefault();
        if (sending) return;
        press(asked);
        onSend(plain);
      }}
    >
      <div className="endpoint-form__fields">
        <Address endpoint={endpoint} />
        <Described text={headOf(endpoint.description).words} />
        {endpoint.parameters.length || endpoint.body ? (
          <ul className="fields fields--form">
            <BodyControl
              id={`${id}-body`}
              endpoint={endpoint}
              request={request}
              asJson={asJson}
              onChange={setRequest}
              onJson={setAsJson}
            />
            {inOrder(endpoint.parameters).map((p) => (
              <ParameterRow key={p.name} parameter={p} labelFor={`${id}-${p.name}`} folded>
                <Control
                  id={`${id}-${p.name}`}
                  parameter={p}
                  value={request.values[p.name] ?? ""}
                  organisms={organisms.map((o) => o.organism)}
                  onChange={(value) => {
                    set(p, value);
                  }}
                />
              </ParameterRow>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="endpoint-form__request">
        <CodeSample samples={codeOf(window.location.origin, asked)} what="the request">
          {() => (
            <div className="sample__acts">
              <Button type="submit" variant="primary" aria-disabled={sending || undefined}>
                Send
              </Button>
              <SaveList request={asked} />
            </div>
          )}
        </CodeSample>
        <div className="sample__answer" aria-busy={sending}>
          <AnswerOf sent={sent}>
            <Recorded endpoint={endpoint} recorded={recorded} asked={plain} form={answerForm(asked)} />
          </AnswerOf>
        </div>
      </div>
    </form>
  );
}

/** The recorded answer in the form the request asks for, with the request it answers. */
function Recorded({
  endpoint,
  recorded,
  asked,
  form,
}: {
  endpoint: ReferenceEndpoint;
  recorded: RecordedAnswers;
  asked: ApiRequest;
  form: ReturnType<typeof answerForm>;
}) {
  const type = { json: "application/json", table: "text/tab-separated-values", page: "text/html" }[form];
  const answer = recorded.answers.find((a) => a.type === type);
  if (!answer) return null;
  const trimmed = answer.from.split("; ")[1];
  const of = endpoint.request;
  const same = urlOf("", asked) === urlOf("", of) && sentBody(asked)?.text === sentBody(of)?.text;
  return (
    <>
      <p className="answer-note">
        {same ? (
          "The recorded answer"
        ) : (
          <>
            A recorded answer, of{" "}
            <Mono>
              {of.method} {urlOf("", of)}
            </Mono>
            {of.body?.kind === "list" ? ` with ${of.body.names.join(", ")}` : of.body ? " with another body" : ""}
          </>
        )}
        {trimmed ? (
          <>
            , <TrimmedWords text={trimmed} />
          </>
        ) : null}
        .
      </p>
      <AnswerBody type={answer.type} raw={answer.text} what="A recorded answer" />
    </>
  );
}

/** How a recorded answer was cut, in a few words where many of its lists were. */
function TrimmedWords({ text }: { text: string }) {
  const parts = text.split(", ");
  return parts.length > 2 ? `its lists cut to their first items` : text.replaceAll("`", "");
}

/** One endpoint. */
export function EndpointPage({ slug, recorded }: { slug: string; recorded: RecordedAnswers }) {
  const endpoint = endpointOf(slug);
  const { search } = useLocation();
  const { organisms } = useOrganisms();
  const address = search.toString();
  const organism = organismOf(
    search.get("organism"),
    organisms.map((o) => o.organism),
  );
  // The form is filled from its address anew when that changes, but not when a press wrote its own fields there.
  const [filled, setFilled] = useState({ organism, address, own: null as string | null });
  if ((filled.organism !== organism || filled.address !== address) && filled.own !== address)
    setFilled({ organism, address, own: null });
  const { organism: asked, address: given } = filled;
  const opened = useMemo(
    () =>
      endpoint
        ? openedWith(
            endpoint,
            asked,
            plainOf(asked),
            new URLSearchParams(given),
            carriedBody(`${REFERENCE}/${endpoint.slug}${given && `?${given}`}`),
          )
        : null,
    [endpoint, asked, given],
  );
  if (!endpoint || !opened) return null;
  const { rules } = headOf(endpoint.description);
  return (
    <>
      <UnknownWords reads={[...new Set(["organism", ...endpoint.parameters.map((p) => p.name)])]} />
      <DocsFrame
        path={REFERENCE}
        title={parent?.title ?? ""}
        sections={sections((to) => `${REFERENCE}/${to}`)}
        section={endpoint.slug}
      >
        <header className="docs-head docs-head--endpoint">
          <h1>{endpoint.title}</h1>
        </header>
        <Form
          key={`${asked} ${given}`}
          endpoint={endpoint}
          opened={opened}
          recorded={recorded}
          onSend={(request) => {
            const to = referenceHref(request);
            const own = new URL(to, window.location.href).searchParams.toString();
            setFilled({ ...filled, own });
            navigate(to, { replace: true });
          }}
        />
        {rules ? (
          <section className="docs-section" aria-labelledby="about">
            <Heading level={2} id="about" title="How it works" />
            <Described text={rules} />
          </section>
        ) : null}
        <section className="docs-section" aria-labelledby="errors">
          <Heading level={2} id="errors" title="Errors" />
          {endpoint.errors.length ? <Errors errors={endpoint.errors} /> : null}
          <p>
            <Link to="/docs/api#errors">What to do</Link> about each status is in the guide. Any endpoint can also
            answer{" "}
            {reference.common.map((e, i) => (
              <span key={e.status}>
                {i ? (i === reference.common.length - 1 ? " or " : ", ") : ""}
                <Mono>
                  {e.status} {e.codes.join(", ")}
                </Mono>
              </span>
            ))}
            .
          </p>
        </section>
        <section className="docs-section" aria-labelledby="answer">
          <Heading level={2} id="answer" title="The answer, field by field" />
          <Answers reference={reference} endpoint={endpoint} trees={answerTrees(reference, [endpoint])} />
        </section>
      </DocsFrame>
    </>
  );
}
