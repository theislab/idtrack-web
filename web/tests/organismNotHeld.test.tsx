// @vitest-environment jsdom
// An address that names an organism the server does not hold (lib/notHeld.ts, components/OrganismNotHeld.tsx): said on
// every page in the same words, with nothing looked up in another organism's data.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrganismNotHeld } from "../src/components/OrganismNotHeld";
import { forgetAnswers } from "../src/api/client";
import { notHeldTitle, organismMeant } from "../src/lib/notHeld";
import { OrganismsProvider, useOrganisms } from "../src/lib/organisms";
import { description } from "./fixtures";

describe("the title", () => {
  it("names an organism IDTrack knows by its common name, and any other as it was given", () => {
    expect(notHeldTitle("mus_musculus")).toBe("This site has no mouse data.");
    expect(notHeldTitle("Mouse")).toBe("This site has no mouse data.");
    expect(notHeldTitle("Danio rerio")).toBe("This site has no zebrafish data.");
    expect(notHeldTitle("unicorn")).toBe("No organism is called unicorn here.");
  });

  it("never repeats text that is no name", () => {
    expect(notHeldTitle("Your account is locked. Call us")).toBe("The address names no organism of this site.");
    expect(organismMeant("")).toBeNull();
  });
});

describe("the page", () => {
  const asked: string[] = [];
  beforeEach(() => {
    forgetAnswers();
    asked.length = 0;
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const { pathname } = new URL(input instanceof Request ? input.url : input.toString(), "http://page.test");
      asked.push(pathname);
      const body = JSON.stringify({ organisms: [description("homo_sapiens"), description("sus_scrofa")] });
      return pathname.endsWith("/organisms")
        ? Promise.resolve(new Response(body, { headers: { "content-type": "application/json" } }))
        : new Promise<Response>(() => undefined);
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.title = "";
  });

  /** The page as the site's frame draws it: where the address names an organism that is not held. */
  function Shown() {
    const { unknownRequested } = useOrganisms();
    return unknownRequested === null ? null : <OrganismNotHeld asked={unknownRequested} />;
  }
  async function open(address: string) {
    window.history.replaceState(null, "", address);
    const { container } = render(
      <OrganismsProvider>
        <Shown />
      </OrganismsProvider>,
    );
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeTruthy());
    const links = [...container.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
    return { said: container.querySelector(".lede")?.textContent, links };
  }

  it("asks nothing of other data, keeps the address and offers the same question there, once pressed", async () => {
    const { said, links } = await open("/convert?organism=mus_musculus&id=Trp53&from=75&graph=abc");
    expect(said).toBe("The link asks for Trp53. The human data can only answer with a human gene.");
    expect(links).toEqual([
      ["Look up Trp53 in the human data", "/convert?organism=homo_sapiens&id=Trp53&from=75"],
      ["pig", "/convert?organism=sus_scrofa&id=Trp53&from=75"],
    ]);
    expect(window.location.search).toContain("organism=mus_musculus");
    expect(asked.filter((path) => path.endsWith("/convert"))).toEqual([]);
  });

  it("looks up no ID that says it is of another organism", async () => {
    const { said, links } = await open("/convert?organism=mus_musculus&id=ENSMUSG00000059552");
    expect(said).toBe("The link asks for ENSMUSG00000059552. The human data has no such ID.");
    expect(links[0]).toEqual(["Go on with the human data", "/convert?organism=homo_sapiens"]);
  });

  it("stands for a page of one graph, one gene and a list as well", async () => {
    expect((await open("/organisms/unicorn")).links[0]?.[1]).toBe("/organisms/homo_sapiens");
    cleanup();
    expect((await open("/organisms/mus_musculus/genes/ENSMUSG00000059552")).links[0]?.[1]).toBe(
      "/organisms/homo_sapiens",
    );
    cleanup();
    expect((await open("/organisms/mus_musculus/genes/ENSG00000141510")).links[0]).toEqual([
      "Look up ENSG00000141510 in the human data",
      "/organisms/homo_sapiens/genes/ENSG00000141510",
    ]);
    cleanup();
    expect(await open("/batch?organism=unicorn")).toMatchObject({ said: "This site has human data." });
  });
});
