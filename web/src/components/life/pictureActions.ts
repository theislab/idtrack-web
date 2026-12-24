// What a reader does with a figure's picture: copy it as PNG, save it as SVG or PNG, copy its caption, and copy the
// address of the request of the API it was drawn from. PictureMenu.tsx has them in a menu.
import { copyBlob, copyText } from "../../lib/clipboard";
import { saveBlob, saveText } from "../../lib/save";
import type { MenuAction } from "../v2/ActionMenu";

/** A PNG's width: three times the picture's, sharp on a printed page and a projected slide. */
export const PNG_WIDTH = 3696;

export interface Picture {
  svg: string;
  width: number;
  height: number;
}

export interface PictureSource {
  /** The files' name, without its ending. */
  name: string;
  /** The picture written now; `faces`: a style sheet of its faces. */
  draw: (faces: string) => Promise<Picture>;
  caption: () => Promise<string>;
}

async function png(source: PictureSource): Promise<Blob> {
  const { pictureFaces, pngOf } = await import("./png");
  const picture = await source.draw(await pictureFaces());
  return pngOf(picture.svg, picture, PNG_WIDTH);
}

/** What a reader does with a figure's picture. */
export const pictureActions = (source: PictureSource): MenuAction[] => [
  {
    key: "copy",
    label: "Copy the picture",
    note: "PNG",
    done: "Copied",
    run: () => copyBlob("image/png", png(source)),
  },
  {
    key: "svg",
    label: "Save as SVG",
    note: "for editing",
    done: "Saved",
    run: async () => {
      saveText((await source.draw("")).svg, `${source.name}.svg`, "image/svg+xml");
    },
  },
  {
    key: "png",
    label: "Save as PNG",
    done: "Saved",
    run: async () => {
      saveBlob(await png(source), `${source.name}.png`);
    },
  },
  { key: "caption", label: "Copy the caption", done: "Copied", run: () => copyText(source.caption()) },
];

/** The address of a request, whole, for a program. */
export const requestAction = (request: string): MenuAction => ({
  key: "request",
  label: "Copy the API request",
  note: "URL",
  done: "Copied",
  run: () => copyText(new URL(request, window.location.href).href),
});
