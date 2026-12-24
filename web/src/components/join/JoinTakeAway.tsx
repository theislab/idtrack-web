// What a join is taken away as: both tables joined, every column of each; the pairs with one key to merge two data sets by, with the lines of R and Python that do
// it; and IDTrack's own report, as the API sends it. How to cite it stands under the plate (components/Signature.tsx).
import { api, type Answer } from "../../api/client";
import type { JoinRequest, JoinResponse } from "../../api/types";
import { useMemo } from "react";
import { joinedFile, joinedSheets, joinFileName, pairsFile, type JoinMade } from "../../lib/join/files";
import { hasColumns, JOINED_MOST, joinedRows, mergeCode, pairsTsv } from "../../lib/join/merge";
import type { OwnList } from "../../lib/join/own";
import type { JoinPairs, Side } from "../../lib/join/pairs";
import { writeWorkbook } from "../../lib/list/workbookWrite";
import { groupedInteger } from "../../lib/numbers";
import { saveBlob, saveText } from "../../lib/save";
import { useAction } from "../../lib/useRequest";
import { ErrorPanel } from "../ErrorPanel";
import { InfoPanel } from "../v2/InfoPanel";
import { Menu } from "../v2/Menu";
import { AddressChoice } from "../batch/AddressChoice";
import { CopyChoice, MenuChoice } from "../v2/MenuChoice";

const TSV = "text/tab-separated-values;charset=utf-8";

export function JoinTakeAway({
  made,
  joined,
  own,
  whole,
  link,
}: {
  made: JoinMade;
  joined: JoinPairs;
  own: Record<Side, OwnList>;
  /** The request of a join made in one, and its answer: IDTrack's own files are of these. */
  whole: { request: JoinRequest; answer: Answer<JoinResponse> } | null;
  /** The join as the part of an address after its `#`. */
  link: () => Promise<string>;
}) {
  const { organism, to } = made;
  const pairs = useMemo(() => pairsFile(joined, own, made), [joined, own, made]);
  const code = mergeCode(pairs, own);
  const rows = useMemo(() => joinedRows(joined, own), [joined, own]);
  const file = useAction((signal, request: JoinRequest, format: "tsv" | "html") =>
    api.joinFile(organism, request, format, signal).then((got) => {
      saveText(got.data, joinFileName(own, to, `join.${format}`), format === "tsv" ? TSV : "text/html;charset=utf-8");
      return { ...got, data: format };
    }),
  );
  return (
    <>
      <Menu trigger="Copy" className="list-menu">
        {(close) => (
          <>
            <CopyChoice
              close={close}
              label="The pairs"
              note="a row each, with the gene they share"
              text={() => pairsTsv(joined, own)}
            />
            <CopyChoice close={close} label="For R" note="two tables merged by the file of pairs" text={() => code.r} />
            <CopyChoice
              close={close}
              label="For Python"
              note="two tables merged by the file of pairs"
              text={() => code.python}
            />
            <AddressChoice of="many" path="/join" organism={organism} pack={link} close={close} />
          </>
        )}
      </Menu>
      <Menu trigger="Download" className="list-menu">
        {(close) => {
          const saved = (save: () => void) => () => {
            save();
            close();
          };
          return (
            <>
              {!hasColumns(own) ? null : rows > JOINED_MOST ? (
                <p className="list-menu__note">
                  Both tables joined have {groupedInteger(rows)} rows, more than one file should hold. The pairs merge
                  them in R or Python.
                </p>
              ) : (
                <>
                  <MenuChoice
                    label="Both tables joined, Excel"
                    note="every column of both, with version and settings"
                    onPress={saved(() => {
                      void writeWorkbook(joinedSheets(joined, own, made)).then((book) => {
                        saveBlob(book, joinFileName(own, to, "joined.xlsx"));
                      });
                    })}
                  />
                  <MenuChoice
                    label="Both tables joined, TSV"
                    note="for programs, version and settings at the top"
                    onPress={saved(() => {
                      const { name, text } = joinedFile(joined, own, made);
                      saveText(text, name, TSV);
                    })}
                  />
                </>
              )}
              <MenuChoice
                label="The pairs"
                note="TSV, version and settings at the top"
                onPress={saved(() => {
                  saveText(pairs.text, pairs.name, TSV);
                })}
              />
              {whole ? (
                <>
                  <MenuChoice
                    label="IDTrack’s table"
                    note="TSV, a row for each row of both lists"
                    onPress={saved(() => {
                      file.start(whole.request, "tsv");
                    })}
                  />
                  <MenuChoice
                    label="IDTrack’s report"
                    note="HTML, a page to read"
                    onPress={saved(() => {
                      file.start(whole.request, "html");
                    })}
                  />
                  <MenuChoice
                    label="The API’s answer"
                    note="JSON, for a program"
                    onPress={saved(() => {
                      saveText(whole.answer.raw, joinFileName(own, to, "join.json"), "application/json");
                    })}
                  />
                </>
              ) : null}
            </>
          );
        }}
      </Menu>
      <InfoPanel about="join-files" name="Copies and files" />
      {file.state === "failed" ? (
        <ErrorPanel error={file.error} context="The file" level={3} onRetry={file.retry} />
      ) : null}
    </>
  );
}
