import { afterEach, describe, expect, it } from "vitest";
import type { ChangeReview, Page, Thread } from "@redline/shared";
import { FakeEngine, startSeam2, type Seam2 } from "./support/seam2.js";
import { openTerminal, type Terminal } from "./support/terminal.js";

const NAMES = ["a.html", "b.html", "c.html", "d.html", "e.html"];
const FILES = {
  ...Object.fromEntries(NAMES.map((name) => [name, `<!doctype html><h1>${name}</h1>`])),
  "manifest.json": JSON.stringify({ artboards: NAMES.map((file, index) => ({ file, title: file.replace(".html", "").toUpperCase(), x: index * 1300, y: 0, width: 1200, height: 800 })) }),
};

let seam: Seam2 | undefined;
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  await seam?.stop();
  seam = undefined;
});

const idOf = (answer: string) => /#\/reviews\/([0-9a-f-]{36})/.exec(answer)![1]!;
const send = (method: string, path: string, body?: unknown) =>
  fetch(`${seam!.server.url}${path}`, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
const reviewOf = async (id: string) => (await (await seam!.server.get(`/api/change-reviews/${id}`)).json()) as ChangeReview;
const threadsOf = async (pageId: string) => (await (await seam!.server.get(`/api/pages/${pageId}/threads`)).json()) as Thread[];
const texts = { changed: "Three places for the block", lookAt: "Where it sits", question: "Which variant do you keep?" };
const variants = (...files: string[]) => files.map((artboard, index) => ({ artboard, label: ["Sous le texte", "Au-dessus du texte", "Colonne de droite", "En bandeau"][index] ?? artboard }));

async function start(): Promise<{ terminal: Terminal; page: Page }> {
  seam = await startSeam2(new FakeEngine(() => []));
  const page = await seam.createPage(FILES, "Meeting");
  return { terminal: await openTerminal(seam, stops, "MacBook-Pro"), page };
}

/** A review with one choice step over a, b and c. */
async function startChoice() {
  const { terminal, page } = await start();
  const reviewId = idOf(await terminal.call("request_review", { steps: [{ pageId: page.id, title: "Decisions block", variants: variants("a.html", "b.html", "c.html"), ...texts }] }));
  const step = (await reviewOf(reviewId)).steps[0]!;
  return { terminal, page, reviewId, stepId: step.id };
}
const choicePath = (reviewId: string, stepId: string) => `/api/change-reviews/${reviewId}/steps/${stepId}/choice`;

describe("declaring a choice step", () => {
  it("is one step whose first variant is the example and the others sit beside it, with the labels in declaration order", async () => {
    const { reviewId } = await startChoice();

    const review = await reviewOf(reviewId);

    expect(review.steps).toHaveLength(1);
    expect(review.steps[0]).toMatchObject({
      title: "Decisions block",
      artboard: "a.html",
      others: [{ artboard: "b.html" }, { artboard: "c.html" }],
      variants: [
        { artboard: "a.html", label: "Sous le texte" },
        { artboard: "b.html", label: "Au-dessus du texte" },
        { artboard: "c.html", label: "Colonne de droite" },
      ],
      choices: [],
    });
  });

  it("accepts 2 and 4 variants, and keeps tweaks and targets for every variant", async () => {
    const { terminal, page } = await start();

    const two = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: variants("a.html", "b.html"), targets: ["h1"], ...texts }] });
    const four = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: variants("a.html", "b.html", "c.html", "d.html"), ...texts }] });

    const review = await reviewOf(idOf(four));
    expect(two).toMatch(/Review declared/);
    expect(review.steps.map((step) => step.variants?.length)).toEqual([2, 4]);
    expect(review.steps[0]!.targets).toEqual(["h1"]);
  });

  it.each([
    ["fewer than 2 variants", (page: Page) => ({ pageId: page.id, variants: variants("a.html") }), /2 to 4 variants \(1 given\)/],
    ["more than 4 variants", (page: Page) => ({ pageId: page.id, variants: variants(...NAMES) }), /2 to 4 variants \(5 given\)/],
    ["a duplicate artboard", (page: Page) => ({ pageId: page.id, variants: variants("a.html", "a.html") }), /different artboard, a\.html is listed twice/],
    ["an unknown artboard", (page: Page) => ({ pageId: page.id, variants: variants("a.html", "nope.html") }), /nope\.html/],
    ["an artboard next to the variants", (page: Page) => ({ pageId: page.id, artboard: "a.html", variants: variants("a.html", "b.html") }), /cannot be mixed with artboard, others or canvasElements/],
    ["others next to the variants", (page: Page) => ({ pageId: page.id, others: [{ pageId: page.id, artboard: "c.html" }], variants: variants("a.html", "b.html") }), /cannot be mixed/],
    ["canvasElements next to the variants", (page: Page) => ({ pageId: page.id, canvasElements: ["note"], variants: variants("a.html", "b.html") }), /cannot be mixed/],
    ["a variant without label", (page: Page) => ({ pageId: page.id, variants: [{ artboard: "a.html", label: "" }, { artboard: "b.html", label: "B" }] }), /each variant needs an artboard and a short label/],
  ])("refuses %s and creates no review", async (_name, step, reason) => {
    const { terminal, page } = await start();

    const answer = await terminal.call("request_review", { steps: [{ ...step(page), ...texts }] });

    expect(answer).toMatch(reason);
    expect(answer).not.toMatch(/Review declared/);
  });

  it("merges a redeclared set of variants into the same step (new labels and texts, answers kept) and makes another set another step", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });

    const merged = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: [{ artboard: "c.html", label: "Droite" }, { artboard: "b.html", label: "Dessus" }, { artboard: "a.html", label: "Dessous" }], ...texts, question: "Which one now?" }] });
    const other = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: variants("a.html", "d.html"), ...texts }] });

    const review = await reviewOf(reviewId);
    expect(merged).toMatch(/Review updated/);
    expect(other).toMatch(/Review updated/);
    expect(review.steps).toHaveLength(2);
    const step = review.steps.find((entry) => entry.id === stepId)!;
    expect(step).toMatchObject({ question: "Which one now?", choices: [{ artboard: "b.html", mine: true }] });
    expect(step.variants!.map((variant) => variant.label)).toEqual(["Droite", "Dessus", "Dessous"]);
  });
});

describe("choosing a variant", () => {
  it("records the choice, replaces it when another variant is chosen, and takes it back", async () => {
    const { reviewId, stepId } = await startChoice();

    expect((await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" })).status).toBe(200);
    expect((await reviewOf(reviewId)).steps[0]!.choices).toMatchObject([{ artboard: "b.html", mine: true }]);
    await send("PUT", choicePath(reviewId, stepId), { artboard: "c.html" });
    expect((await reviewOf(reviewId)).steps[0]!.choices).toMatchObject([{ artboard: "c.html" }]);
    expect((await send("DELETE", choicePath(reviewId, stepId))).status).toBe(200);

    expect((await reviewOf(reviewId)).steps[0]!.choices).toEqual([]);
  });

  it("refuses an artboard that is not a variant, a choice on a step without variants, and an OK on a choice step", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await terminal.call("request_review", { steps: [{ pageId: page.id, artboard: "e.html", ...texts }] });
    const single = (await reviewOf(reviewId)).steps.find((step) => !step.variants)!;

    expect((await send("PUT", choicePath(reviewId, stepId), { artboard: "d.html" })).status).toBe(400);
    expect((await send("PUT", choicePath(reviewId, single.id), { artboard: "e.html" })).status).toBe(409);
    expect((await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/ok`)).status).toBe(409);
  });

  it("counts the step as seen once a variant is chosen, or a remark written, and not before", async () => {
    const { terminal, reviewId, stepId } = await startChoice();
    const open = () => terminal.call("review_feedback", { reviewId });

    expect(await open()).toMatch(/0 \/ 1 steps seen/);
    await send("PUT", choicePath(reviewId, stepId), { artboard: "a.html" });
    expect(await open()).toMatch(/1 \/ 1 steps seen/);
    await send("DELETE", choicePath(reviewId, stepId));
    expect(await open()).toMatch(/0 \/ 1 steps seen/);
    await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/remark`, { text: "None of them" });
    expect(await open()).toMatch(/1 \/ 1 steps seen/);
  });

  it("keeps a choice when a remark is written, and refuses changes once the review is finished", async () => {
    const { reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });
    await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/remark`, { text: "B, but with the title of A" });
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    const step = (await reviewOf(reviewId)).steps[0]!;

    expect(step).toMatchObject({ choices: [{ artboard: "b.html" }], answers: [{ kind: "remark" }] });
    expect((await send("PUT", choicePath(reviewId, stepId), { artboard: "a.html" })).status).toBe(409);
    expect((await send("DELETE", choicePath(reviewId, stepId))).status).toBe(409);
  });
});

describe("fetching a choice step", () => {
  it("gives the chosen variant with its label and file, and does not list the step as validated", async () => {
    const { terminal, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    const answer = await terminal.call("review_feedback", { reviewId });

    expect(answer).toContain('Validated (0):');
    expect(answer).toMatch(/Choices \(1 step with variants\): keep the variant chosen and remove the refused ones/);
    expect(answer).toMatch(/1\. "Decisions block"\n\s+Choix : B « Au-dessus du texte » \(b\.html\), "/);
    expect(answer).toContain("Not seen (0):");
  });

  it("says no variant was chosen when the step was seen through a remark only, and puts the remark on the first artboard", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/remark`, { text: "None fits" });
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    const answer = await terminal.call("review_feedback", { reviewId });

    expect(answer).toMatch(/aucune variante choisie/);
    expect(answer).toContain("None fits");
    const [thread] = await threadsOf(page.id);
    expect(thread).toMatchObject({ target: { kind: "artboard", artboard: "a.html" } });
    expect(thread!.body).toBe("None fits");
  });

  it("puts the remark on the variant its author chose, without citing a group", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "c.html" });
    await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/remark`, { text: "C, but narrower" });
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    await terminal.call("review_feedback", { reviewId });

    const [thread] = await threadsOf(page.id);
    expect(thread).toMatchObject({ target: { kind: "artboard", artboard: "c.html" } });
    expect(thread!.body).toBe("C, but narrower");
  });

  it("lists a step left unseen under Not seen, not under Choices", async () => {
    const { terminal, reviewId } = await startChoice();
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    const answer = await terminal.call("review_feedback", { reviewId });

    expect(answer).not.toContain("Choices (");
    expect(answer).toMatch(/Not seen \(1\):\n1\. "Decisions block"/);
  });
});

const republish = (pageId: string, files: Record<string, string>) => send("POST", `/api/pages/${pageId}/versions`, { files, message: "again", origin: "terminal" });

describe("a choice that no longer counts", () => {
  it("is outdated when the chosen artboard is republished, and is not given to Claude", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });

    await republish(page.id, { ...FILES, "b.html": "<!doctype html><h1>b v2</h1>" });

    expect((await reviewOf(reviewId)).steps[0]!.choices).toMatchObject([{ artboard: "b.html", outdated: true }]);
    expect(await terminal.call("review_feedback", { reviewId })).toMatch(/0 \/ 1 steps seen/);
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });
    expect((await reviewOf(reviewId)).steps[0]!.choices[0]).not.toHaveProperty("outdated");
  });

  it("is outdated when the step's question changes, and not when only another artboard is republished", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" });
    await republish(page.id, { ...FILES, "c.html": "<!doctype html><h1>c v2</h1>" });
    expect((await reviewOf(reviewId)).steps[0]!.choices[0]).not.toHaveProperty("outdated");

    await terminal.call("request_review", { steps: [{ pageId: page.id, title: "Decisions block", variants: variants("a.html", "b.html", "c.html"), ...texts, question: "Which one, again?" }] });

    expect((await reviewOf(reviewId)).steps[0]!.choices).toMatchObject([{ artboard: "b.html", outdated: true }]);
  });

  it("refuses to choose a variant that was deleted, and says so on the view", async () => {
    const { page, reviewId, stepId } = await startChoice();
    const { "c.html": _gone, ...without } = FILES;
    await republish(page.id, { ...without, "manifest.json": JSON.stringify({ artboards: NAMES.filter((name) => name !== "c.html").map((file, index) => ({ file, title: file, x: index * 1300, y: 0, width: 1200, height: 800 })) }) });

    expect((await send("PUT", choicePath(reviewId, stepId), { artboard: "c.html" })).status).toBe(409);
    expect((await send("PUT", choicePath(reviewId, stepId), { artboard: "b.html" })).status).toBe(200);
    expect((await reviewOf(reviewId)).steps[0]!.others).toMatchObject([{ artboard: "b.html" }, { artboard: "c.html", removed: "deleted" }]);
  });
});

describe("other rules of a choice step", () => {
  it("refuses clear-and-validate on a choice step and a choice removal on a step without variants", async () => {
    const { terminal, page, reviewId, stepId } = await startChoice();
    await terminal.call("request_review", { steps: [{ pageId: page.id, artboard: "e.html", ...texts }] });
    const single = (await reviewOf(reviewId)).steps.find((step) => !step.variants)!;

    expect((await send("POST", `/api/change-reviews/${reviewId}/steps/${stepId}/clear-and-validate`)).status).toBe(409);
    expect((await send("DELETE", choicePath(reviewId, single.id))).status).toBe(409);
  });

  it("accepts a page-wide tweak on every variant and refuses one scoped to a single artboard", async () => {
    seam = await startSeam2(new FakeEngine(() => []));
    const files = { ...FILES, "manifest.json": JSON.stringify({ ...JSON.parse(FILES["manifest.json"]), tweaks: [{ id: "dense", type: "toggle", label: "Dense" }, { id: "state", type: "choice", label: "State", options: ["idle", "ready"], artboard: "a.html" }] }) };
    const page = await seam.createPage(files, "Tweaked");
    const terminal = await openTerminal(seam, stops, "MacBook-Pro");

    const scoped = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: variants("a.html", "b.html"), tweaks: { state: "ready" }, ...texts }] });
    const wide = await terminal.call("request_review", { steps: [{ pageId: page.id, variants: variants("a.html", "b.html"), tweaks: { dense: true }, ...texts }] });

    expect(scoped).toMatch(/no tweak "state"/);
    expect(wide).toMatch(/Review declared/);
  });

  it("reports a remark on the variant its author chose, without a list of the other variants", async () => {
    const { terminal, reviewId, stepId } = await startChoice();
    await send("PUT", choicePath(reviewId, stepId), { artboard: "c.html" });
    await send("PUT", `/api/change-reviews/${reviewId}/steps/${stepId}/remark`, { text: "C, but narrower" });
    await send("POST", `/api/change-reviews/${reviewId}/finish`);

    const answer = await terminal.call("review_feedback", { reviewId });

    expect(answer).toMatch(/remarque générale sur "[^"]*C[^"]*"/);
    expect(answer).not.toContain("Le même changement concerne aussi");
  });
});
