// @vitest-environment jsdom
// A change of page and what the page being left still had to do by itself (lib/router.ts, `leaving`): React runs the
// effects that wait on the old page inside the change, when the address is already the new one's.
import { useEffect, useLayoutEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { leaving, navigate, useLocation } from "../src/lib/router";

let root: Root;
let place: HTMLElement;
let arrives: () => void;
/** What the page being left would do once what it waited for is there. */
let ownDoing: () => void;

/** A page that waits for something, and acts by itself once it is there. */
function Waiting({ onDrawn }: { onDrawn: () => void }) {
  const [there, setThere] = useState(false);
  arrives = () => {
    setThere(true);
  };
  // The visitor's press comes after the page is drawn with what arrived, and before its effect has run.
  useLayoutEffect(() => {
    if (there) queueMicrotask(onDrawn);
  }, [there, onDrawn]);
  useEffect(() => {
    if (there) ownDoing();
  }, [there]);
  return <h1>Waiting</h1>;
}

/** A page that corrects its address as it arrives. */
function Next() {
  useEffect(() => {
    navigate("/next?whole=1", { replace: true });
  }, []);
  return <h1>Next</h1>;
}

const press = () => {
  navigate("/next");
};
function App() {
  return useLocation().path === "/next" ? <Next /> : <Waiting onDrawn={press} />;
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(async () => {
  window.history.replaceState(null, "", "/list");
  window.scrollTo = () => undefined;
  place = document.createElement("div");
  root = createRoot(place);
  root.render(<App />);
  await soon();
});
afterEach(() => {
  root.unmount();
});

describe("a page that is being left", () => {
  it("goes nowhere by itself, though what it waited for came just before the change", async () => {
    let asked = 0;
    ownDoing = () => {
      asked++;
      if (!leaving()) navigate("/list?of=1");
    };
    arrives();
    await soon();
    // Its effect did run, inside the change of page.
    expect(asked).toBe(1);
    expect(window.location.pathname).toBe("/next");
    expect(place.textContent).toBe("Next");
  });

  it("corrects the next page's address no more, and the next page corrects its own", async () => {
    ownDoing = () => {
      navigate("/list?whole=1", { replace: true });
    };
    arrives();
    await soon();
    expect(window.location.pathname + window.location.search).toBe("/next?whole=1");
    expect(place.textContent).toBe("Next");
  });

  it("acts by itself where nobody leaves it", () => {
    expect(leaving()).toBe(false);
    navigate("/list?whole=1", { replace: true });
    expect(window.location.search).toBe("?whole=1");
    expect(leaving()).toBe(false);
  });
});
