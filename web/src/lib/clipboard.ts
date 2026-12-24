// The browser's clipboard: the one way the page gives it a text or a picture. It is there on secure pages alone (https,
// localhost), and a browser takes a copy only while the press that asked for it holds (Safari's ends at the first
// wait). So what is still being written is handed over at once, as a promise, never waited for first.

function clipboard(): Clipboard | null {
  return (navigator as { clipboard?: Clipboard }).clipboard ?? null;
}

/** Whether this page may write to the clipboard. */
export const mayCopy = (): boolean => clipboard() !== null;

/** Copy a text, or one still being written; to be called in the press itself. Rejects where the browser refuses. */
export async function copyText(text: string | Promise<string>): Promise<void> {
  const to = clipboard();
  if (!to) throw new Error("This page may not write to the clipboard.");
  if (typeof text === "string") await to.writeText(text);
  else
    await copyBlob(
      "text/plain",
      text.then((written) => new Blob([written], { type: "text/plain" })),
    );
}

/** Copy what is made as a blob of `type` (a picture); to be called in the press itself. */
export async function copyBlob(type: string, made: Promise<Blob>): Promise<void> {
  const to = clipboard();
  if (!to) throw new Error("This page may not write to the clipboard.");
  // What could not be made fails the copy, which says so; the promise itself has then been heard.
  made.catch(() => undefined);
  await to.write([new ClipboardItem({ [type]: made })]);
}
