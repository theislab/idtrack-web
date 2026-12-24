// @vitest-environment jsdom
// The question kept for Back (lib/typedQuestion.ts): the home's and Convert's form are one, an edit over an answer is
// another, and the choices belong to an organism.
import { beforeEach, describe, expect, it } from "vitest";
import { plainConversion } from "../src/lib/convertParameters";
import {
  fieldsOf,
  keepAsked,
  keepFields,
  keepIdentifier,
  questionOf,
  typedFields,
  typedIdentifier,
} from "../src/lib/typedQuestion";

const at84 = { ...plainConversion("SEPT2"), fromRelease: 84, finalDatabase: "HGNC Symbol" };
const plain = fieldsOf(plainConversion(""));

describe("the question asked last", () => {
  beforeEach(() => {
    keepAsked("homo_sapiens", plainConversion(""));
  });

  it("stands in the form again, in the organism it was asked of", () => {
    keepAsked("homo_sapiens", at84);
    expect(typedIdentifier()).toBe("SEPT2");
    expect(questionOf(typedIdentifier(), typedFields("homo_sapiens"))).toEqual(at84);
    expect(typedFields("mus_musculus")).toEqual(plain);
  });

  it("is not changed by what is typed over an answer and not sent, and is by what is asked there", () => {
    keepAsked("homo_sapiens", at84);
    keepIdentifier("INS", at84);
    keepFields("homo_sapiens", { ...fieldsOf(at84), toRelease: "100" }, at84);
    expect([typedIdentifier(at84), typedFields("homo_sapiens", at84).toRelease]).toEqual(["INS", "100"]);
    expect(typedIdentifier()).toBe("SEPT2");
    // Another answer's form begins with its own question.
    expect(typedIdentifier(plainConversion("TP53"))).toBe("TP53");
    keepAsked("homo_sapiens", { ...at84, identifier: "INS", toRelease: 100 }, at84);
    expect([typedIdentifier(), typedFields("homo_sapiens").toRelease]).toEqual(["INS", "100"]);
    expect([typedIdentifier(at84), typedFields("homo_sapiens", at84).toRelease]).toEqual(["SEPT2", ""]);
  });
});
