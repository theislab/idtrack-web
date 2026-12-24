// "Picture" on a figure's signature line (DESIGN.md, "The life line"): the drawing for a slide or a paper, whatever the
// window and the theme: copied as PNG, saved as SVG or PNG, and its caption copied; and the address of the request of the
// API it was drawn from. The picture is laid out at one width, on light ground, with its headline and its Key over it
// and its source and address under it. An SVG names its faces, for a program that has them; a PNG holds them.
import { ActionMenu } from "../v2/ActionMenu";
import { pictureActions, requestAction, type PictureSource } from "./pictureActions";

export function PictureMenu({
  source,
  request,
}: {
  source: PictureSource;
  /** The address of the request it was drawn from, from the site's root (none: its page says it elsewhere). */
  request?: string | undefined;
}) {
  return (
    <ActionMenu
      trigger="Picture"
      label="Picture: copy or save this drawing"
      groups={[[...pictureActions(source), ...(request === undefined ? [] : [requestAction(request)])]]}
    />
  );
}
