import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyBuiltWeb } from "./builtWeb.js";
import { type Browser, type Page } from "playwright";
import { launchBrowser } from "./journeyBrowser.js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { FakeEngine, startSeam2, type Seam2 } from "@redline/agent/seam2";
import type { AgentTokenResponse, ChangeReview } from "@redline/shared";

let browser: Browser;
let webDir: string;
let seam: Seam2;

beforeAll(async () => {
  webDir = mkdtempSync(join(tmpdir(), "redline-web-"));
  copyBuiltWeb(webDir);
  seam = await startSeam2(new FakeEngine(() => []), { webDir });
  browser = await launchBrowser();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await seam?.stop();
  rmSync(webDir, { recursive: true, force: true });
});

const NAMES = ["a.html", "b.html", "c.html", "d.html"];
const FILES = {
  ...Object.fromEntries(NAMES.map((name) => [name, `<!doctype html><h1>${name}</h1>`])),
  "manifest.json": JSON.stringify({ artboards: NAMES.map((file, index) => ({ file, title: file.replace(".html", "").toUpperCase(), x: index * 1300, y: 0, width: 1200, height: 800, frame: "browser" })) }),
};
const SESSION = "7d6f3f6e-0000-4000-8000-00000000000a";

/** A choice step over a, b and c (step 1) and a single step on d (step 2). */
async function declareReview(): Promise<{ reviewId: string; stepId: string }> {
  const meeting = await seam.createPage(FILES, "Meeting");
  const { token } = (await (await seam.server.get("/api/agent-token")).json()) as AgentTokenResponse;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  await fetch(`${seam.server.url}/agent-api/terminal-sessions/${SESSION}/heartbeat`, { method: "POST", headers, body: JSON.stringify({ folder: "/work/site", machine: "Mac" }) });
  const response = await fetch(`${seam.server.url}/agent-api/terminal-sessions/${SESSION}/reviews`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      folder: `/work/${meeting.id}/site`,
      steps: [
        {
          pageId: meeting.id,
          title: "Bloc Décisions",
          variants: [
            { artboard: "a.html", label: "Sous le texte" },
            { artboard: "b.html", label: "Au-dessus du texte" },
            { artboard: "c.html", label: "Colonne de droite" },
          ],
          changed: "Trois façons de placer le bloc",
          lookAt: "Où il se place",
          question: "Quelle variante gardes-tu ?",
        },
        { pageId: meeting.id, artboard: "d.html", changed: "Single step", lookAt: "All", question: "Fine?" },
      ],
    }),
  });
  const reviewId = ((await response.json()) as { id: string }).id;
  return { reviewId, stepId: (await reviewOf(reviewId)).steps[0]!.id };
}

const reviewOf = async (reviewId: string) => (await (await fetch(`${seam.server.url}/api/change-reviews/${reviewId}`)).json()) as ChangeReview;
const counter = (tab: Page) => tab.getByRole("button", { name: /^Étape \d+ \/ \d+/ });
const frameSrc = (tab: Page, file: string) => tab.locator(`iframe[title="Revue / ${file}"]`).getAttribute("src");

it("shows a choice step with tabs and one button per variant, without the OK button or the Avant / Après switch", async () => {
  const { reviewId } = await declareReview();
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);

  const panel = tab.getByRole("complementary", { name: "Question de l'étape" });
  await expect.poll(() => panel.textContent()).toContain("Page Meeting");
  expect(await tab.getByRole("tab").allTextContents()).toEqual(["A · Sous le texte", "B · Au-dessus du texte", "C · Colonne de droite"]);
  expect(await tab.getByRole("tab", { name: /^A ·/ }).getAttribute("aria-selected")).toBe("true");
  expect(await panel.getByRole("heading", { level: 2 }).textContent()).toBe("Bloc Décisions");
  expect(await panel.textContent()).toContain("Choix");
  expect(await panel.getByTestId("review-choice").getByRole("button").allTextContents()).toEqual(["ASous le texte", "BAu-dessus du texte", "CColonne de droite"]);
  expect(await tab.getByRole("button", { name: /OK, étape suivante|OK pour/ }).count()).toBe(0);
  expect(await tab.getByRole("group", { name: "Version" }).count()).toBe(0);
  expect(await panel.getByRole("textbox", { name: "Remarque (facultative)" }).getAttribute("placeholder")).toBe("Par exemple : B, mais avec le titre de A");
  await tab.close();
}, 60_000);

it("switches the variant with the tabs and the keys 1 to 3 (not while typing), the open link following the variant shown", async () => {
  const { reviewId } = await declareReview();
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);
  await expect.poll(() => frameSrc(tab, "a.html")).toContain("/a.html");

  await tab.getByRole("tab", { name: /^B ·/ }).click();
  await expect.poll(() => frameSrc(tab, "b.html")).toContain("/b.html");
  expect(await tab.getByRole("link", { name: "Ouvrir l'artboard dans un nouvel onglet" }).getAttribute("href")).toContain("b.html");
  await tab.keyboard.press("3");
  await expect.poll(() => frameSrc(tab, "c.html")).toContain("/c.html");
  await tab.keyboard.press("1");
  await expect.poll(() => frameSrc(tab, "a.html")).toContain("/a.html");
  await tab.keyboard.press("4");
  expect(await frameSrc(tab, "a.html")).toContain("/a.html");

  const field = tab.getByRole("textbox", { name: "Remarque (facultative)" });
  await field.click();
  await tab.keyboard.press("2");
  expect(await field.inputValue()).toBe("2");
  expect(await tab.getByRole("tab", { name: /^A ·/ }).getAttribute("aria-selected")).toBe("true");
  await tab.close();
}, 60_000);

it("keeps a variant when its button is clicked, shows it, counts the step as seen and says it in the menu and the recap, then takes it back", async () => {
  const { reviewId, stepId } = await declareReview();
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);
  const options = tab.getByTestId("review-choice").getByRole("button");

  await options.nth(1).click();

  await expect.poll(async () => (await reviewOf(reviewId)).steps[0]!.choices).toMatchObject([{ artboard: "b.html", mine: true }]);
  await expect.poll(() => options.nth(1).getAttribute("aria-pressed")).toBe("true");
  expect(await options.nth(0).getAttribute("aria-pressed")).toBe("false");
  await expect.poll(() => tab.getByRole("tab", { name: /^B ·/ }).getAttribute("aria-selected")).toBe("true");
  await expect.poll(() => tab.getByTestId("review-progress").textContent()).toContain("1 / 2 vus");
  await tab.getByRole("button", { name: "Suivante →" }).click();
  await expect.poll(() => counter(tab).textContent()).toContain("Étape 2 / 2");
  await counter(tab).click();
  expect(await tab.getByRole("menu").textContent()).toContain("Choix : B · Au-dessus du texte");
  await tab.keyboard.press("Escape");
  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/recap`);
  await expect.poll(() => tab.textContent("body")).toContain("Choix : B · Au-dessus du texte");

  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);
  await options.nth(1).click();
  await expect.poll(async () => (await reviewOf(reviewId)).steps.find((step) => step.id === stepId)!.choices).toEqual([]);
  await expect.poll(() => tab.getByTestId("review-progress").textContent()).toContain("0 / 2 vus");
  await tab.close();
}, 60_000);

it("shows the choice read-only once the review is finished", async () => {
  const { reviewId, stepId } = await declareReview();
  await fetch(`${seam.server.url}/api/change-reviews/${reviewId}/steps/${stepId}/choice`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ artboard: "c.html" }) });
  await fetch(`${seam.server.url}/api/change-reviews/${reviewId}/finish`, { method: "POST" });
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);

  const options = tab.getByTestId("review-choice").getByRole("button");
  await expect.poll(() => options.count()).toBe(3);
  expect(await options.nth(2).getAttribute("aria-pressed")).toBe("true");
  for (let index = 0; index < 3; index += 1) expect(await options.nth(index).isDisabled()).toBe(true);
  await tab.close();
}, 60_000);

it("keeps the tab of a deleted variant openable but its choice button disabled", async () => {
  const { reviewId } = await declareReview();
  const pageId = (await reviewOf(reviewId)).steps[0]!.pageId;
  const { "c.html": _gone, ...without } = FILES;
  await fetch(`${seam.server.url}/api/pages/${pageId}/versions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: { ...without, "manifest.json": JSON.stringify({ artboards: NAMES.filter((name) => name !== "c.html").map((file, index) => ({ file, title: file, x: index * 1300, y: 0, width: 1200, height: 800 })) }) }, message: "Drop C", origin: "terminal" }),
  });
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await tab.goto(`${seam.server.url}/#/reviews/${reviewId}/steps/1`);

  const options = tab.getByTestId("review-choice").getByRole("button");
  await expect.poll(() => options.nth(2).isDisabled()).toBe(true);
  expect(await options.nth(1).isDisabled()).toBe(false);
  await tab.getByRole("tab", { name: /^C ·/ }).click();
  await expect.poll(() => tab.textContent("body")).toContain("Cet artboard n'existe plus");
  await tab.close();
}, 60_000);
