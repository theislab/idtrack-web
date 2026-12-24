// The press that opens a list of a text on its own page (/batch), converted: its address holds the list as one that a
// person sends does (lib/list/share.ts).
import { useEffect, useState } from "react";
import { BY_ITS_DATE } from "../../lib/list/setting";
import { packList } from "../../lib/list/share";
import { href } from "../../lib/router";
import { Link } from "../ui";

export function OpenList({
  organism,
  identifiers,
  from,
}: {
  organism: string;
  identifiers: string[];
  /** The release it is read at, or `infer`: at its date. */
  from: number | "infer";
}) {
  const page = href("/batch", { organism });
  const [address, setAddress] = useState(page);
  useEffect(() => {
    let left = false;
    const setting = { ...BY_ITS_DATE, written: String(from) };
    void packList({ organism, name: null, identifiers, setting, chosen: {} }).then((fragment) => {
      if (!left) setAddress(`${page}${fragment}`);
    });
    return () => {
      left = true;
    };
  }, [organism, identifiers, from, page]);
  return (
    <Link className="docs-example__open" to={address}>
      Open this list
    </Link>
  );
}
