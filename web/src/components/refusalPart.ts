// The words of a refusal of the api, as a part of its own: whoever is refused has reached the server, and gets the code
// that says it from there; the first code of a page goes without it.
import { lazyPart } from "../lib/lazyPart";

export const Refusal = lazyPart(() => import("./Refusal"));
