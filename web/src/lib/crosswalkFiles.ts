// The crosswalk files of a graph as an organism's page offers them (`GET /organisms/{organism}/crosswalks`): the release's
// tables of what became of every gene id between two releases, made by IDTrack from this graph and listed by its manifest of
// them, each with its pair of releases, rows, size, SHA-256 and address. Offered only where the server gives every
// file an address (`IDTRACK_WEB_GRAPHS_URL`), as the graph's own file is.
import type { CrosswalkFileVersion } from "../api/types";
import { byteSize, plural } from "./numbers";

export interface CrosswalkRow {
  /** The file's name, as IDTrack writes it. */
  file: string;
  /** The pair of releases, "97 → 98". */
  pair: string;
  /** Every gene id of the earlier release (IDTrack's `all_ids`), not only those no longer active at the later one. */
  every: boolean;
  format: string;
  rows: number;
  bytes: number;
  sha256: string;
  download: string;
}

/** A whole release converted: every gene ID it listed, with the answer at a later release, in one file for each format. */
export interface WholeRelease {
  from: number;
  to: number;
  rows: number;
  files: readonly CrosswalkRow[];
}

export interface CrosswalkView {
  /** The whole releases, the latest first. */
  whole: WholeRelease[];
  /** The files, by their pair of releases (an earlier release first, its every-gene-id file after the other). */
  rows: CrosswalkRow[];
  /** The row's quiet end: the number of files and their size together. */
  meta: string;
  /** The list as `sha256sum` writes and reads it (`SHA256SUMS`): a line per file, its SHA-256, two spaces, its name. */
  sums: string;
  /** The commands that check a copy: every file of the list in a folder, and one file. */
  commands: string;
}

/** The view of a graph's crosswalk files; `null` where it has none, or where the server offers no download. */
export function crosswalkView(files: readonly CrosswalkFileVersion[]): CrosswalkView | null {
  if (files.length === 0 || files.some((f) => !f.download)) return null;
  // By pair, earlier releases first; a pair's files in the manifest's order (its formats as IDTrack wrote them).
  const ordered = files
    .map((f, index) => ({ f, index }))
    .sort(
      (a, b) =>
        a.f.from_release - b.f.from_release ||
        a.f.to_release - b.f.to_release ||
        Number(a.f.all_ids) - Number(b.f.all_ids) ||
        a.index - b.index,
    );
  const rows = ordered.map(({ f }) => ({
    file: f.file,
    pair: `${String(f.from_release)} → ${String(f.to_release)}`,
    every: f.all_ids,
    format: f.format,
    rows: f.rows,
    bytes: f.bytes,
    sha256: f.sha256,
    download: f.download ?? "",
  }));
  const whole: WholeRelease[] = [];
  ordered.forEach(({ f }, i) => {
    const row = rows[i];
    if (!f.all_ids || !row) return;
    const held = whole.find((one) => one.from === f.from_release && one.to === f.to_release);
    if (held) held.files = [...held.files, row];
    else whole.push({ from: f.from_release, to: f.to_release, rows: f.rows, files: [row] });
  });
  const bytes = rows.reduce((sum, r) => sum + r.bytes, 0);
  const first = rows[0]?.file ?? "";
  return {
    whole: whole.sort((a, b) => b.from - a.from || b.to - a.to),
    rows,
    meta: `${plural(rows.length, "file")} · ${byteSize(bytes)}`,
    sums: rows.map((r) => `${r.sha256}  ${r.file}\n`).join(""),
    commands: `sha256sum -c --ignore-missing SHA256SUMS\nsha256sum ${first}`,
  };
}

/** Of which releases a file holds every gene ID with its answer; null where none does, or none can be downloaded. */
export function wholeReleasesWords(files: readonly CrosswalkFileVersion[]): string | null {
  const whole = [...new Set(files.filter((f) => f.all_ids && f.download).map((f) => f.from_release))];
  if (!whole.length) return null;
  const [first, last] = [Math.min(...whole), Math.max(...whole)];
  const of =
    whole.length === 1
      ? `release ${String(first)}`
      : whole.length === 2
        ? `releases ${String(first)} and ${String(last)}`
        : `${String(whole.length)} releases between ${String(first)} and ${String(last)}`;
  return `Every gene ID of ${of} is converted already`;
}
