// @vitest-environment jsdom
// v2's disclosure components behave as they promise (keyboard, screen readers, the address), and the theme button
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
import { Fold } from "../src/components/v2/fold";
import { Menu } from "../src/components/v2/Menu";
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

describe("a hint", () => {
  it("shows its note to the pointer and to the keyboard's focus, hides it when they leave; a press does nothing more", () => {
    vi.useFakeTimers();
    try {
      render(
        <>
          <HoverCard trigger="Term">the meaning</HoverCard>
          <p>elsewhere</p>
        </>,
      );
      const term = screen.getByText("Term");
      const wrapper = term.closest(".hovercard");
      if (!(wrapper instanceof HTMLElement)) throw new Error("no wrapper");
      const note = () => document.querySelector(".hint-note");
      // No button: a hint is no control of a press.
      expect(screen.queryByRole("button")).toBeNull();
      fireEvent.click(term);
      expect(note()).toBeNull();
      fireEvent.pointerEnter(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(note()?.textContent).toBe("the meaning");
      // A press while it shows changes nothing.
      fireEvent.click(term);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(note()).not.toBeNull();
      fireEvent.pointerLeave(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(note()).toBeNull();
      // The keyboard's focus shows it, Escape hides it.
      fireEvent.focus(term);
      expect(note()).not.toBeNull();
      fireEvent.keyDown(document, { key: "Escape" });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(note()).toBeNull();
      // A touch shows it, a touch elsewhere hides it.
      fireEvent.pointerDown(term, { pointerType: "touch" });
      expect(note()).not.toBeNull();
      fireEvent.pointerDown(screen.getByText("elsewhere"), { pointerType: "touch" });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(note()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps its note while the pointer moves from the term onto the note, and hides it when both are left", () => {
    vi.useFakeTimers();
    try {
      render(<HoverCard trigger="Term">the meaning</HoverCard>);
      const wrapper = screen.getByText("Term").closest(".hovercard");
      if (!wrapper) throw new Error("no hint");
      const note = () => document.querySelector<HTMLElement>(".hint-note");
      fireEvent.pointerEnter(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(300);
      });
      const shown = note();
      if (!shown) throw new Error("no note");
      // The note takes the pointer: it is not inert itself (only its words are).
      expect(shown.hasAttribute("inert")).toBe(false);
      expect(shown.closest("[inert]")).toBeNull();
      fireEvent.pointerLeave(wrapper, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      fireEvent.pointerEnter(shown, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(note()).not.toBeNull();
      // A press on the note changes nothing.
      fireEvent.pointerDown(shown, { pointerType: "mouse" });
      expect(note()).not.toBeNull();
      fireEvent.pointerLeave(shown, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(note()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is described by its note while it shows, and its note's words are inert: nothing in it is a control", () => {
    vi.useFakeTimers();
    try {
      render(
        <HoverCard trigger="Term">
          the meaning <a href="/x">a link</a>
        </HoverCard>,
      );
      const term = screen.getByText("Term");
      fireEvent.focus(term);
      const described = (term.getAttribute("aria-describedby") ?? "").split(" ")[0] ?? "";
      expect(document.getElementById(described)?.textContent).toContain("the meaning");
      expect(document.getElementById(described)?.getAttribute("role")).toBe("tooltip");
      const link = document.querySelector(".hint-note a");
      expect(link?.closest("[inert]")).not.toBeNull();
      expect(document.querySelector(".hint-note")?.closest("[inert]")).toBeNull();
      // Its inert words name it (a tooltip has a name).
      expect(document.querySelector(".hint-note")?.getAttribute("aria-label")).toBe("the meaning a link");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a menu", () => {
  it("opens on a press only: pointing opens nothing; a second press, Escape or a press outside closes it", () => {
    render(
      <>
        <Menu trigger="View">
          <button type="button">Fit</button>
        </Menu>
        <p>elsewhere</p>
      </>,
    );
    const trigger = screen.getByRole("button", { name: /View/ });
    expect(trigger.textContent).toContain("▾");
    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger, { detail: 1 });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger, { detail: 1 });
    fireEvent.pointerDown(screen.getByText("elsewhere"));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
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
    const mark = screen.getByRole("img", { name: "Hint: From release" });
    expect(mark.querySelector("svg.info-mark")).not.toBeNull();
    expect(document.querySelector(".hint-note")).toBeNull();
    fireEvent.focus(mark);
    expect(document.querySelector(".hint-note")?.textContent).toBe("The release of the dataset's annotation.");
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
