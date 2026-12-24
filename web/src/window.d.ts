// What the page adds to `window`, and what the browser gives that TypeScript's DOM types do not name yet: declared once
// here, so that no file reaches them through a cast.
export {};

declare global {
  /** A script's address a Trusted Types policy let through (the browser's own type; the Worker constructor takes it). */
  interface TrustedScriptURL {
    toString(): string;
  }

  interface TrustedTypePolicy {
    createScriptURL(url: string): TrustedScriptURL;
  }

  interface Window {
    /** The requests the page sent before its code came (index.html), by their address: each is taken over once
     *  (api/client.ts, `takeEarly`). */
    idtrackEarly?: Record<string, { response: Promise<Response>; stop: AbortController } | undefined>;
    /** The last press before the page's code came (index.html): the link or button pressed, whether the press has ended
     *  and when it was (main.tsx does it once the page stands). */
    idtrackPress?: { on: Element | null; ended: boolean; at: number; stop: AbortController };
    /** The browser's Trusted Types, where it enforces them (the server's Content-Security-Policy asks for them). */
    trustedTypes?: {
      createPolicy(name: string, rules: { createScriptURL(url: string): string }): TrustedTypePolicy;
    };
    /** Google's data layer, which its tag reads (lib/analytics.ts; only after a visitor's consent): the arguments of
     *  each call of `gtag`, in order. */
    dataLayer?: IArguments[];
    /** Google's call that queues a command for its tag (lib/analytics.ts). */
    gtag?: (...args: unknown[]) => void;
    /** Development only (components/figure/canvas.ts, `?hero-frames`): draw the home's picture at a moment, in seconds. */
    __heroTime?: (seconds: number) => void;
  }
}
