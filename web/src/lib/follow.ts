// Going where an address leads, as a press on a link of the site does: another page, or a place of the page in view.
import { focusWhenThere, fragmentTarget } from "./focus";
import { navigate } from "./router";

/** Go to an address of the site: a page at its top; a place of a page (its fragment) under the masthead with the focus,
 *  on the page in view as on another. */
export function follow(to: string, options: { transition?: boolean } = {}): void {
  const target = new URL(to, window.location.href);
  const samePage = target.pathname === window.location.pathname;
  // The address in view asked for again is no step of the visit's history.
  navigate(to, { ...options, replace: target.href === window.location.href, top: !target.hash });
  if (target.hash && samePage) {
    const place = fragmentTarget(target.hash);
    if (place) focusWhenThere(() => document.getElementById("main"), place);
  }
}
