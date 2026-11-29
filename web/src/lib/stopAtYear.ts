// The one rule of a year in a release field at a form's press (components/ReleaseField.tsx, DESIGN.md "Release
// dates"): a year is never sent; the press stops at the field that holds it.
import { announce } from "./announce";

/** A form's press over a release field that holds a year: the form sends nothing (true); `open` shows the field where
 *  the form folds it, and in the next frame the first such field takes the focus and its line is said. False where no
 *  field of the form holds a year. */
export function stopAtYear(form: HTMLElement | null, open?: () => void): boolean {
  const field = form?.querySelector<HTMLInputElement>("input[data-year]");
  if (!field) return false;
  open?.();
  window.requestAnimationFrame(() => {
    field.focus();
    const line = field.getAttribute("aria-describedby")?.split(" ").pop();
    const words = line ? document.getElementById(line)?.textContent : null;
    if (words) announce(words);
  });
  return true;
}
