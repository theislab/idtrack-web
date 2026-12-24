// @vitest-environment jsdom
// What stands under Convert's form before a question: the dial that says when an identifier was written, the example
// whose way it turns, what the other databases hold for its answer, and three identifiers of other kinds to try.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ConvertExample } from "../src/components/ways/ConvertExample";
import file from "../src/generated/examples.json";
import { examplesOf } from "../src/lib/examples";
import { lifeOfAnswer } from "../src/lib/life/model";
import { recordedAnswers } from "../src/lib/recordedAnswers";
import { readAt, replacedOf, scaleOf } from "../src/lib/ways/replaced";
import { readWritten, writtenWords } from "../src/lib/writtenAt";
import { description } from "./fixtures";

afterEach(cleanup);

const human = description("homo_sapiens");
const ORGANISMS = Object.keys(file.organisms) as (keyof typeof file.organisms)[];

/** An organism's example and its way, on a graph of its own content. */
async function exampleOf(organism: (typeof ORGANISMS)[number]) {
  const graph = { organism, content_digest: file.organisms[organism].checked_on };
  const { convert } = examplesOf(graph);
  const answer = convert && (await recordedAnswers(graph))?.answers[convert.example.key];
  const life = answer ? lifeOfAnswer(answer) : null;
  const replaced = life && replacedOf(life);
  if (!convert || !replaced) throw new Error(`no example of ${organism}`);
  return { convert, replaced };
}

describe("an ID that was replaced", () => {
  it("is the example of every organism: one ID after another, and what is said of the answer", async () => {
    for (const organism of ORGANISMS) {
      const { convert, replaced } = await exampleOf(organism);
      const { own, next, target, handed, called } = replaced;
      expect(own.gene, organism).toBe(convert.example.identifier);
      expect(next.gene, organism).not.toBe(own.gene);
      expect(convert.example.targets, organism).toEqual([target]);
      expect(target.startsWith(next.gene), organism).toBe(true);
      expect(called?.name, organism).toMatch(/\S/);
      // It can be read wherever the dial is turned to.
      expect(own.active[0]?.[0], organism).toBe(description(organism).releases[0]);
      // Ensembl's record hands over to an ID at a release that lists it, after the last of the ID before.
      const last = Math.max(...own.active.map(([, to]) => to));
      if (handed !== null) {
        expect(handed, organism).toBeGreaterThan(last);
        expect(next.active.some(([from, to]) => from <= handed && handed <= to)).toBe(true);
      }
      // A name begins where the ID is listed, and not twice in a row.
      for (const [i, { name, from }] of own.names.entries()) {
        expect(readAt(own.active, from), `${organism} ${name}`).toBe(from);
        expect(own.names[i - 1]?.name).not.toBe(name);
      }
    }
  });

  it("is none where the ID is still there, or where the answer is no single ID", async () => {
    const graph = { organism: "homo_sapiens", content_digest: file.organisms.homo_sapiens.checked_on };
    const answers = (await recordedAnswers(graph))?.answers ?? {};
    const drawn = Object.entries(answers).filter(([, answer]) => {
      const life = lifeOfAnswer(answer);
      return life && replacedOf(life);
    });
    expect(drawn.map(([key]) => key)).toContain(examplesOf(graph).convert?.example.key);
    for (const [key, answer] of drawn) expect(answer.candidates.filter((c) => c.best).length, key).toBe(1);
    expect(drawn.length).toBeLessThan(Object.keys(answers).length);
  });

  it("is read at the release it was written at, or at the last before it that lists it", () => {
    const active = [
      [50, 60],
      [70, 107],
    ] as const;
    for (const [written, read] of [
      [50, 50],
      [55, 55],
      [60, 60],
      [65, 60],
      [70, 70],
      [107, 107],
      [116, 107],
    ] as const)
      expect(readAt(active, written), String(written)).toBe(read);
  });

  it("stands on the scale of the dial: each release has its share, a run ends where the next begins", () => {
    const releases = [48, 49, 50, 51];
    const { begin, middle, end } = scaleOf(releases);
    expect(begin(48)).toBe(0);
    expect(end(51)).toBe(1);
    expect(middle(48)).toBeCloseTo(0.125);
    expect(end(49)).toBeCloseTo(begin(50));
  });
});

/** The example with a form's *Written at* over it. */
function Held({ shown, at = "" }: { shown: NonNullable<ReturnType<typeof examplesOf>["convert"]>; at?: string }) {
  const [value, turn] = useState(at);
  const graph = {
    organism: "homo_sapiens",
    bands: [],
    releases: human.releases,
    last: human.snapshot_release,
    dates: new Map(),
  };
  return (
    <>
      <output>{value}</output>
      <ConvertExample
        shown={shown}
        description={human}
        written={{ written: readWritten(value, graph), words: writtenWords(value, graph).words }}
        onTurn={(release) => {
          turn(String(release));
        }}
      />
    </>
  );
}

describe("the plate under Convert's form", () => {
  it("draws the way from the example's release at rest, and from the release the dial is turned to", async () => {
    const { convert } = await exampleOf("homo_sapiens");
    const { container } = render(<Held shown={convert} />);
    await waitFor(() => {
      expect(container.querySelector(".wd-answer")).not.toBeNull();
    });
    const { identifier, from_release: rest } = convert.example;
    const plate = screen.getByRole("region", { name: "An example" });
    const words = () => container.querySelector(".convert-example__words")?.textContent;
    const said = () => container.querySelector(".dial__idle")?.textContent;
    const link = () => new URL(screen.getByRole<HTMLAnchorElement>("link", { name: identifier }).href);
    expect(words()).toBe(`The example turns with it ${identifier} written at ${String(rest)}`);
    expect(link().searchParams.get("from")).toBe(String(rest));
    // Nothing was chosen: the dial says what the form says, and its post through the drawing is dashed as its knob is.
    expect(screen.getByRole("status").textContent).toBe("");
    expect(said()).toBe("not known: turn to its year");
    expect(container.querySelector(".wd-post")).toBeNull();
    expect(container.querySelector(".wd-post-idle")).not.toBeNull();
    // Turned to the last release, which has lost the ID: it is read at the last that lists it.
    const last = String(human.snapshot_release);
    fireEvent.change(within(plate).getByRole("slider", { name: "Written at" }), {
      target: { value: String(human.releases.length - 1) },
    });
    expect(screen.getByRole("status").textContent).toBe(last);
    expect(words()).toMatch(new RegExp(`written at ${last}, read at \\d+, its last$`));
    expect(link().searchParams.get("from")).toBe(last);
    expect(said()).toBeUndefined();
    expect(container.querySelector(".wd-post")).not.toBeNull();
    expect(container.querySelector(".wd-post-idle")).toBeNull();
    expect(container.querySelector(".wd-back")).not.toBeNull();
    // The answer is the same from every release.
    expect(container.querySelector(".wd-id--now")?.textContent).toBe(convert.example.targets[0]);
  });

  it("stands dashed at the last release of a range, which it says as the form does", async () => {
    const { convert } = await exampleOf("homo_sapiens");
    const { container } = render(<Held shown={convert} at="74-75" />);
    expect(container.querySelector(".dial__idle")?.textContent).toBe("releases 74 to 75");
    expect(container.querySelector(".convert-example__words")?.textContent).toMatch(/written at 75$/);
    expect(screen.getByRole<HTMLInputElement>("slider").value).toBe(String(human.releases.indexOf(75)));
  });

  it("says what the other databases hold for the answer, and offers three of other kinds and the two hard cases", async () => {
    const { convert } = await exampleOf("homo_sapiens");
    const { container } = render(<Held shown={convert} at="75" />);
    const terms = [...container.querySelectorAll("dt")].map((term) => term.textContent);
    expect(terms).toEqual(convert.beside.map(({ label }) => label));
    for (const [i, { id, more }] of convert.beside.entries())
      expect(container.querySelectorAll("dd")[i]?.textContent).toBe(more ? `${id} and ${String(more)} more` : id);
    expect(convert.toTry).toHaveLength(5);
    for (const one of convert.toTry) {
      const { searchParams } = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: one.identifier }).href);
      expect(searchParams.get("id")).toBe(one.identifier);
      // Each is asked as it was checked, not at the release the dial says.
      expect(searchParams.get("from")).toBe(one.from_release === null ? null : String(one.from_release));
    }
  });
});
