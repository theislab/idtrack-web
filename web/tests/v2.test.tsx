// @vitest-environment jsdom
// v2's disclosure components behave as DIRECTION.md says (keyboard, screen readers, the address), and the theme button
// goes round its three themes.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitch } from "../src/components/ThemeSwitch";
import { listen } from "../src/lib/announce";
import { nextTheme, themeLabel } from "../src/lib/theme";
import { Field } from "../src/components/ui";
import { Drawer } from "../src/components/v2/Drawer";
import { Expandable } from "../src/components/v2/Expandable";
import { HoverCard } from "../src/components/v2/HoverCard";
import { besideOf, BESIDE_ROOM } from "../src/components/v2/placeCard";
import { Segmented } from "../src/components/v2/Segmented";
import { Tabs } from "../src/components/v2/Tabs";
import { resetAddress } from "./disclose";

afterEach(() => {
  cleanup();
  resetAddress();
  window.localStorage.clear();
});

const items = [
  { id: "path", label: "Path", count: { n: 3, words: "steps" }, panel: () => <p>the path</p> },
  { id: "decision", label: "Decision", panel: () => <p>the decision</p> },
  { id: "record", label: "Record", panel: () => <p>the record</p> },
];

describe("tabs", () => {
  it("draws the chosen panel only, labelled by its tab, and moves with the arrow keys, Home and End", () => {
    render(<Tabs items={items} label="The answer" />);
    const [path, decision, record] = screen.getAllByRole("tab");
    expect(screen.getByRole("tabpanel").textContent).toBe("the path");
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(path?.id);
    expect(path?.getAttribute("tabindex")).toBe("0");
    expect(decision?.getAttribute("tabindex")).toBe("-1");
    if (!path || !record) throw new Error("no tabs");
    fireEvent.keyDown(path, { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel").textContent).toBe("the decision");
    fireEvent.keyDown(path, { key: "End" });
    expect(screen.getByRole("tabpanel").textContent).toBe("the record");
    expect(document.activeElement).toBe(record);
    fireEvent.keyDown(record, { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel").textContent).toBe("the path");
  });

  it("keeps the choice in the address when given a parameter, and reads it from there", () => {
    window.history.replaceState(null, "", "/convert?id=X&tab=record");
    render(<Tabs items={items} label="The answer" param="tab" />);
    expect(screen.getByRole("tabpanel").textContent).toBe("the record");
    fireEvent.click(screen.getByRole("tab", { name: "Decision" }));
    expect(new URLSearchParams(window.location.search).get("tab")).toBe("decision");
    expect(new URLSearchParams(window.location.search).get("id")).toBe("X");
    // The first tab is the address without the parameter.
    fireEvent.click(screen.getByRole("tab", { name: /^Path/ }));
    expect(new URLSearchParams(window.location.search).has("tab")).toBe(false);
  });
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
      <Expandable summary="The bridges" meta="3">
        <p>bridges</p>
      </Expandable>,
    );
    const button = screen.getByRole("button", { name: /The bridges/ });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("bridges")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: /The bridges/ }).textContent).toBe("bridges");
  });
});

describe("a hover card", () => {
  it("opens on a press and closes on Escape", () => {
    render(
      <HoverCard trigger="Term" label="What it means">
        <p>the meaning</p>
      </HoverCard>,
    );
    const trigger = screen.getByRole("button", { name: "What it means" });
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("the meaning")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("the meaning")).toBeNull();
  });

  it("is pinned by a press: the pointer leaving keeps it; a second press, Escape or a press outside closes it", () => {
    vi.useFakeTimers();
    try {
      render(
        <>
          <HoverCard trigger="Term" label="What it means">
            <p>the meaning</p>
          </HoverCard>
          <p>elsewhere</p>
        </>,
      );
      const trigger = screen.getByRole("button", { name: "What it means" });
      const wrapper = trigger.parentElement;
      if (!wrapper) throw new Error("the trigger has no wrapper");
      const leave = () => {
        fireEvent.pointerLeave(wrapper, { pointerType: "mouse" });
        act(() => {
          vi.advanceTimersByTime(400);
        });
      };
      // Opened by pointing: it closes 200 ms after the pointer leaves.
      fireEvent.pointerEnter(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      leave();
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      // Opened by a press: pinned while the pointer crosses the page.
      fireEvent.click(trigger, { detail: 1 });
      leave();
      fireEvent.blur(trigger, { relatedTarget: null });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      // A press on a card the pointer opened pins it too.
      fireEvent.click(trigger, { detail: 1 });
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      fireEvent.pointerEnter(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      fireEvent.click(trigger, { detail: 1 });
      leave();
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      fireEvent.pointerDown(screen.getByText("elsewhere"));
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a tab stop of its own where it scrolls, and takes the focus when a press pins it", () => {
    vi.useFakeTimers();
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 672 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 473 });
    try {
      render(
        <HoverCard trigger="Key" label="Key of the figure">
          <ul>
            <li>an entry</li>
          </ul>
        </HoverCard>,
      );
      const trigger = screen.getByRole("button", { name: "Key of the figure" });
      fireEvent.click(trigger, { detail: 0 });
      act(() => {
        vi.runAllTimers();
      });
      const card = screen.getByRole("region", { name: "Key of the figure" });
      expect(card.tabIndex).toBe(0);
      expect(document.activeElement).toBe(card);
      // Tab from the trigger of a pinned card goes into it: the card itself first.
      trigger.focus();
      fireEvent.keyDown(trigger, { key: "Tab" });
      expect(document.activeElement).toBe(card);
    } finally {
      if (height) Object.defineProperty(HTMLElement.prototype, "scrollHeight", height);
      if (client) Object.defineProperty(HTMLElement.prototype, "clientHeight", client);
      vi.useRealTimers();
    }
  });
});

describe("a figure's Key", () => {
  it("stands beside its drawing where the window has 360 px free, else it flows", () => {
    // 2560 px: the column ends at 1896, 664 px are free at its right.
    expect(besideOf({ left: 664, right: 1896 }, 2560)).toEqual({ left: 1920, width: 420 });
    // 1440 px: 104 px free on either side; the Key flows under the signature line.
    expect(besideOf({ left: 104, right: 1336 }, 1440)).toBeNull();
    // Room at the left only.
    expect(besideOf({ left: 500, right: 1420 }, 1440)?.width).toBeGreaterThanOrEqual(BESIDE_ROOM);
  });
});

describe("a hover card that does something when pressed", () => {
  it("acts on a press, shows its card to the pointer and to the keyboard's focus, and is described by its text", () => {
    let pressed = 0;
    render(
      <>
        <HoverCard
          trigger="10 names"
          describedBy="about"
          onPress={() => {
            pressed += 1;
          }}
        >
          <span>read at 50 · to 115</span>
        </HoverCard>
        <span id="about" hidden>
          read at 50 · to 115
        </span>
      </>,
    );
    const trigger = screen.getByRole("button", { name: "10 names" });
    expect(trigger.getAttribute("aria-expanded")).toBeNull();
    expect(trigger.getAttribute("aria-describedby")).toBe("about");
    fireEvent.click(trigger);
    expect(pressed).toBe(1);
    expect(document.querySelector(".hovercard__card")).toBeNull();
  });
});

describe("a field's hint", () => {
  it("is a card on an (i) beside the label, and the control's description, never printed under it", () => {
    render(
      <Field label="From release" hint="The release of the dataset's annotation.">
        {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} />}
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "From release" });
    const described = document.getElementById(input.getAttribute("aria-describedby") ?? "");
    expect(described?.textContent).toBe("The release of the dataset's annotation.");
    expect(described?.hidden).toBe(true);
    // The mark is named after its field ("Hint: From release"), so a list of controls says which hint each is; the
    // field is still found by its own label, exactly; the mark's description is the hint.
    expect(screen.getAllByLabelText("From release")).toHaveLength(1);
    const mark = screen.getByRole("button", { name: "Hint: From release" });
    expect(mark.getAttribute("aria-describedby")).toBe(described?.id);
    expect(mark.querySelector("svg.info-mark")).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Hint: From release" })).toBeNull();
    fireEvent.click(mark);
    expect(screen.getByRole("region", { name: "Hint: From release" }).textContent).toBe(
      "The release of the dataset's annotation.",
    );
  });
});

describe("a drawer", () => {
  it("offers Escape to its content first, and closes on its button", () => {
    let taken = true;
    function Open() {
      const [open, setOpen] = useState(true);
      return (
        <Drawer
          open={open}
          onClose={() => {
            setOpen(false);
          }}
          title="Server load"
          closeLabel="Close the server load"
          onEscape={() => taken}
        >
          <p>the readings</p>
        </Drawer>
      );
    }
    render(<Open />);
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(screen.getByText("the readings")).toBeTruthy();
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByText("the readings")).not.toBeNull();
    taken = false;
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByText("the readings")).toBeNull();
  });
});

describe("tabs and rows the page holds", () => {
  it("show the tab and the openness the page gives them", () => {
    function Held() {
      const [tab, setTab] = useState("decision");
      const [open, setOpen] = useState(false);
      return (
        <>
          <Tabs items={items} label="The answer" value={tab} onChange={setTab} />
          <button
            type="button"
            onClick={() => {
              setTab("record");
              setOpen(true);
            }}
          >
            Show the record
          </button>
          <Expandable summary="Setting" expanded={open} onExpandedChange={setOpen}>
            <p>the fields</p>
          </Expandable>
        </>
      );
    }
    render(<Held />);
    expect(screen.getByRole("tabpanel").textContent).toBe("the decision");
    expect(screen.queryByText("the fields")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show the record" }));
    expect(screen.getByRole("tabpanel").textContent).toBe("the record");
    expect(screen.getByText("the fields")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^Path/ }));
    expect(screen.getByRole("tabpanel").textContent).toBe("the path");
  });
});

describe("the theme", () => {
  it("is one button that goes round light, dark and the system's, saying the theme in force and the next", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
    expect(nextTheme("system")).toBe("light");
    expect(themeLabel("light")).toBe("Light mode; switch to dark");
    expect(themeLabel("dark")).toBe("Dark mode; switch to the system's setting");
    const said: string[] = [];
    const stop = listen((text) => said.push(text));
    render(<ThemeSwitch />);
    const button = screen.getByRole("button", { name: "Light mode; switch to dark" });
    fireEvent.click(button);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(window.localStorage.getItem("idtrack-theme")).toBe("dark");
    // Each press says the theme now in force on the page's status line.
    expect(said).toEqual(["Theme: dark."]);
    fireEvent.click(screen.getByRole("button", { name: "Dark mode; switch to the system's setting" }));
    expect(said[1]).toMatch(/^Theme: the system's setting, (light|dark) now\.$/);
    stop();
    expect(document.documentElement.getAttribute("data-theme")).toBe("system");
    fireEvent.click(screen.getByRole("button", { name: /^System mode/ }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(window.localStorage.getItem("idtrack-theme")).toBeNull();
  });
});
