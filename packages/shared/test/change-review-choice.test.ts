import { describe, expect, it } from "vitest";
import { choiceText, mergeSteps, openedArtboard, openedMemberOf, progressOf, reviewResult, stepIsGroup, stepIsModified, stepIsSeen, stepKey, stepLabel, stepStatus, type ChangeReviewAnswer, type ChangeReviewChoice, type StepVariant } from "@redline/shared";

const person = (name: string) => ({ id: name, name, email: "", initials: name.slice(0, 2) });
const choice = (name: string, artboard: string, mine = false): ChangeReviewChoice => ({ id: `c-${name}`, artboard, person: person(name), at: "2026-11-13T10:00:00Z", mine });
const remark = (name: string): ChangeReviewAnswer => ({ id: `r-${name}`, kind: "remark", text: "B, but with the title of A", person: person(name), at: "2026-11-13T10:00:00Z", mine: false });
const variants: StepVariant[] = [
  { artboard: "a.html", label: "Sous le texte" },
  { artboard: "b.html", label: "Au-dessus du texte" },
  { artboard: "c.html", label: "Colonne de droite" },
];
const step = (id: string, own: { answers?: ChangeReviewAnswer[]; choices?: ChangeReviewChoice[] } = {}) => ({ id, variants, answers: own.answers ?? [], choices: own.choices ?? [], pins: [] });

describe("a choice step", () => {
  it("is seen as soon as a variant is chosen, and the choice counts as an OK for its status", () => {
    expect(stepStatus([], [], [])).toBe("unseen");
    expect(stepStatus([], [], [choice("Ana", "b.html")])).toBe("ok");
    expect(stepIsSeen(step("s1"))).toBe(false);
    expect(stepIsSeen(step("s1", { choices: [choice("Ana", "b.html")] }))).toBe(true);
  });

  it("is Remarque when someone wrote a remark, even with a choice", () => {
    expect(stepStatus([remark("Victor")], [], [choice("Ana", "b.html")])).toBe("remark");
    expect(stepIsSeen(step("s1", { answers: [remark("Victor")] }))).toBe(true);
  });

  it("counts in the progress once chosen", () => {
    const steps = [step("a", { choices: [choice("Ana", "a.html")] }), step("b")];

    expect(progressOf(steps, 1)).toEqual({ seen: 1, total: 2, segments: ["ok", "current"] });
  });

  it("is named by its title, else by its number of variants, and is not a group", () => {
    const named = { title: "Decisions block", pageTitle: "Meeting", artboardTitle: "A", others: [{}, {}], variants };
    expect(stepLabel(named)).toBe("Decisions block");
    expect(stepLabel({ ...named, title: undefined })).toBe("Choisir entre 3 variantes");
    expect(stepIsGroup(named)).toBe(false);
    expect(stepIsGroup({ others: [{}] })).toBe(true);
  });

  it("is identified by its set of variants, whatever their order, apart from a group of the same artboards", () => {
    const base = { pageId: "p", artboard: "a.html", others: [{ pageId: "p", artboard: "b.html" }] };

    const a = stepKey({ ...base, variants: [{ artboard: "a.html" }, { artboard: "b.html" }] });
    const reordered = stepKey({ ...base, variants: [{ artboard: "b.html" }, { artboard: "a.html" }] });

    expect(reordered).toBe(a);
    expect(stepKey(base)).not.toBe(a);
    expect(stepKey({ ...base, variants: [{ artboard: "a.html" }, { artboard: "c.html" }] })).not.toBe(a);
  });

  it("merges a redeclared set into the step that has its answers, with the new variants", () => {
    const existing = [{ id: "s1", pageId: "p", artboard: "a.html", others: [{ pageId: "p", artboard: "b.html" }], variants: [{ artboard: "a.html", label: "old" }, { artboard: "b.html", label: "old" }] }];
    const declared = [{ pageId: "p", artboard: "b.html", others: [{ pageId: "p", artboard: "a.html" }], variants: [{ artboard: "b.html", label: "new" }, { artboard: "a.html", label: "new" }] }];

    const merged = mergeSteps(existing, declared);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: "s1", artboard: "a.html", variants: [{ artboard: "b.html", label: "new" }, { artboard: "a.html", label: "new" }] });
  });

  it("finds the tab of an artboard and the artboard of a tab", () => {
    const shown = { artboard: "a.html", others: [{ artboard: "b.html" }, { artboard: "c.html" }] };

    expect(openedMemberOf(shown, "a.html")).toBeUndefined();
    expect(openedMemberOf(shown, "c.html")).toBe(1);
    expect(openedArtboard(shown, undefined)).toBe("a.html");
    expect(openedArtboard(shown, 0)).toBe("b.html");
  });

  it("says the choice as 'B · label', or every reviewer's choice when they disagree, ignoring outdated ones", () => {
    expect(choiceText({ variants, choices: [] })).toBeUndefined();
    expect(choiceText({ variants, choices: [choice("Victor", "c.html")] })).toBe("C · Colonne de droite");
    expect(choiceText({ variants, choices: [choice("Ana", "b.html", true), choice("Victor", "c.html")] })).toBe("B (toi), C (Victor)");
    expect(choiceText({ variants, choices: [{ ...choice("Ana", "b.html", true), outdated: true }, choice("Victor", "c.html")] })).toBe("C · Colonne de droite");
  });

  it("does not count an outdated choice: the step is Modifié, not seen", () => {
    const outdated = { ...choice("Ana", "b.html", true), outdated: true };

    expect(stepStatus([], [], [outdated])).toBe("unseen");
    expect(stepIsSeen(step("s1", { choices: [outdated] }))).toBe(false);
    expect(stepIsModified(step("s1", { choices: [outdated] }))).toBe(true);
    expect(stepIsModified(step("s1", { choices: [outdated, choice("Victor", "a.html")] }))).toBe(false);
    expect(progressOf([step("s1", { choices: [outdated] })], 0).segments).toEqual(["modified"]);
  });
});

describe("the result of a review with choice steps", () => {
  const input = (choices: ChangeReviewChoice[], answers: ChangeReviewAnswer[] = []) => ({
    requester: "Ana",
    finishedBy: "Ana",
    steps: [
      { id: "s1", label: "Decisions block", artboard: "a.html", variants, choices, answers },
      { id: "s2", label: "Other", artboard: "x.html", answers: [] as ChangeReviewAnswer[] },
    ],
  });

  it("lists each person's choice with its letter, label and file, and leaves the step out of the validated ones", () => {
    const result = reviewResult(input([choice("Ana", "b.html"), choice("Victor", "c.html")]));

    expect(result.validated).toEqual([]);
    expect(result.choices).toEqual([
      {
        stepId: "s1",
        label: "Decisions block",
        number: 1,
        chosen: [
          { by: "Ana", letter: "B", variantLabel: "Au-dessus du texte", artboard: "b.html" },
          { by: "Victor", letter: "C", variantLabel: "Colonne de droite", artboard: "c.html" },
        ],
      },
    ]);
    expect(result.notSeen.map((entry) => entry.stepId)).toEqual(["s2"]);
  });

  it("says nobody chose when the step was seen through a remark only, and lists an unseen step as not seen", () => {
    const remarked = reviewResult(input([], [remark("Ana")]));
    const unseen = reviewResult(input([]));

    expect(remarked.choices).toMatchObject([{ stepId: "s1", chosen: [] }]);
    expect(unseen.choices).toBeUndefined();
    expect(unseen.notSeen.map((entry) => entry.stepId)).toEqual(["s1", "s2"]);
  });

  it("reports a remark on the variant its author chose, without claiming the other variants, and on the step when they chose none", () => {
    const members = variants.map((variant) => ({ pageId: "p", artboard: variant.artboard, label: `Meeting · ${variant.artboard}` }));
    const withRemark = (choices: ChangeReviewChoice[]) => reviewResult({ ...input(choices, [{ ...remark("Ana"), person: person("Ana") }]), steps: [{ ...input(choices, [remark("Ana")]).steps[0]!, members }] });

    const chosen = withRemark([choice("Ana", "c.html")]).remarks[0]!;
    const none = withRemark([]).remarks[0]!;

    expect(chosen).toMatchObject({ artboard: "c.html", onLabel: "Meeting · c.html" });
    expect(chosen).not.toHaveProperty("alsoOn");
    expect(none).not.toHaveProperty("onLabel");
    expect(none).not.toHaveProperty("alsoOn");
  });
});
