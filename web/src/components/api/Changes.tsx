// What v1 of the API promises, and every change since, by day: the recorded text in the page as sent, the server's own
// (`GET /api/v1/changes`) once it has answered, so that the page never says another thing than the API it describes.
import { api } from "../../api/client";
import type { ChangesResponse } from "../../api/types";
import { writtenDate } from "../../lib/site/dates";
import { useRequest } from "../../lib/useRequest";
import { Prose } from "../ui";

export function Changes({ recorded }: { recorded: ChangesResponse }) {
  const read = useRequest("changes", (signal, fresh) => api.changes({ signal, fresh }));
  const { promise, changes } = read.state === "done" ? read.answer.data : recorded;
  return (
    <div className="api-changes">
      <ul>
        {promise.map((sentence) => (
          <li key={sentence}>
            <Prose literal text={sentence} />
          </li>
        ))}
      </ul>
      {changes.map((dated) => (
        <section key={dated.date}>
          <h3>
            Changes of <time dateTime={dated.date}>{writtenDate(dated.date, "en")}</time>
          </h3>
          <ul>
            {dated.changes.map((change) => (
              <li key={change.text}>
                {change.kind === "added" ? "Added: " : "Changed: "}
                <Prose literal text={change.text} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
