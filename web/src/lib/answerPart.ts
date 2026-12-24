// The answer of one identifier (with the drawing and its d3 modules): a part of its own, fetched beside a conversion
// (the address's, lib/pageParts.ts; the page's own, pages/ConvertPage.tsx) and as soon as the form is focused, so that
// the answer is drawn as its data arrive.
import { lazyPart } from "./lazyPart";

export const AnswerView = lazyPart(() =>
  import("../components/answer/AnswerView").then((m) => ({ default: m.AnswerView })),
);
