// What more than two lists joined are taken away as: the table with the columns chosen, and the lines of R and Python that
// make the same of the lists' own files by the file of identifiers.
import { useMemo } from "react";
import type { Taken } from "../../lib/join/columns";
import type { ManyJoined } from "../../lib/join/many";
import {
  identifiersFile,
  manyCode,
  manyFile,
  manyFileName,
  manySheets,
  manyText,
  type ManyMade,
} from "../../lib/join/manyFiles";
import type { PairsFile } from "../../lib/join/files";
import type { OwnList } from "../../lib/join/own";
import { writeWorkbook } from "../../lib/list/workbookWrite";
import { saveBlob, saveText } from "../../lib/save";
import { InfoPanel } from "../v2/InfoPanel";
import { Menu } from "../v2/Menu";
import { AddressChoice } from "../batch/AddressChoice";
import { CopyChoice, MenuChoice } from "../v2/MenuChoice";

const save = ({ text, name }: PairsFile) => {
  saveText(text, name, "text/tab-separated-values;charset=utf-8");
};

export function ManyTakeAway({
  joined,
  own,
  made,
  taken,
  link,
}: {
  joined: ManyJoined;
  own: readonly OwnList[];
  made: ManyMade;
  /** The columns taken along of each list. */
  taken: Taken;
  /** The join as the part of an address after its `#`. */
  link: () => Promise<string>;
}) {
  const identifiers = useMemo(() => identifiersFile(joined, own, made), [joined, own, made]);
  const code = manyCode(identifiers, own, taken);
  return (
    <>
      <Menu trigger="Copy" className="list-menu">
        {(close) => (
          <>
            <CopyChoice
              close={close}
              label="The table"
              note="a row a gene, to paste into a sheet"
              text={() => manyText(joined, own, taken)}
            />
            <CopyChoice
              close={close}
              label="For R"
              note="the same table, from your files and the identifiers"
              text={() => code.r}
            />
            <CopyChoice
              close={close}
              label="For Python"
              note="the same table, from your files and the identifiers"
              text={() => code.python}
            />
            <AddressChoice of="many" path="/join" organism={made.organism} pack={link} close={close} />
          </>
        )}
      </Menu>
      <Menu trigger="Download" className="list-menu">
        {(close) => {
          const saved = (act: () => void) => () => {
            act();
            close();
          };
          return (
            <>
              <MenuChoice
                label="The table, Excel"
                note="a row a gene, with version and settings"
                onPress={saved(() => {
                  void writeWorkbook(manySheets(joined, own, made, taken)).then((book) => {
                    saveBlob(book, manyFileName(own, made.to, "genes.xlsx"));
                  });
                })}
              />
              <MenuChoice
                label="The table, TSV"
                note="for programs, version and settings at the top"
                onPress={saved(() => {
                  save(manyFile(joined, own, made, taken));
                })}
              />
              <MenuChoice
                label="The identifiers"
                note="TSV, a row each with its gene, for R and Python"
                onPress={saved(() => {
                  save(identifiers);
                })}
              />
            </>
          );
        }}
      </Menu>
      <InfoPanel about="many-files" name="Copies and files" />
    </>
  );
}
