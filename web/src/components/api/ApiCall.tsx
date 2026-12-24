// "As an API call": the answer or the list in view as the request that gives it to a program, in the reader's language,
// with its Copy, and the way to the endpoint in the API's reference. A button of the row of actions of an answer; its
// surface is the site's one (v2/Surface.tsx).
//
// <ApiCall request={conversionCall(organism, parameters)} />            an answer (lib/api/calls.ts)
// <ApiCall request={listCall(organism, request)} most={batchMax} />     a list; `most`: the most one request takes
import { codeOf, longListCode, shortListCode } from "../../lib/api/code";
import type { ApiRequest } from "../../lib/api/request";
import { groupedInteger } from "../../lib/numbers";
import { Menu } from "../v2/Menu";
import { ChangeRequest } from "./ChangeRequest";
import { CodeSample } from "./CodeSample";
import { SaveList } from "./Sample";

export function ApiCall({ request, most }: { request: ApiRequest; most?: number | undefined }) {
  return (
    <Menu trigger="As an API call" className="api-call">
      <Call request={request} most={most} />
    </Menu>
  );
}

function Call({ request, most }: { request: ApiRequest; most: number | undefined }) {
  const names = request.body?.kind === "list" ? request.body.names : null;
  const long = names !== null && most !== undefined && new Set(names).size > most;
  const { origin } = window.location;
  const samples = long
    ? longListCode(origin, request)
    : most === undefined
      ? codeOf(origin, request)
      : shortListCode(origin, request);
  return (
    <CodeSample samples={samples} what="the request">
      {() => (
        <>
          {long ? (
            <p className="api-call__note">
              One request takes {groupedInteger(most)} identifiers. This program sends a longer list in parts, waits
              where the server asks it to, and writes one table.
            </p>
          ) : null}
          <div className="api-call__foot">
            <SaveList request={request} />
            <ChangeRequest request={request} />
          </div>
        </>
      )}
    </CodeSample>
  );
}
