import { expect, it } from "vitest";
import { planFootnote } from "../src/footnotes";

function insert(body: string, start: number, end = start) {
  const { replacement, caret } = planFootnote(body, start, end);
  const change = replacement!;
  const result =
    body.slice(0, change.start) + change.text + body.slice(change.end);
  expect(caret).toBe(result.length);
  return result;
}

it("keeps selected text and reserves labels from calls and definitions", () => {
  const rest = "です。[^1]\n\n[^3]: Note\n";
  expect(insert("これは本文" + rest, 3, 5)).toBe(
    "これは本文[^2]" + rest + "\n[^2]: "
  );
});

it.each(["", "\n", "\n\n"])(
  "separates the definition with suffix %j",
  suffix => {
    expect(insert("Text" + suffix, 4)).toBe("Text[^1]\n\n[^1]: ");
  }
);

it("finds the existing definition or adds just the missing definition", () => {
  const body = "A[^Ref]\n\n[^ref]: Note\n";
  expect(planFootnote(body, 2, 2)).toEqual({ caret: body.length - 1 });
  expect(planFootnote(body, 1, 7)).toEqual({ caret: body.length - 1 });
  expect(insert("Text[^出典]", 7)).toBe("Text[^出典]\n\n[^出典]: ");
});
