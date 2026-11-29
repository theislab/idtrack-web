// The site's one information mark, the (i) of every hint and of every "about" press (DESIGN.md, "Tidiness"): an inline
// drawing of a circle, a stem and a dot at a glyph's weight (1.5 px), set on whole pixels so that it reads as "i" at
// every density; in the text's colour (the system's text colour in forced colours).
export function InfoMark({ size = 15 }: { size?: number }) {
  return (
    <svg className="info-mark" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="7.25" y="7" width="1.5" height="4.75" fill="currentColor" />
      <circle cx="8" cy="4.75" r="1" fill="currentColor" />
    </svg>
  );
}
