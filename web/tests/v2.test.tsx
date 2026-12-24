// @vitest-environment jsdom
// v2's disclosure components behave as they promise (keyboard, screen readers, the address), and the theme button
// goes round its three themes.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeSwitch } from "../src/components/ThemeSwitch";
import { listen } from "../src/lib/announce";
import { nextTheme, themeLabel, themeOffered } from "../src/lib/theme";
import { Expandable } from "../src/components/v2/Expandable";
import { Fold } from "../src/components/v2/fold";
import { Segmented } from "../src/components/v2/Segmented";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

describe("a segmented control", () => {
  function Both() {
    const [value, setValue] = useState<"drawing" | "words">("drawing");
    return (
      <Segmented
        label="The path"
        value={value}
        onChange={setValue}
        options={[
          { value: "drawing", label: "Drawing" },
          { value: "words", label: "In words" },
        ]}
      />
    );
  }
  it("is a radio group of one tab stop that the arrow keys move", () => {
    render(<Both />);
    const [drawing, words] = screen.getAllByRole("radio");
    expect(drawing?.getAttribute("aria-checked")).toBe("true");
    if (!drawing) throw new Error("no radio");
    fireEvent.keyDown(drawing, { key: "ArrowRight" });
    expect(words?.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(words);
  });
});

describe("an expandable row", () => {
  it("opens its body on a press, labelled by its summary, and draws nothing of it closed", () => {
    render(
      <Expandable summary="The shared identifiers" meta="3">
        <p>shared identifiers</p>
      </Expandable>,
    );
    const button = screen.getByRole("button", { name: /The shared identifiers/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("shared identifiers")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: /The shared identifiers/ }).textContent).toBe("shared identifiers");
  });
});

describe("a fold", () => {
  it("begins with its chevron, opens on a press only and folds on the next", () => {
    render(<Fold summary="Why">the reason</Fold>);
    const toggle = screen.getByRole("button", { name: "Why" });
    expect(toggle.firstElementChild?.classList.contains("fold__chevron")).toBe(true);
    fireEvent.pointerEnter(toggle, { pointerType: "mouse" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("the reason")).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("a row the page holds", () => {
  it("shows the openness the page gives it", () => {
    function Held() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Show the fields
          </button>
          <Expandable summary="Setting" expanded={open} onExpandedChange={setOpen}>
            <p>the fields</p>
          </Expandable>
        </>
      );
    }
    render(<Held />);
    expect(screen.queryByText("the fields")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show the fields" }));
    expect(screen.getByText("the fields")).toBeTruthy();
  });
});

describe("the theme", () => {
  it("is kept from the press on, before the page has turned to it", () => {
    Object.defineProperty(document, "startViewTransition", { configurable: true, value: () => undefined });
    try {
      render(<ThemeSwitch />);
      fireEvent.click(screen.getByRole("button", { name: "Light mode; switch to dark" }));
      expect(document.documentElement.getAttribute("data-theme")).toBe("light");
      expect(window.localStorage.getItem("idtrack-theme")).toBe("dark");
    } finally {
      Reflect.deleteProperty(document, "startViewTransition");
      window.localStorage.removeItem("idtrack-theme");
    }
  });

  it("is one button that goes round light, dark and the system's, saying the theme in force and the next", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
    expect(nextTheme("system")).toBe("light");
    expect(themeLabel("light")).toBe("Light mode; switch to dark");
    expect(themeLabel("dark")).toBe("Dark mode; switch to the system’s setting");
    // The row of a phone's menu shows the theme a press gives, and its name begins with that word.
    expect(themeOffered("light")).toBe("Dark theme; now light");
    expect(themeOffered("dark")).toBe("System theme; now dark");
    const said: string[] = [];
    const stop = listen((text) => said.push(text));
    render(<ThemeSwitch />);
    const button = screen.getByRole("button", { name: "Light mode; switch to dark" });
    fireEvent.click(button);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(window.localStorage.getItem("idtrack-theme")).toBe("dark");
    // Each press says the theme now in force on the page's status line.
    expect(said).toEqual(["Theme: dark."]);
    fireEvent.click(screen.getByRole("button", { name: "Dark mode; switch to the system’s setting" }));
    expect(said[1]).toMatch(/^Theme: the system’s setting, (light|dark) now\.$/);
    stop();
    expect(document.documentElement.getAttribute("data-theme")).toBe("system");
    fireEvent.click(screen.getByRole("button", { name: /^System mode/ }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(window.localStorage.getItem("idtrack-theme")).toBeNull();
  });
});
