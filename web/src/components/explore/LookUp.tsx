// The field that opens a gene or a name: an Ensembl gene ID opens the gene's page, any other text is looked up as a name.
// What is typed and not sent is kept for the tab's session, as in every form of the site (lib/drafts.ts).
import { useState } from "react";
import { draftOver, keepDraftOver } from "../../lib/drafts";
import { BY_ITS_DATE } from "../../lib/list/setting";
import { lookUpHref } from "../../lib/genePage";
import { navigate } from "../../lib/router";
import { AskForm } from "../form/AskForm";

const TYPED = "names.name";

export function LookUp({
  organism,
  label = "A name or a gene ID",
  placeholder,
  value = "",
}: {
  organism: string;
  label?: string;
  placeholder: string;
  /** What the page answers now. */
  value?: string;
}) {
  const [synced, setSynced] = useState(value);
  const [text, setText] = useState(() => draftOver(TYPED, value));
  // The field follows the address (a link, Back) without being made anew.
  if (synced !== value) {
    setSynced(value);
    setText(draftOver(TYPED, value));
  }
  return (
    <AskForm
      name="A gene or a name"
      label={label}
      value={text}
      onValue={(typed) => {
        setText(typed);
        keepDraftOver(TYPED, value, typed);
      }}
      placeholder={placeholder}
      empty="Enter a name or a gene ID."
      verb="Look up"
      organism={organism}
      list={BY_ITS_DATE}
      onAsk={(asked) => {
        const to = lookUpHref(organism, asked);
        if (to) navigate(to);
      }}
    />
  );
}
