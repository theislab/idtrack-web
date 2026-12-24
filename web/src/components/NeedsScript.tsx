// What a page that is drawn by its script says where there is none: in the page's column over its frame, on the home in
// the disc. A page of text is drawn whole by the build and says nothing. (The app itself draws nothing here: a browser
// with script never shows what a `noscript` holds.)
import { href } from "../lib/router";

export function NeedsScript({ className }: { className: string }) {
  return (
    <noscript>
      <p className={className}>
        This page needs JavaScript. The <a href={href("/docs")}>documentation</a> and the{" "}
        <a href={href("/docs/api")}>API</a> do not.
      </p>
    </noscript>
  );
}
