// A list in an address: its names, the setting of its form and what was chosen, packed into the part after `#`, which a
// browser sends to no server. Whoever opens the address has the form filled with them and pressed, so that the list is
// dated and converted anew, and its page says what it said to the sender.
// An address of any length can arrive here, so what it unpacks to is bounded.
import { useSyncExternalStore } from "react";
import { isRecord } from "../drafts";
import type { Chosen } from "./outcome";
import { isSetting, type ListSetting } from "./setting";
import { unpacked } from "./zip";

/** The longest address that mail and chat programs carry whole, in characters. */
export const ADDRESS_MOST = 30_000;
const UNPACKED_MOST = 4 * 1024 * 1024;

export interface SharedList {
  organism: string;
  name: string | null;
  identifiers: string[];
  setting: ListSetting;
  chosen: Chosen;
}

const KEY = "#list=";

/** Something packed into the part of an address after `#`, under its key. */
export async function packAddress(key: string, held: object): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(held));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const packed = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (const byte of packed) binary += String.fromCharCode(byte);
  return key + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** What was packed so, or null where the address is cut or holds nothing under the key. */
export async function unpackAddress(key: string, fragment: string): Promise<unknown> {
  if (!fragment.startsWith(key)) return null;
  try {
    const binary = atob(fragment.slice(key.length).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      await unpacked(bytes, "deflate-raw", UNPACKED_MOST, ""),
    );
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const subscribe = (tell: () => void) => {
  window.addEventListener("hashchange", tell);
  return () => {
    window.removeEventListener("hashchange", tell);
  };
};

/** The part of the address after `#`, also where it alone changes: a link pasted over the address of the open page. */
export const useFragment = (): string =>
  useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );

export async function packList({ organism, name, identifiers, setting, chosen }: SharedList): Promise<string> {
  const held = {
    v: 2,
    o: organism,
    n: name,
    i: identifiers,
    f: setting.written,
    t: setting.to,
    d: setting.database,
    s: setting.source,
    x: setting.inference,
    c: chosen,
  };
  return packAddress(KEY, held);
}

export const holdsList = (fragment: string) => fragment.startsWith(KEY);

/** The lists of the address are taken up: it is the page's own again, and a reload does not open them anew. */
export function dropFragment(): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);
}

/** The list of an address, or null where the address is cut or is none. */
export async function unpackList(fragment: string): Promise<SharedList | null> {
  return sharedOf(await unpackAddress(KEY, fragment));
}

function sharedOf(held: unknown): SharedList | null {
  if (!isRecord(held) || held["v"] !== 2 || typeof held["o"] !== "string") return null;
  const { i, c } = held;
  if (!Array.isArray(i) || !i.length || !i.every((id) => typeof id === "string")) return null;
  const { n, f: written, t: to, d: database, s: source, x: inference } = held;
  const setting = { written, to, database, source, inference };
  if (!isSetting(setting)) return null;
  return {
    organism: held["o"],
    name: typeof n === "string" ? n : null,
    identifiers: i,
    setting,
    chosen: chosenOf(c),
  };
}

/** The genes chosen in ties, by their identifiers, as an address holds them. */
export const chosenOf = (held: unknown): Chosen =>
  isRecord(held)
    ? Object.fromEntries(Object.entries(held).filter((e): e is [string, string] => typeof e[1] === "string"))
    : {};
