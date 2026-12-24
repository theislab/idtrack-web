// The page's own workers. The page's policy (the server's Content-Security-Policy) types every script's address
// (Trusted Types), and knows one policy of the page, `idtrack-worker`, made once: it passes the addresses named here,
// which the build gives, and no other.
const known = new Set<string>();
let policy: TrustedTypePolicy | undefined;

/** A worker of the page from its address as the build names it (`./x.ts?worker&url`). Throws where the browser runs
 *  none. */
export function startWorker(address: string): Worker {
  const url = new URL(address, window.location.href).href;
  known.add(url);
  const types = window.trustedTypes;
  if (!types) return new Worker(url, { type: "module" });
  policy ??= types.createPolicy("idtrack-worker", {
    createScriptURL: (asked: string) => {
      if (!known.has(asked)) throw new TypeError("Not the page’s worker.");
      return asked;
    },
  });
  // A TrustedScriptURL, which the Worker constructor takes where the policy enforces it (TypeScript's DOM types do not
  // name it among the constructor's arguments yet).
  return new Worker(policy.createScriptURL(url) as unknown as string, { type: "module" });
}
