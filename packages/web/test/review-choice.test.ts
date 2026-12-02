import { describe, expect, it } from "vitest";
import type { ChangeReviewStep } from "@redline/shared";
import { shownStep, stepStateText } from "../src/reviewView.js";

const member = (artboard: string) => ({ pageId: "p", artboard, pageTitle: "Meeting", artboardTitle: artboard.toUpperCase(), baselineVersionId: `v-${artboard}`, baselineAt: "2026-11-13T10:00:00Z", isNew: false });
const variants = [
  { artboard: "a.html", label: "Sous le texte" },
  { artboard: "b.html", label: "Au-dessus du texte" },
];
const choiceStep = {
  id: "s1",
  pageId: "p",
  artboard: "a.html",
  pageTitle: "Meeting",
  artboardTitle: "A",
  baselineVersionId: "v-a.html",
  baselineAt: "2026-11-13T10:00:00Z",
  isNew: true,
  tweaks: { dense: true },
  others: [member("b.html")],
  variants,
  answers: [],
  choices: [],
  pins: [],
} as unknown as ChangeReviewStep;

describe("shownStep on a choice step", () => {
  it("shows each variant without an Avant version, whichever tab is open", () => {
    for (const opened of [undefined, 0]) {
      const shown = shownStep(choiceStep, opened);

      expect(shown.baselineVersionId).toBeUndefined();
      expect(shown.baselineAt).toBeUndefined();
      expect(shown.isNew).toBeUndefined();
    }
  });

  it("gives the step's tweaks to every variant and the artboard of the tab", () => {
    expect(shownStep(choiceStep, undefined)).toMatchObject({ artboard: "a.html", tweaks: { dense: true } });
    expect(shownStep(choiceStep, 0)).toMatchObject({ id: "s1#0", artboard: "b.html", tweaks: { dense: true } });
  });
});

describe("stepStateText", () => {
  it("says the choice in the menu once a variant is chosen, else the usual state", () => {
    expect(stepStateText(choiceStep)).toBe("Non vu");
    expect(stepStateText({ ...choiceStep, choices: [{ id: "c", artboard: "b.html", at: "", mine: true }] })).toBe("Choix : B · Au-dessus du texte");
  });
});
