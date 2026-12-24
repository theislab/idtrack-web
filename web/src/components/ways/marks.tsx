// The marks of the drawings of this folder (WayDrawing.tsx, ConvertExample.tsx; their looks: styles/way-drawing.css):
// bands, lines, points and words, each placed along by a share of the drawing's width and down by a pixel of the height
// it is made for, so that nothing is measured and a drawing stands in the page the build sends.
import type { ReactNode } from "react";

/** What a letter of the mono takes at the drawings' size, and the room between a line and a word on it (px). */
const MONO = 6.6;
const CLEAR = 5;

type Place = readonly [at: number, dx: number, px: number];

export const pct = (share: number) => `${String(Math.round(share * 1e5) / 1e3)}%`;

/** The marks of one drawing, whose places are given in the pixels of the height it is made for. */
export function marksFor(height: number) {
  const y = (px: number) => pct(px / height);
  return {
    y,
    band: (key: string, from: number, to: number, top: number, high: number, look: string) => (
      <rect
        key={key}
        className={`wd-${look}`}
        x={pct(from)}
        width={pct(Math.max(0, to - from))}
        y={y(top)}
        height={y(high)}
      />
    ),
    along: (key: string, from: number, to: number, at: number, look: string) => (
      <line key={key} className={`wd-line wd-${look}`} x1={pct(from)} x2={pct(to)} y1={y(at)} y2={y(at)} />
    ),
    upright: (key: string, at: number, top: number, foot: number, look: string) => (
      <line key={key} className={`wd-line wd-${look}`} x1={pct(at)} x2={pct(at)} y1={y(top)} y2={y(foot)} />
    ),
    /** Where the identifier is read, and where it is answered. */
    read: (key: string, at: number, line: number) => (
      <circle key={key} className="wd-read" cx={pct(at)} cy={y(line)} r="4.5" />
    ),
    answer: (key: string, at: number, line: number) => (
      <rect
        key={key}
        className="wd-answer"
        x={pct(at)}
        y={y(line)}
        width="9"
        height="9"
        transform="translate(-4.5 -4.5)"
      />
    ),
    /** Words `dx` pixels beside a place, on the baseline `base`; `end`: they end there. */
    say: (key: string, text: string, [at, dx, base]: Place, look: string, end = false) => (
      <text key={key} className={look} x={pct(at)} dx={dx} y={y(base)} textAnchor={end ? "end" : undefined}>
        {text}
      </text>
    ),
    /** Words in the mono on a line, which ends before them: the ground under them is as wide as their letters are many. */
    ground: (key: string, text: string, [at, dx, line]: Place, end = false) => {
      const width = text.length * MONO + 2 * CLEAR;
      return (
        <rect
          key={`${key}-ground`}
          className="wd-ground"
          x={pct(at)}
          y={y(line)}
          width={width}
          height="13"
          transform={`translate(${String(end ? dx + CLEAR - width : dx - CLEAR)} -6.5)`}
        />
      );
    },
    /** A small sign whose own pixels stand about a place. */
    sign: (key: string, at: number, px: number, children: ReactNode) => (
      <svg key={key} className="wd-sign" x={pct(at)} y={y(px)} width="1" height="1">
        {children}
      </svg>
    ),
  };
}
