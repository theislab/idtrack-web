// A request of the API in the running text (a block `request` of src/docs/api.md): its code in the reader's language,
// written for the server that sent the page, its answer cut to what the text speaks of, and a press that asks for the
// whole answer. Under it the programs for a list of any length.
import type { Shown } from "../../lib/api/cut";
import { codeOf, programCode, readsFile, type CodeText } from "../../lib/api/code";
import { pinnedCode, type PinnedData } from "../../lib/api/pinned";
import { LIST_FILE, listText, RECORDED, type ApiRequest } from "../../lib/api/request";
import { useSend } from "../../lib/api/useSend";
import { useOrganisms } from "../../lib/organisms";
import { saveText } from "../../lib/save";
import { Button } from "../ui";
import { AnswerOf, CutAnswer } from "./Answer";
import { ChangeRequest } from "./ChangeRequest";
import { CodeSample } from "./CodeSample";
import "../../styles/api.css";

/** The list a request's code reads from a file, saved by a press. */
export function SaveList({ request }: { request: ApiRequest }) {
  const { body } = request;
  if (body?.kind !== "list" || !readsFile(request)) return null;
  return (
    <Button
      onClick={() => {
        saveText(`${listText(body.names)}\n`, LIST_FILE, "text/plain");
      }}
    >
      Save this list as {LIST_FILE}
    </Button>
  );
}

export function RequestSample({ request, shown }: { request: ApiRequest; shown: Shown }) {
  const { sent, press } = useSend();
  const sending = sent.state === "sending";
  return (
    <div className="sample">
      <CodeSample samples={codeOf(window.location.origin, request)} what="the request">
        {() => (
          <div className="sample__acts">
            <Button
              aria-disabled={sending || undefined}
              onClick={() => {
                if (!sending) press(request);
              }}
            >
              Send
            </Button>
            <SaveList request={request} />
            <ChangeRequest request={request} />
          </div>
        )}
      </CodeSample>
      <div className="sample__answer" aria-busy={sending}>
        <AnswerOf sent={sent}>
          <CutAnswer shown={shown} />
        </AnswerOf>
      </div>
    </div>
  );
}

/** The programs the API serves for a list of any length, as the lines that fetch and run each. */
export function Programs() {
  const { list, pipeline } = programCode(window.location.origin);
  return (
    <div className="sample">
      <CodeSample samples={list} what="the program" />
      {pipeline.map((sample) => (
        <CodeSample key={sample.label} samples={[sample]} what="the process" />
      ))}
      <p className="sample__files">
        The files: <a href="/clients/idtrack_list.py">idtrack_list.py</a>, for Python 3.8 or later and nothing else;{" "}
        <a href="/clients/idtrack_list.R">idtrack_list.R</a>, for R 4.1 or later with httr2 and jsonlite;{" "}
        <a href="/clients/idtrack_list.nf">idtrack_list.nf</a>, for Nextflow.
      </p>
    </div>
  );
}

const shell = (label: string, text: string): CodeText => ({ key: "curl", label, language: "bash", text });

/** The lines that make a table again, with the version and the graph this server answers with. */
export function Pinned({ recorded }: { recorded: PinnedData }) {
  const { organisms, version } = useOrganisms();
  const held = organisms.find((o) => o.organism === RECORDED);
  const data: PinnedData =
    held?.content_digest && version
      ? { version: version.idtrack_version, digest: held.content_digest, release: held.snapshot_release }
      : recorded;
  const made = pinnedCode(data);
  return (
    <div className="sample">
      <CodeSample samples={[shell("With the program", made.program)]} what="the program’s command" />
      <CodeSample samples={[shell("With the package", made.package)]} what="the package’s commands" />
    </div>
  );
}
