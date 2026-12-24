// What a reader takes along from an answer, in one menu beside it: the answer as a line for a notebook, as its address,
// with what is opened in its drawing, and as a file. The drawing's picture is on the drawing (../life/PictureMenu.tsx).
import { addressOf, fileStem, notebookLine, provenanceOf, savedAnswer, type Taken } from "../../lib/answer/take";
import { copyText } from "../../lib/clipboard";
import { OPEN, withSteps } from "../../lib/life/steps";
import { saveText } from "../../lib/save";
import { ActionMenu } from "../v2/ActionMenu";

export interface Sent {
  /** The answer exactly as the server sent it. */
  raw: string;
  /** The API's address of the request, from the site's root. */
  apiUrl: string;
  requestId: string | null;
}

export function TakeMenu({ taken, sent }: { taken: Taken; sent: Sent }) {
  const link = () => withSteps(addressOf(taken), new URLSearchParams(window.location.search).get(OPEN));
  return (
    <ActionMenu
      trigger="Copy"
      label="Copy or save this answer"
      groups={[
        [
          {
            key: "line",
            label: "Copy as one line",
            note: "for a notebook",
            done: "Copied",
            run: () => copyText(notebookLine(taken)),
          },
          { key: "link", label: "Copy the link", done: "Copied", run: () => copyText(link()) },
          {
            key: "json",
            label: "Save the answer",
            note: "JSON",
            done: "Saved",
            run: () => {
              saveText(savedAnswer(provenanceOf(taken, sent), sent.raw), `${fileStem(taken)}.json`, "application/json");
            },
          },
        ],
      ]}
    />
  );
}
