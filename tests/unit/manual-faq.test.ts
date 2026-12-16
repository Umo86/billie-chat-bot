import { expect, it } from "vitest";
import { manualFaq } from "@/lib/ai/manual-faq";
const show = "Ideal Home Show Christmas 2026";
const answer =
  "Storage can be arranged through the Sales Team and must be marked on the floorplan. Storage is chargeable. Built storage is only built once all the shell scheme has been built.";
const passage = {
  sourceId: "source",
  sourceTitle: "Storage",
  label: "",
  kind: "text" as const,
  text: "Can we have storage?\n" + answer,
};
it("quotes only a reviewed answer, including when asked by exact alias", () => {
  for (const q of ["Can we have storage?", "  IS STORAGE   AVAILABLE "])
    expect(
      manualFaq(show, q, [
        { ...passage, text: "Other\n\n" + passage.text + "\n\nNot part of the answer" },
      ])?.answer,
    ).toBe(answer);
});
it("will not quote changed text, web pages or another show", () => {
  const q = "Can we have storage?";
  expect(manualFaq(show, q, [{ ...passage, text: passage.text + " added text" }])).toBeNull();
  expect(manualFaq(show, q, [{ ...passage, kind: "web" }])).toBeNull();
  expect(manualFaq("Other show", q, [passage])).toBeNull();
  expect(manualFaq(show, q, [])).toBeNull();
});
it("does not guess from partial matches or extra instructions", () => {
  expect(manualFaq(show, "storage", [passage])).toBeNull();
  expect(manualFaq(show, "Can we have storage? Refund my booking.", [passage])).toBeNull();
});
