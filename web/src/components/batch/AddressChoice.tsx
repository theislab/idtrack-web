// The choice under *Copy* that gives an address with the lists themselves in it (lib/list/share.ts, lib/join/share.ts). Mail
// and chat cut a long one, so a list too long for that is said to be, and a file is sent instead.
import { useState } from "react";
import { ADDRESS_MOST } from "../../lib/list/share";
import { href } from "../../lib/router";
import { CopyChoice } from "../v2/MenuChoice";

const WORDS = {
  one: {
    label: "Link to this list",
    note: "the list is in the address itself",
    tooLong: "This list is too long for an address, which mail and chat cut. Send a file instead.",
  },
  many: {
    label: "Link to these lists",
    note: "the lists are in the address itself",
    tooLong: "These lists are too long for an address, which mail and chat cut. Send files instead.",
  },
};

export function AddressChoice({
  of,
  path,
  organism,
  pack,
  close,
}: {
  of: keyof typeof WORDS;
  /** The page that opens it. */
  path: string;
  organism: string;
  /** What stands in the address after its `#`, with that. */
  pack: () => Promise<string>;
  close: () => void;
}) {
  const [long, setLong] = useState(false);
  const { label, note, tooLong } = WORDS[of];
  if (long)
    return (
      <p className="list-menu__note" role="status">
        {tooLong}
      </p>
    );
  return (
    <CopyChoice
      close={close}
      label={label}
      note={note}
      text={async () => {
        const address = `${window.location.origin}${href(path, { organism })}${await pack()}`;
        if (address.length > ADDRESS_MOST) {
          setLong(true);
          throw new Error("too long");
        }
        return address;
      }}
    />
  );
}
