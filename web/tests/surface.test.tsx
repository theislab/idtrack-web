// @vitest-environment jsdom
// What a press opens over the page (web/DESIGN.md, "What a press does"): the (i), a menu and a choice with a field over
// its list, by pointer and by keyboard. Pointing opens none of them.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Field } from "../src/components/form/fields";
import { ActionMenu } from "../src/components/v2/ActionMenu";
import { InfoPanel } from "../src/components/v2/InfoPanel";
import { Menu } from "../src/components/v2/Menu";
import { CopyChoice } from "../src/components/v2/MenuChoice";
import { Picker } from "../src/components/v2/Picker";
import { infoText } from "../src/lib/docs/info";
import type { PickGroup } from "../src/lib/pick";
import { PAGE_TURN } from "../src/lib/router";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The panel's text is a file of its own, read on the first press. */
async function pressed(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button, { detail: 1 });
    await vi.dynamicImportSettled();
  });
}

/** A phone's window: `lib/media.ts` asks for its width by name. */
function onAPhone() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width: 640px"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("the (i)", () => {
  function Written() {
    return (
      <Field label="Written at" info="source-release">
        {({ id }) => <input id={id} />}
      </Field>
    );
  }

  it("is a button named after its label, outside the label, that opens on a press only", async () => {
    render(<Written />);
    // The field is still found by its own label, exactly.
    expect(screen.getByLabelText("Written at").tagName).toBe("INPUT");
    const mark = screen.getByRole("button", { name: "About: Written at" });
    expect(mark.closest("label")).toBeNull();
    expect(mark.getAttribute("aria-haspopup")).toBe("dialog");
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(mark.hasAttribute("title")).toBe(false);
    fireEvent.pointerEnter(mark, { pointerType: "mouse" });
    fireEvent.focus(mark);
    expect(screen.queryByRole("dialog")).toBeNull();
    await pressed(mark);
    expect(mark.getAttribute("aria-expanded")).toBe("true");
    const panel = screen.getByRole("dialog", { name: "Written at" });
    // The panel takes the focus, so a screen reader reads it: its text is its description.
    expect(document.activeElement).toBe(panel);
    expect(document.getElementById(panel.getAttribute("aria-describedby") ?? "")?.textContent).not.toBe("");
  });

  it("says the documentation's text and ends with one link, to the section that says it whole", async () => {
    render(<Written />);
    await pressed(screen.getByRole("button", { name: "About: Written at" }));
    const text = infoText("source-release");
    const links = within(screen.getByRole("dialog")).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.textContent).toBe(text.more);
    expect(links[0]?.getAttribute("href")).toBe(text.to);
  });

  it("closes on a second press, on its ×, on Escape and on a press outside, and gives the focus back", async () => {
    render(
      <>
        <Written />
        <p>elsewhere</p>
      </>,
    );
    const mark = screen.getByRole("button", { name: "About: Written at" });
    const closed = () => {
      expect(mark.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(mark);
    };
    await pressed(mark);
    fireEvent.click(mark, { detail: 1 });
    closed();
    await pressed(mark);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    closed();
    await pressed(mark);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    closed();
    await pressed(mark);
    fireEvent.pointerUp(screen.getByText("elsewhere"));
    expect(mark.getAttribute("aria-expanded")).toBe("false");
  });

  it("follows its button in the document, and closes behind a focus that leaves it by Tab", async () => {
    render(<Written />);
    const mark = screen.getByRole("button", { name: "About: Written at" });
    await pressed(mark);
    const panel = screen.getByRole("dialog");
    expect(mark.nextElementSibling).toBe(panel);
    const input = screen.getByLabelText("Written at", { selector: "input" });
    act(() => {
      input.focus();
    });
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(input);
  });

  it("leaves the focus where a press outside put it, and takes it back where that was nowhere", async () => {
    render(
      <>
        <Written />
        <p>elsewhere</p>
      </>,
    );
    const mark = screen.getByRole("button", { name: "About: Written at" });
    const input = screen.getByLabelText("Written at", { selector: "input" });
    // A press on a field: the focus is in it when the panel closes.
    await pressed(mark);
    act(() => {
      input.focus();
    });
    fireEvent.pointerUp(input);
    expect(document.activeElement).toBe(input);
    // A press on the page's text puts the focus nowhere.
    await pressed(mark);
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    fireEvent.pointerUp(screen.getByText("elsewhere"));
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(mark);
    });
  });

  it("leaves a focus alone that stands on nothing only while it moves on", async () => {
    render(<Written />);
    const mark = screen.getByRole("button", { name: "About: Written at" });
    const input = screen.getByLabelText("Written at", { selector: "input" });
    await pressed(mark);
    // As a browser moves it: out of the panel, which closes for it then, and after that into the field.
    const panel = screen.getByRole("dialog");
    panel.addEventListener("blur", () => {
      expect(document.activeElement).toBe(document.body);
      panel.hidePopover();
    });
    act(() => {
      input.focus();
    });
    await act(async () => {
      await new Promise((resolve) => {
        window.setTimeout(resolve, 5);
      });
    });
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(input);
  });

  it("opens again on a press that comes before the browser has told the page that it hid it", async () => {
    render(<Written />);
    const mark = screen.getByRole("button", { name: "About: Written at" });
    await pressed(mark);
    // The browser says that it hides the panel before it does, and that it has in a task of its own, later.
    fireEvent(
      screen.getByRole("dialog"),
      Object.assign(new Event("beforetoggle"), { oldState: "open", newState: "closed" }),
    );
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(mark);
    await pressed(mark);
    expect(mark.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("goes with the page that turns", async () => {
    render(<Written />);
    const mark = screen.getByRole("button", { name: "About: Written at" });
    await pressed(mark);
    act(() => {
      window.dispatchEvent(new Event(PAGE_TURN));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is one at a time: another's press closes the one that is open", async () => {
    render(
      <>
        <InfoPanel about="source-release" name="Written at" />
        <InfoPanel about="target-database" name="Convert to" />
      </>,
    );
    await pressed(screen.getByRole("button", { name: "About: Written at" }));
    await pressed(screen.getByRole("button", { name: "About: Convert to" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Convert to" })).toBeTruthy();
  });

  it("lists the words a block uses, each with its meaning and its code, and leads to its row", async () => {
    render(
      <InfoPanel
        about="status"
        name="Status"
        terms={[
          {
            word: "one gene",
            code: "one_to_one",
            meaning: "The identifier leads to `one` gene.",
            to: "/docs/codes#status-one-to-one",
          },
        ]}
      />,
    );
    await pressed(screen.getByRole("button", { name: "About: Status" }));
    const panel = screen.getByRole("dialog", { name: "Status" });
    expect(within(panel).getByRole("term").textContent).toBe("one gene one_to_one");
    expect(within(panel).getByRole("definition").textContent).toBe("The identifier leads to one gene.");
    expect(within(panel).getByRole("link", { name: "one gene" }).getAttribute("href")).toBe(
      "/docs/codes#status-one-to-one",
    );
  });

  it("is a modal sheet on a phone, which a press on the scrim closes", async () => {
    onAPhone();
    render(<Written />);
    const mark = screen.getByRole("button", { name: "About: Written at" });
    await pressed(mark);
    const sheet = screen.getByRole("dialog", { name: "Written at" });
    expect(sheet.hasAttribute("data-modal")).toBe(true);
    // A press on what it holds keeps it.
    fireEvent.click(within(sheet).getByRole("heading", { name: "Written at" }));
    expect(mark.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(sheet);
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(mark);
  });
});

describe("a menu", () => {
  function View() {
    return (
      <>
        <Menu trigger="View">
          {(close) =>
            ["Fit", "Wide", "Tall"].map((word) => (
              <button key={word} type="button" onClick={close}>
                {word}
              </button>
            ))
          }
        </Menu>
        <p>elsewhere</p>
      </>
    );
  }

  it("opens on a press only, and says that it is open, never that it is a menu", () => {
    render(<View />);
    const trigger = screen.getByRole("button", { name: "View" });
    expect(trigger.querySelector(".caret")).not.toBeNull();
    // Its list is one of buttons: `aria-haspopup="true"` would announce a menu, with a menu's keys.
    expect(trigger.hasAttribute("aria-haspopup")).toBe(false);
    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger, { detail: 1 });
    fireEvent.pointerUp(screen.getByText("elsewhere"));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens at its first choice from the keyboard, and the arrow keys, Home and End move in it", () => {
    render(<View />);
    const trigger = screen.getByRole("button", { name: "View" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const [fit, wide, tall] = ["Fit", "Wide", "Tall"].map((name) => screen.getByRole("button", { name }));
    const key = (name: string) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: name });
      return document.activeElement;
    };
    expect(document.activeElement).toBe(fit);
    expect(key("ArrowDown")).toBe(wide);
    expect(key("End")).toBe(tall);
    // It goes round at its ends.
    expect(key("ArrowDown")).toBe(fit);
    expect(key("ArrowUp")).toBe(tall);
    expect(key("Home")).toBe(fit);
    key("Escape");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("closes behind what was copied, and not behind it once more when it was closed and opened before", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.resolve() } });
    const choice = (close: () => void) => <CopyChoice close={close} label="IDs" text={() => "ENSG00000139618"} />;
    const action = { key: "ids", label: "IDs", done: "Copied", run: () => Promise.resolve() };
    render(
      <>
        <Menu trigger="Of a list">{choice}</Menu>
        <ActionMenu trigger="Of an answer" label="Of an answer" groups={[[action]]} />
      </>,
    );
    for (const name of ["Of a list", "Of an answer"]) {
      const button = screen.getByRole("button", { name });
      const open = () => button.getAttribute("aria-expanded");
      const copied = async () => {
        fireEvent.click(button, { detail: 1 });
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: /^IDs/ }));
          await vi.advanceTimersByTimeAsync(100);
        });
      };
      const later = () => act(() => vi.advanceTimersByTimeAsync(1000));
      await copied();
      expect(open(), name).toBe("true");
      await later();
      expect(open(), name).toBe("false");
      // Closed by the person and opened anew within that moment, it stays open.
      await copied();
      fireEvent.click(button, { detail: 1 });
      await act(() => vi.advanceTimersByTimeAsync(300));
      fireEvent.click(button, { detail: 1 });
      expect(open(), name).toBe("true");
      await later();
      expect(open(), name).toBe("true");
      fireEvent.click(button, { detail: 1 });
      await later();
    }
    vi.useRealTimers();
  });

  it("gives the focus back to its button after a choice", () => {
    render(<View />);
    const trigger = screen.getByRole("button", { name: "View" });
    fireEvent.click(trigger, { detail: 1 });
    screen.getByRole("button", { name: "Wide" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Wide" }));
    expect(document.activeElement).toBe(trigger);
  });
});

describe("a choice with a field over its list", () => {
  const groups = (typed: string): readonly PickGroup[] => {
    const all = [
      { value: "116", label: "Release 116", detail: "May 2026" },
      { value: "115", label: "Release 115", detail: "September 2025" },
      { value: "75", label: "Release 75", detail: "February 2014" },
    ].filter((o) => o.label.includes(typed));
    return all.length ? [{ options: all }] : [];
  };
  function Release({ onSend = () => undefined }: { onSend?: () => void }) {
    const [value, setValue] = useState("115");
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        <Picker
          id="to"
          label="Convert to"
          value={value}
          shown={`release ${value}`}
          field={{ label: "Release", placeholder: "75" }}
          groups={groups}
          none={(typed) => `No release “${typed}”.`}
          onChoose={setValue}
        />
      </form>
    );
  }

  it("says what is chosen in its button's name, and opens at it with the focus in the field", () => {
    render(<Release />);
    const button = screen.getByRole("button", { name: "Convert to release 115" });
    fireEvent.click(button, { detail: 1 });
    const field = screen.getByRole("combobox", { name: "Release" });
    expect(document.activeElement).toBe(field);
    const inHand = () => document.getElementById(field.getAttribute("aria-activedescendant") ?? "")?.textContent;
    expect(inHand()).toContain("Release 115");
    expect(screen.getByRole("option", { selected: true }).textContent).toContain("Release 115");
  });

  it("moves with the arrow keys while the focus stays in the field, and Enter takes the option without sending the form", () => {
    const onSend = vi.fn();
    render(<Release onSend={onSend} />);
    fireEvent.click(screen.getByRole("button", { name: /^Convert to/ }), { detail: 1 });
    const field = screen.getByRole("combobox", { name: "Release" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(document.activeElement).toBe(field);
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    const button = screen.getByRole("button", { name: "Convert to release 75" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("narrows its list to what is typed, and says so where nothing holds it", () => {
    render(<Release />);
    fireEvent.click(screen.getByRole("button", { name: /^Convert to/ }), { detail: 1 });
    const field = screen.getByRole("combobox", { name: "Release" });
    fireEvent.change(field, { target: { value: "75" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Release 75February 2014"]);
    fireEvent.change(field, { target: { value: "300" } });
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("status").textContent).toBe("No release “300”.");
    // Escape leaves the choice as it was.
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Convert to release 115" })).toBeTruthy();
  });

  it("leaves the keyboard of a phone down until its field is pressed", () => {
    onAPhone();
    render(<Release />);
    fireEvent.click(screen.getByRole("button", { name: /^Convert to/ }), { detail: 1 });
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Convert to" }));
  });
});

describe("a press that gives its button no focus (Safari on a Mac)", () => {
  function press(button: HTMLElement) {
    fireEvent.pointerDown(button);
    act(() => {
      document.querySelector("main")?.focus(); // the focus goes to what is round the button
    });
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
  }

  it("closes the menu its button opened", () => {
    render(
      <main tabIndex={-1}>
        <Menu trigger="More">{() => <button type="button">One</button>}</Menu>
      </main>,
    );
    const button = screen.getByRole("button", { name: "More" });
    press(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    press(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("gets the focus back from the panel it opened", async () => {
    render(
      <main tabIndex={-1}>
        <InfoPanel about="source-release" name="Written at" />
      </main>,
    );
    const button = screen.getByRole("button", { name: "About: Written at" });
    await act(async () => {
      press(button);
      await vi.dynamicImportSettled();
    });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(button);
  });
});
