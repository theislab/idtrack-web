// The Key's own sign (web/DESIGN.md, "What a visitor can do", the Key): a mark and a line, as a legend's entry stands,
// drawn once and set on every figure's Key button.
export function KeyGlyph() {
  return (
    <svg className="key-glyph" viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" focusable="false">
      <rect x="1" y="2" width="6" height="6" />
      <line x1="10" x2="15" y1="5" y2="5" />
    </svg>
  );
}
