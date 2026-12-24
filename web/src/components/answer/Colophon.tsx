// The end of an answer, one line: what signs it, how to cite it, and the request that gives the same answer to a program.
// What the server sent for it is saved from the menu beside it (TakeMenu.tsx).
import { conversionCall } from "../../lib/api/calls";
import { methodsText, type Taken } from "../../lib/answer/take";
import { ApiCall } from "../api/ApiCall";
import { Signature } from "../Signature";

export function Colophon({ taken }: { taken: Taken }) {
  const { description, parameters, received } = taken;
  const call = conversionCall(description.organism, parameters);
  return (
    <footer className="answer__end" id="cite">
      <Signature description={description} day={received} cite={{ sentence: methodsText(taken), printed: true }} />
      {call ? <ApiCall request={call} /> : null}
    </footer>
  );
}
