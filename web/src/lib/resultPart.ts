// The answer's view (with the path view and its d3 modules): a part of its own, fetched beside a conversion (the
// address's, lib/pageParts.ts; the page's own, pages/ConvertPage.tsx), so that the answer is drawn as its data arrive.
import { lazyPart } from "./lazyPart";

export const ResultView = lazyPart(() => import("../components/ResultView").then((m) => ({ default: m.ResultView })));
