// The oldest browsers the site works in, stated once: what the build writes its code and its styles for (vite.config.ts)
// and what /docs/limits says (a test holds the sentence to this). The code calls nothing newer without asking whether it
// is there. What sets them: popovers and a style to start from (`@starting-style`). Safari on a phone is named for
// itself (`ios`): it needs style properties of its own.

export const OLDEST_BROWSERS = { chrome: "117", edge: "117", firefox: "129", safari: "17.5", ios: "17.5" } as const;

/** The same as a build's targets ("safari17.5"). */
export const BUILD_TARGETS = Object.entries(OLDEST_BROWSERS).map(([name, version]) => `${name}${version}`);
