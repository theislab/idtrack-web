// The light theme's inks and faces of a life, written out: a saved picture stands without the page's style sheets
// (tests/lifePicture.test.ts holds each to its token in tokens.css).
import type { Tone } from "./marks";

export const INK: Record<Tone, { color: string; opacity?: number }> = {
  ink: { color: "#0e1116" },
  quiet: { color: "#484e58" },
  gene: { color: "#7f858c" },
  history: { color: "#2f5fd0" },
  event: { color: "#c34a00" },
  asked: { color: "#00805d" },
  "asked-text": { color: "#00644a" },
  assembly: { color: "#c0399a" },
  paper: { color: "#fafaf8" },
  band: { color: "#0e1116", opacity: 0.08 },
  wash: { color: "#00805d", opacity: 0.22 },
  strip: { color: "#00805d", opacity: 0.65 },
  trace: { color: "#0e1116", opacity: 0.45 },
  lane: { color: "#00805d", opacity: 0.19 },
  range: { color: "#2f5fd0", opacity: 0.1 },
  tie: { color: "#8a5a00" },
  apart: { color: "#a8261b" },
};

/** The page's three faces with the fallbacks a drawing program or an office suite holds; the serif is a cut of Source
 *  Serif 4 for titles (src/fonts/). */
export const FONTS = {
  sans: "Inter, 'Inter Variable', 'Segoe UI', Helvetica, Arial, sans-serif",
  mono: "'JetBrains Mono', 'JetBrains Mono Variable', Menlo, Consolas, 'Courier New', monospace",
  serif: "'IDTrack Serif', 'Source Serif 4 Display', 'Source Serif 4', Georgia, 'Times New Roman', serif",
} as const;
