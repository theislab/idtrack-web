// @vitest-environment jsdom
// How a refusal of the server is said in the place of what was asked.
import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client";
import { ErrorPanel } from "../src/components/ErrorPanel";
import { Refusal } from "../src/components/refusalPart";

// The words of a refusal are a part of their own, here already.
beforeAll(() => Refusal.preload());

describe("a refusal of the server", () => {
  it("has the server as its subject, whatever the number of what it refused", () => {
    const error = new ApiError(
      500,
      { code: "internal_error", message: "x", argument: null, allowed: null, details: null, request_id: "r" },
      null,
    );
    render(<ErrorPanel error={error} context="The names" level={2} />);
    expect(document.body.textContent).toContain("The server refused the names.");
    expect(document.body.textContent).not.toContain("was refused");
  });
});
