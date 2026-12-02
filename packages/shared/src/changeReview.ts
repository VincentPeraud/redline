import type { ManifestArtboard, ManifestElement, ManifestElementKind, ManifestTweak, ThreadRendering, TweakValues, ZoneRect } from "./index.js";
import type { InstanceState } from "./instanceState.js";
import type { Person } from "./people.js";

/** Where a review is: `open` (people answer), `finished` (locked, waiting for a conversation to fetch it), then `fetched` (its feedback was fetched) or `filed` (put aside without ever being sent). */
export type ChangeReviewState = "open" | "finished" | "fetched" | "filed";

export type ChangeReviewAction = "finish" | "reopen" | "file" | "fetch";

const TRANSITIONS: Readonly<Record<ChangeReviewAction, { from: ChangeReviewState; to: ChangeReviewState }>> = {
  finish: { from: "open", to: "finished" },
  /** Only while nobody fetched or filed it. */
  reopen: { from: "finished", to: "open" },
  /** Final: only a finished review can be filed, and a filed one stays so. */
  file: { from: "finished", to: "filed" },
  fetch: { from: "finished", to: "fetched" },
};

/** The state `action` leads to from `state`, or undefined when the action is not allowed there. */
export const nextReviewState = (state: ChangeReviewState, action: ChangeReviewAction): ChangeReviewState | undefined => (TRANSITIONS[action].from === state ? TRANSITIONS[action].to : undefined);

/** The last segment of a folder path (`/Users/ana/work/site` gives `site`): what a review names its requester's folder with, never the whole path. */
export const folderName = (folder: string): string => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;

/** Where a review comes from: its label, else its folder's name. */
export const reviewPlace = (requester: { folder: string; label?: string }): string => requester.label ?? folderName(requester.folder);

/** A member of the review who is on a screen of it right now (in memory only, never stored). `step` is 1-based; absent on the recap. */
export interface ChangeReviewPresence {
  person?: Person;
  step?: number;
}

/** What a screen of the review sends every few seconds while it is open: the step it shows (1-based), none on the recap. */
export interface ChangeReviewPresenceRequest {
  step?: number;
}

/** Tweak values a step shows (name to value). */
export type StepTweaks = Readonly<Record<string, string | number | boolean>>;

/** An artboard of a page. */
export interface ArtboardRef {
  pageId: string;
  artboard: string;
}

/** One of the variants of a choice step: an artboard of the step's page and the short label the choice buttons show ("Au-dessus du texte"). */
export interface StepVariant {
  artboard: string;
  label: string;
}

/** A choice step offers at least `MIN_VARIANTS` variants, and at most `MAX_VARIANTS`. */
export const MIN_VARIANTS = 2;
export const MAX_VARIANTS = 4;

/** "A" for the first variant, "B" for the second... (declaration order). */
export const variantLetter = (index: number): string => String.fromCharCode(65 + index);

/** "B · Au-dessus du texte". */
export const variantName = (variants: readonly StepVariant[], artboard: string): string => {
  const index = variants.findIndex((variant) => variant.artboard === artboard);
  return index < 0 ? artboard : `${variantLetter(index)} · ${variants[index]!.label}`;
};

/** One step as declared by Claude's `request_review`: one artboard, or a group (`pageId` / `artboard` is then the example, `others` the rest), or a choice between variants. */
export interface ChangeReviewStepInput {
  pageId: string;
  /** The artboard (the example of a group). Empty on a canvas-only step, which targets `canvasElements` of the page alone. */
  artboard: string;
  /** Ids of canvas elements of the page (a sticky, a title, an arrow) the step points at, in the order Claude gave them: alone (a canvas step) or next to the artboard (a mixed step). */
  canvasElements?: string[];
  /** The other artboards sharing the change: the step is then a group, whose first artboard is the example. */
  others?: ArtboardRef[];
  /** The name of a group ("Badge cmux"); the example's title when absent. */
  title?: string;
  changed: string;
  lookAt: string;
  question: string;
  /** Tweak values the step opens with (tweak id to value); they are never saved to the page. */
  tweaks?: StepTweaks;
  /** The step opens in the mobile rendering of a responsive artboard. */
  mobile?: boolean;
  /** CSS selectors of the elements to look at: the stage frames each one, numbered in this order (on a group, on every artboard shown). */
  targets?: string[];
  /** The page version "Avant" shows: always wins over the baseline Redline works out. */
  baselineVersion?: string;
  /**
   * A choice step: the variants to pick from, in declaration order (letters A, B...), all on `pageId`.
   * The first one is the example (`artboard`) and the others are `others`, so a choice step is stored and followed like a group of its variants.
   */
  variants?: StepVariant[];
}

/** A step as Claude declares it: the artboard may be left out when `canvasElements` says what the step points at. */
export type ChangeReviewStepDeclaration = Omit<ChangeReviewStepInput, "artboard"> & { artboard?: string };

export interface RequestChangeReviewRequest {
  /** The terminal session's folder: shown (last segment) in the review title. */
  folder: string;
  label?: string;
  steps: ChangeReviewStepDeclaration[];
}

export interface RequestChangeReviewResponse {
  id: string;
  /** The steps went into the requester's open review of the project instead of a new one. */
  merged: boolean;
  /** Steps of the review after the declaration. */
  stepCount: number;
  /** Something the requester should know, for example that the previous review was not fetched. */
  warning?: string;
}

/** One member's answer on a step (an OK or a remark, one per person): `mine` tells the viewer whether they wrote it. */
export interface ChangeReviewAnswer {
  id: string;
  kind: "ok" | "remark";
  /** The remark's text; absent on an OK. */
  text?: string;
  /** Absent when the instance has no accounts. */
  person?: Person;
  at: string;
  mine: boolean;
  /** The artboard was republished after this answer: it saw an older version (on a group: any of its artboards). */
  outdated?: boolean;
  /** A remark on a group: the artboard it is attached to (the one shown when it was started); absent on the example. */
  on?: ArtboardRef;
}

/** One member's choice on a choice step (one per person): the artboard of the variant they keep. */
export interface ChangeReviewChoice {
  id: string;
  artboard: string;
  /** The chosen artboard was republished after the choice, or the step's texts changed: it no longer counts until its author chooses again. */
  outdated?: boolean;
  /** Absent when the instance has no accounts. */
  person?: Person;
  at: string;
  mine: boolean;
}

/** A pin on an element of an artboard, found again by its selector and name. */
export interface ReviewElementTarget {
  /** Absent on pins saved before zones existed. */
  kind?: "element";
  selector: string;
  /** The element's role and short visible text, to find it again when the selector no longer matches. */
  elementName?: string;
  /** Where it was dropped, in percent of the artboard: the position kept when the element is lost. */
  xPct: number;
  yPct: number;
  /** Component instances that were in a state of their own (an open modal) when it was dropped. */
  instanceState?: InstanceState[];
}

/** A zone a reviewer drew: a rectangle of the artboard (percent) or, on a canvas step, of the page canvas (pixels). */
export type ReviewZoneTarget = { kind: "zone" } & ZoneRect;

/** What a canvas element is called in the panel and the recap: "Note du canevas" for a sticky, "Titre du canevas", "Flèche du canevas"... */
export const canvasElementLabel = (kind: ManifestElementKind): string =>
  ({ sticky: "Note", title: "Titre", text: "Texte", arrow: "Flèche", link: "Lien", image: "Image", shape: "Forme" })[kind] + " du canevas";

/** A pin on an element of the page canvas, found again by its id; `elementSummary` is what it showed when the pin was placed. */
export interface ReviewCanvasTarget {
  kind: "canvas-element";
  elementId: string;
  elementKind: ManifestElementKind;
  elementSummary?: string;
}

/** What a pin sits on. */
export type ReviewPinTarget = ReviewElementTarget | ReviewCanvasTarget | ReviewZoneTarget;

const oneDecimal = (value: number): string => String(Math.round(value * 10) / 10);

/** "zone x 64 % · y 18 % · 28 % × 26 % de l'artboard" (one decimal at most), or in pixels "du canevas". */
export function describeZone(zone: ZoneRect): string {
  return zone.space === "artboard"
    ? `zone x ${oneDecimal(zone.xPct)} % · y ${oneDecimal(zone.yPct)} % · ${oneDecimal(zone.wPct)} % × ${oneDecimal(zone.hPct)} % de l'artboard`
    : `zone x ${oneDecimal(zone.x)} px · y ${oneDecimal(zone.y)} px · ${oneDecimal(zone.w)} px × ${oneDecimal(zone.h)} px du canevas`;
}

/**
 * A reviewer's pin on one element of a step's artboard, or a zone drawn on it. Unlike an answer there are several per person and step; numbers are per step, in creation order across members.
 * `mine` tells the viewer whether they placed it.
 */
export interface ReviewPin {
  id: string;
  /** Per step, in creation order across members; a number is never reused. */
  number: number;
  text: string;
  target: ReviewPinTarget;
  /** The artboard of a group it sits on; absent on the example. */
  on?: ArtboardRef;
  /** The rendering and tweak values it was placed in: it shows only there. */
  rendering?: ThreadRendering;
  tweaks?: TweakValues;
  /** "Mobile · Brouillon": the rendering and state when they are not the step's default ones, for lists and for Claude. */
  seenIn?: string;
  /** No element of the current artboard matches it any more: it stays at its last position. */
  lost?: boolean;
  person?: Person;
  at: string;
  mine: boolean;
  /** The artboard was republished after this pin was placed. */
  outdated?: boolean;
}

/** An artboard of a group other than its example, as the step shows it (the fields mirror the step's own, which describe the example). */
export interface ChangeReviewMember extends ArtboardRef {
  pageTitle: string;
  artboardTitle: string;
  artboardEntry?: ManifestArtboard;
  artboardTweaks?: ManifestTweak[];
  savedTweaks?: TweakValues;
  baselineVersionId?: string;
  baselineAt?: string;
  isNew?: boolean;
  /** Set when this artboard is gone (a variant of a choice step then cannot be chosen). */
  removed?: StepRemoval;
  /** Republished after one of the answers: marked in the thumbnails. */
  modified?: boolean;
  modifiedBy?: string;
  modifiedAt?: string;
}

/** Why a step no longer counts: its artboard was deleted, or its page is archived (steps come back if the page is unarchived before the review is finished). */
export type StepRemoval = "deleted" | "archived";

/** The page canvas as a step that points at canvas elements shows it: every element and artboard box at its current place. */
export interface ChangeReviewCanvas {
  elements: ManifestElement[];
  artboards: ManifestArtboard[];
  /** The ids of the step's canvas elements that are gone from the page. */
  missing: string[];
}

export interface ChangeReviewStep extends ChangeReviewStepInput {
  id: string;
  /** Present when the step has canvas elements. */
  canvas?: ChangeReviewCanvas;
  /** The other artboards of a group, with what the step knows of each. */
  others?: ChangeReviewMember[];
  /** Set when the step is out of the review: it shows "Cet artboard n'existe plus" and is not counted. */
  removed?: StepRemoval;
  pageTitle: string;
  artboardTitle: string;
  /** The artboard's manifest entry (size, frame, address text); absent when the artboard no longer exists. */
  artboardEntry?: ManifestArtboard;
  /** The tweaks the artboard shows (its own and the page's), for the Tweaks panel. */
  artboardTweaks?: ManifestTweak[];
  /** The values saved on the page (the tweaks file): what the step shows under Claude's values. */
  savedTweaks?: TweakValues;
  answers: ChangeReviewAnswer[];
  /** Who chose which variant, on a choice step (empty elsewhere). */
  choices: ChangeReviewChoice[];
  /** On a choice step: the example variant is gone while others are left. */
  exampleRemoved?: StepRemoval;
  /** Everyone's pins on the step, in number order. */
  pins: ReviewPin[];
  /** Who published the version that outdated the answers (present when at least one answer is outdated); absent when unknown. */
  modifiedBy?: string;
  /** When that version was published. */
  modifiedAt?: string;
  /** The page version "Avant" shows (preview it with `versionPreviewPath`); absent when the artboard is new or no baseline is known. */
  baselineVersionId?: string;
  baselineAt?: string;
  /** The artboard did not exist before the series: "Avant" is disabled and "Après" says "(nouveau)". */
  isNew?: boolean;
}

/** A review as the web shows it, steps in review order. */
export interface ChangeReview {
  id: string;
  projectId: string;
  projectTitle: string;
  state: ChangeReviewState;
  requester: { person?: Person; folder: string; label?: string };
  createdAt: string;
  finishedBy?: Person;
  finishedAt?: string;
  fetchedBy?: Person;
  fetchedAt?: string;
  filedBy?: Person;
  filedAt?: string;
  /** The viewer is the requester (always true when the instance has no accounts). */
  viewerIsRequester: boolean;
  /** The other members on a screen of the review right now. */
  present: ChangeReviewPresence[];
  steps: ChangeReviewStep[];
}

export type ChangeReviewStatus = "unseen" | "ok" | "remark";

export type ProgressSegment = "ok" | "remark" | "current" | "unseen" | "modified";

export interface ChangeReviewProgress {
  seen: number;
  total: number;
  segments: ProgressSegment[];
}

type Answered = { answers: readonly ChangeReviewAnswer[]; pins?: readonly ReviewPin[]; choices?: readonly { outdated?: boolean }[]; removed?: StepRemoval };

/** The steps still in the review: removed ones are not counted, not shown in the menu and not asked about. */
export const activeSteps = <T extends { removed?: StepRemoval }>(steps: readonly T[]): T[] => steps.filter((step) => step.removed === undefined);

/**
 * "Remarque" as soon as anyone left a remark (kept even when its artboard changed), "OK" when someone validated the current version and nobody left a remark, else "Non vu".
 * An OK on an older version of the artboard does not count. A choice on a choice step counts as an OK.
 */
export const stepStatus = (answers: readonly ChangeReviewAnswer[], pins: readonly ReviewPin[] = [], choices: readonly { outdated?: boolean }[] = []): ChangeReviewStatus =>
  pins.length > 0 || answers.some((answer) => answer.kind === "remark") ? "remark" : choices.some((choice) => !choice.outdated) || answers.some((answer) => !answer.outdated) ? "ok" : "unseen";

/** "Modifié depuis ta revue": the artboard was republished after answers and nobody answered its current version. */
export const stepIsModified = ({ answers, pins = [], choices = [] }: Answered): boolean => answers.length + pins.length + choices.length > 0 && [...answers, ...pins, ...choices].every((feedback) => feedback.outdated);

/** "Vu": the step has a remark, a choice or an OK on the current version (opening a step without answering does not count). */
export const stepIsSeen = ({ answers, pins, choices }: Answered): boolean => stepStatus(answers, pins, choices) !== "unseen";

/** Seen / total, and one segment per step still in the review (`currentIndex` counts all steps); a modified step is red, the current step shows as current until it is answered. */
export function progressOf<T extends Answered>(steps: readonly T[], currentIndex: number): ChangeReviewProgress {
  const segmentOf = (step: Answered, index: number): ProgressSegment =>
    stepIsModified(step) ? "modified" : stepIsSeen(step) ? (stepStatus(step.answers, step.pins, step.choices) === "remark" ? "remark" : "ok") : index === currentIndex ? "current" : "unseen";
  const kept = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.removed === undefined);
  return { seen: kept.filter(({ step }) => stepIsSeen(step)).length, total: kept.length, segments: kept.map(({ step, index }) => segmentOf(step, index)) };
}

/** The number of a pin placed now: one above the highest in use and above every number ever issued on the step (so a deleted pin's number is not reused). */
export const nextPinNumber = (inUse: readonly number[], lastIssued: number): number => Math.max(lastIssued, ...inUse) + 1;

/** A step that points at canvas elements only: it has no artboard. */
export const stepIsCanvasOnly = ({ artboard }: { artboard: string }): boolean => artboard === "";

/** The artboards a step covers, the example first (none on a canvas-only step). */
export const stepArtboards = (step: { pageId: string; artboard: string; others?: readonly ArtboardRef[] }): ArtboardRef[] => [...(stepIsCanvasOnly(step) ? [] : [{ pageId: step.pageId, artboard: step.artboard }]), ...(step.others ?? [])];

/** A pin target that sits on the page canvas (an element or a zone drawn on it), as opposed to one on an artboard. */
export const isCanvasTarget = (target: { kind?: unknown; space?: unknown }): target is ReviewCanvasTarget | (ReviewZoneTarget & { space: "canvas" }) => target.kind === "canvas-element" || (target.kind === "zone" && target.space === "canvas");

/** The member of a step's artboards a pin or a remark was written on: `on`, else the example (the first member). */
export const memberOn = <T extends ArtboardRef>(members: readonly T[], on: ArtboardRef | undefined): T | undefined => members.find((member) => member.pageId === on?.pageId && member.artboard === on?.artboard) ?? members[0];

/** The pages a step covers (a canvas-only step has its own page and no artboard). */
export const stepPageIds = (step: { pageId: string; artboard: string; others?: readonly ArtboardRef[] }): string[] => [...new Set([step.pageId, ...(step.others ?? []).map((ref) => ref.pageId)])];

/** The key a canvas element has in the reading order of its page (see `orderSteps`). */
export const canvasElementKey = (elementId: string): string => `canvas:${elementId}`;

/** A group of artboards: its example and at least one other (the variants of a choice step are stored the same way but are not a group). */
export const stepIsGroup = ({ others, variants }: { others?: readonly unknown[]; variants?: readonly unknown[] }): boolean => variants === undefined && (others?.length ?? 0) > 0;

/** A step that asks which of its variants to keep. */
export const stepIsChoice = ({ variants }: { variants?: readonly unknown[] }): boolean => variants !== undefined;

/** The artboard that `others[member]` is (the example when `member` is undefined): the variant a tab shows. */
export const openedArtboard = (step: { artboard: string; others?: readonly { artboard: string }[] }, member: number | undefined): string => (member === undefined ? step.artboard : (step.others?.[member]?.artboard ?? step.artboard));

/** The index in `others` of a variant's artboard, undefined for the example. */
export const openedMemberOf = (step: { artboard: string; others?: readonly { artboard: string }[] }, artboard: string): number | undefined => {
  const index = step.others?.findIndex((other) => other.artboard === artboard) ?? -1;
  return index < 0 ? undefined : index;
};

/** The choices still counting on a choice step, as the menu and the recap say them: "B · Au-dessus du texte" for one, "B (toi), C (Victor)" when reviewers disagree. Undefined when nobody chose. */
export const choiceText = (step: { variants?: readonly StepVariant[]; choices?: readonly { artboard: string; mine: boolean; outdated?: boolean; person?: Person }[] }): string | undefined => {
  const current = (step.choices ?? []).filter((entry) => !entry.outdated);
  if (current.length === 0 || !step.variants) return undefined;
  if (current.length === 1) return variantName(step.variants, current[0]!.artboard);
  const letter = (artboard: string) => variantName(step.variants!, artboard).split(" · ")[0]!;
  return current.map((entry) => `${letter(entry.artboard)} (${entry.mine ? "toi" : entry.person?.name || entry.person?.email || "quelqu'un"})`).join(", ");
};

/** Whether a variant of a choice step is gone (deleted, or its page archived): it cannot be chosen. */
export const variantRemoved = (step: { artboard: string; exampleRemoved?: StepRemoval; others?: readonly { artboard: string; removed?: StepRemoval }[] }, artboard: string): boolean =>
  artboard === step.artboard ? step.exampleRemoved !== undefined : step.others?.find((other) => other.artboard === artboard)?.removed !== undefined;

/** A group spanning several pages. */
export const stepIsMultiPage = (step: { pageId: string; artboard: string; others?: readonly ArtboardRef[] }): boolean => new Set(stepArtboards(step).map((ref) => ref.pageId)).size > 1;

/** "Badge cmux (17 artboards)" for a group (its title, else its example's), "Page · artboard" for a single step. */
export const stepLabel = (step: { title?: string; pageTitle: string; artboardTitle: string; others?: readonly unknown[]; variants?: readonly unknown[] }): string => {
  if (step.variants) return step.title ?? `${step.pageTitle} · ${step.variants.length} variantes`;
  const name = step.title ?? `${step.pageTitle} · ${step.artboardTitle}`;
  return stepIsGroup(step) ? `${name} (${step.others!.length + 1} artboards)` : name;
};

/**
 * Steps in page order, then in the reading order of their page. An artboard missing from the reading order goes last of its page.
 * A group on one page sits at its first artboard in that order; a group spanning several pages goes after all the others, placed the same way by its first artboard.
 */
export function orderSteps<T extends { pageId: string; artboard: string; others?: readonly ArtboardRef[]; canvasElements?: readonly string[] }>(steps: readonly T[], pageOrder: readonly string[], readingOrderOf: Readonly<Record<string, readonly string[]>>): T[] {
  const rank = (list: readonly string[] | undefined, item: string) => {
    const index = list?.indexOf(item) ?? -1;
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const position = (step: T) =>
    stepIsCanvasOnly(step)
      ? ([rank(pageOrder, step.pageId), rank(readingOrderOf[step.pageId], canvasElementKey(step.canvasElements?.[0] ?? ""))] as const)
      : stepArtboards(step)
      .map((ref) => [rank(pageOrder, ref.pageId), rank(readingOrderOf[ref.pageId], ref.artboard)] as const)
      .reduce((first, next) => (next[0] < first[0] || (next[0] === first[0] && next[1] < first[1]) ? next : first));
  return [...steps].sort((a, b) => Number(stepIsMultiPage(a)) - Number(stepIsMultiPage(b)) || position(a)[0] - position(b)[0] || position(a)[1] - position(b)[1]);
}

/** What identifies an artboard among the versions an answer records. */
export const artboardKey = ({ pageId, artboard }: ArtboardRef): string => JSON.stringify([pageId, artboard]);

/**
 * What identifies a step: its artboards and its tweak values (two states of one artboard are two steps; an artboard of a group redeclared alone is another step).
 * A group is identified by its set of artboards, whichever is the example.
 */
export const stepKey = ({ pageId, artboard, others, tweaks = {}, canvasElements = [], variants }: { pageId: string; artboard: string; others?: readonly ArtboardRef[]; tweaks?: StepTweaks; canvasElements?: readonly string[]; variants?: readonly { artboard: string }[] }): string => {
  const sortedTweaks = Object.entries(tweaks).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // A choice step is identified by its set of variants, apart from a group of the same artboards.
  if (variants) return JSON.stringify(["choice", pageId, variants.map((variant) => variant.artboard).sort(), sortedTweaks]);
  const elements = canvasElements.length > 0 ? [[...canvasElements].sort()] : [];
  if (!stepIsGroup({ others })) return JSON.stringify([pageId, artboard, sortedTweaks, ...elements]);
  return JSON.stringify([stepArtboards({ pageId, artboard, others }).map(artboardKey).sort(), sortedTweaks, ...elements]);
};

/** The artboard versions an answer saw: the example's, and each other artboard's by `artboardKey`. */
export interface SeenVersions {
  artboardVersion?: string;
  memberVersions?: Readonly<Record<string, string>>;
}

/** The current version of each artboard of a step (absent when it has none, for example when it no longer exists). */
export interface CurrentVersions {
  example?: string;
  others: Readonly<Record<string, string | undefined>>;
}

/** Which artboards of a step were republished since an answer saw them (only versions known on both sides count): the example, and the keys of the others. */
export function republishedSince(seen: SeenVersions, current: CurrentVersions): { example: boolean; others: string[] } {
  const changed = (before: string | undefined, now: string | undefined) => before !== undefined && now !== undefined && before !== now;
  return {
    example: changed(seen.artboardVersion, current.example),
    others: Object.entries(current.others)
      .filter(([key, now]) => changed(seen.memberVersions?.[key], now))
      .map(([key]) => key),
  };
}

type Mergeable = { pageId: string; artboard: string; others?: readonly (ArtboardRef & { baseline?: string })[]; tweaks?: StepTweaks; baseline?: string; canvasElements?: readonly string[]; variants?: readonly { artboard: string }[] };

/** A declared group seen from the example the review already has: the artboards are the same, so the step must not move to another page or artboard. */
function withExample<T extends Mergeable>(declared: T, example: ArtboardRef): T {
  const isExample = (ref: ArtboardRef) => ref.pageId === example.pageId && ref.artboard === example.artboard;
  const target = declared.others?.find(isExample);
  if (isExample(declared) || !target) return declared;
  const asMember = { pageId: declared.pageId, artboard: declared.artboard, baseline: declared.baseline };
  return { ...declared, pageId: target.pageId, artboard: target.artboard, baseline: target.baseline, others: [asMember, ...declared.others!.filter((member) => !isExample(member))] };
}

/**
 * A new declaration merged into the steps of an open review: a redeclared step keeps its id (so its answers stay) and takes the new texts,
 * the other known steps stay, new steps have no id. A group redeclared with another example keeps the example it had. Not ordered: see `orderSteps`.
 */
export function mergeSteps<T extends Mergeable>(existing: readonly (T & { id: string })[], declared: readonly T[]): (T & { id?: string })[] {
  const latest = new Map(declared.map((step) => [stepKey(step), step]));
  const known = new Set(existing.map(stepKey));
  return [...existing.map((step) => ({ ...withExample(latest.get(stepKey(step)) ?? step, step), id: step.id })), ...[...latest].filter(([key]) => !known.has(key)).map(([, step]) => step)];
}

export interface ChangeReviewResultInput {
  requester: string;
  finishedBy: string;
  /** In review order. */
  steps: {
    id: string;
    label: string;
    artboard: string;
    /** A group's artboards, the example first, with their "Page · artboard" names. */
    members?: { pageId: string; artboard: string; label: string }[];
    /** A choice step's variants (declaration order) and who kept which. */
    variants?: readonly StepVariant[];
    choices?: readonly ChangeReviewChoice[];
    answers: readonly ChangeReviewAnswer[];
    pins?: readonly ReviewPin[];
    removed?: StepRemoval;
    /** A canvas step whose elements are all gone: its general remark has no element to sit on and comes as text. */
    elementGone?: boolean;
  }[];
  /** The thread opened for each remark and each pin, by remark id and pin id. */
  threadIds?: Readonly<Record<string, string>>;
}

export interface ChangeReviewRemarkResult {
  stepId: string;
  label: string;
  /** Absent on a remark of a removed step, which has no place in the count. */
  number?: number;
  artboard: string;
  /** On a group: the artboard the remark is attached to ("Page · artboard") and the other artboards of the group it cites. */
  onLabel?: string;
  alsoOn?: string[];
  author: string;
  text: string;
  /** Others who validated the same step ("Victor avait validé cette étape"). */
  alsoValidatedBy: string[];
  /** The artboard was republished after this remark ("artboard modifié depuis la remarque"). */
  artboardModified?: boolean;
  /** The step's artboard was deleted ("artboard supprimé") or its page is archived ("page archivée"): the remark comes as text, without a thread. */
  removed?: StepRemoval;
  /** The canvas step's elements are all gone ("élément supprimé"): the remark comes as text, without a thread. */
  elementGone?: boolean;
  threadId?: string;
}

/** A pin as Claude gets it: the element it points at, who wrote it, and the thread it became. */
export interface ChangeReviewPinResult {
  stepId: string;
  label: string;
  /** Absent on a pin of a removed step, which has no place in the count. */
  number?: number;
  /** The pin's own number on the step. */
  pinNumber: number;
  artboard: string;
  /** On a group: the artboard it sits on ("Page · artboard"). */
  onLabel?: string;
  target: ReviewPinTarget;
  author: string;
  text: string;
  alsoValidatedBy: string[];
  /** "Mobile · Brouillon": it was placed in another rendering or state than the default. */
  seenIn?: string;
  /** The rendering it was placed in, so a zone can say "vu en Desktop" even on the default one. */
  rendering?: ThreadRendering;
  /** The element was not found in the current artboard: the thread sits at its last position. */
  elementLost?: boolean;
  artboardModified?: boolean;
  removed?: StepRemoval;
  threadId?: string;
}

/** What was chosen on a choice step: one entry per person who kept a variant. A step seen without any choice has an empty `chosen`. */
export interface ChangeReviewChoiceResult {
  stepId: string;
  label: string;
  number: number;
  chosen: { by: string; letter: string; variantLabel: string; artboard: string }[];
}

export interface ChangeReviewResult {
  requester: string;
  finishedBy: string;
  validated: { stepId: string; label: string; number: number; by: string[] }[];
  remarks: ChangeReviewRemarkResult[];
  pins: ChangeReviewPinResult[];
  notSeen: { stepId: string; label: string; number: number; /** Validated, then republished and not validated again ("modifié après le OK"). */ modifiedAfterOk?: boolean }[];
  /** Choice steps that were seen; absent when the review has none. */
  choices?: ChangeReviewChoiceResult[];
}

const nameOfAnswer = (answer: { person?: Person }): string => answer.person?.name || answer.person?.email || "someone";

/** What Claude gets from a finished review: the validated steps with who validated them, the remarks, and the steps not seen. */
export function reviewResult({ requester, finishedBy, steps, threadIds = {} }: ChangeReviewResultInput): ChangeReviewResult {
  const numbered = activeSteps(steps).map((step, index) => ({ ...step, number: index + 1 }));
  const numberOf = new Map(numbered.map((step) => [step.id, step.number]));
  const choiceSteps = numbered
    .filter((step) => step.variants && stepIsSeen({ answers: step.answers, pins: step.pins, choices: step.choices }))
    .map((step): ChangeReviewChoiceResult => ({
      stepId: step.id,
      label: step.label,
      number: step.number,
      chosen: (step.choices ?? [])
        .filter((choice) => !choice.outdated && step.variants!.some((variant) => variant.artboard === choice.artboard))
        .map((choice) => {
          const index = step.variants!.findIndex((variant) => variant.artboard === choice.artboard);
          return { by: nameOfAnswer(choice), letter: variantLetter(index), variantLabel: step.variants![index]!.label, artboard: choice.artboard };
        }),
    }));
  return {
    requester,
    finishedBy,
    validated: numbered.filter((step) => !step.variants && stepStatus(step.answers, step.pins) === "ok").map((step) => ({ stepId: step.id, label: step.label, number: step.number, by: step.answers.filter((answer) => !answer.outdated).map(nameOfAnswer) })),
    pins: steps.flatMap((step) =>
      (step.pins ?? []).map((pin): ChangeReviewPinResult => {
        const on = step.members && memberOn(step.members, pin.on);
        return {
          stepId: step.id,
          label: step.label,
          ...(numberOf.has(step.id) ? { number: numberOf.get(step.id)! } : {}),
          pinNumber: pin.number,
          artboard: on?.artboard ?? step.artboard,
          ...(on ? { onLabel: on.label } : {}),
          target: pin.target,
          author: nameOfAnswer(pin),
          text: pin.text,
          alsoValidatedBy: step.answers.filter((other) => other.kind === "ok" && !other.outdated).map(nameOfAnswer),
          ...(pin.seenIn ? { seenIn: pin.seenIn } : {}),
          ...(pin.rendering ? { rendering: pin.rendering } : {}),
          ...(pin.lost ? { elementLost: true } : {}),
          ...(pin.outdated ? { artboardModified: true } : {}),
          ...(step.removed ? { removed: step.removed } : {}),
          ...(threadIds[pin.id] ? { threadId: threadIds[pin.id] } : {}),
        };
      }),
    ),
    remarks: steps.flatMap((step) =>
      step.answers
        .filter((answer) => answer.kind === "remark")
        .map((answer) => {
          // On a choice step a remark belongs to the variant its author chose (none: to the step, claiming nothing of the other variants).
          const kept = step.variants ? step.choices?.find((choice) => !choice.outdated && choice.person?.id === answer.person?.id)?.artboard : undefined;
          const where = step.variants ? (kept ? step.members?.find((member) => member.artboard === kept) : undefined) : step.members && memberOn(step.members, answer.on);
          return {
            stepId: step.id,
            label: step.label,
            ...(numberOf.has(step.id) ? { number: numberOf.get(step.id)! } : {}),
            artboard: where?.artboard ?? step.artboard,
            ...(where ? { onLabel: where.label, ...(step.variants ? {} : { alsoOn: step.members!.filter((member) => member !== where).map((member) => member.label) }) } : {}),
            author: nameOfAnswer(answer),
            text: answer.text ?? "",
            alsoValidatedBy: step.answers.filter((other) => other.kind === "ok" && !other.outdated).map(nameOfAnswer),
            ...(answer.outdated ? { artboardModified: true } : {}),
            ...(step.removed ? { removed: step.removed } : {}),
            ...(step.elementGone ? { elementGone: true } : {}),
            ...(threadIds[answer.id] ? { threadId: threadIds[answer.id] } : {}),
          };
        }),
    ),
    notSeen: numbered
      .filter((step) => !stepIsSeen(step))
      .map((step) => ({ stepId: step.id, label: step.label, number: step.number, ...(step.answers.length > 0 || (step.choices?.length ?? 0) > 0 ? { modifiedAfterOk: true } : {}) })),
    ...(choiceSteps.length > 0 ? { choices: choiceSteps } : {}),
  };
}

/** The feedback of one step: its pins in number order, then its general remarks. */
export interface StepFeedback {
  stepId: string;
  label: string;
  number?: number;
  pins: ChangeReviewPinResult[];
  remarks: ChangeReviewRemarkResult[];
}

/** The result's feedback grouped under its step, in step order (steps without feedback are left out). */
export function feedbackByStep({ pins, remarks }: Pick<ChangeReviewResult, "pins" | "remarks">): StepFeedback[] {
  const groups = new Map<string, StepFeedback>();
  const groupOf = (entry: { stepId: string; label: string; number?: number }) => {
    if (!groups.has(entry.stepId)) groups.set(entry.stepId, { stepId: entry.stepId, label: entry.label, ...(entry.number !== undefined ? { number: entry.number } : {}), pins: [], remarks: [] });
    return groups.get(entry.stepId)!;
  };
  for (const pin of pins) groupOf(pin).pins.push(pin);
  for (const remark of remarks) groupOf(remark).remarks.push(remark);
  for (const group of groups.values()) group.pins.sort((a, b) => a.pinNumber - b.pinNumber);
  return [...groups.values()].sort((a, b) => (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER));
}

/** What `review_feedback` answers: the result of a finished review, or its progress while it is still open. */
export type ChangeReviewFeedback =
  /** `alreadyFetchedAt` is set when the review had been fetched before: the same result as at the first fetch, nothing created again. */
  | ({ status: "finished"; alreadyFetchedAt?: string; byOthers?: WaitingChangeReview[] } & ChangeReviewResult)
  | { status: "open"; seen: number; total: number }
  /** Without an id, several finished reviews wait: nothing was fetched. */
  | { status: "several"; reviews: WaitingChangeReview[]; byOthers: WaitingChangeReview[] }
  /** Without an id, no finished review waits: the open ones, with their progress (none at all gives an empty list). */
  | { status: "none-finished"; reviews: OpenChangeReview[]; byOthers: WaitingChangeReview[] }
  /** The finished review was requested by another account: nothing was fetched, a takeover must be asked for. */
  | { status: "requested-by-other"; review: WaitingChangeReview }
  /** The review was put aside without being sent: nothing to handle, and nothing was created. */
  | { status: "filed"; filedBy: string; filedAt: string }
  /** Every step was removed and no remark is left: Redline filed the review by itself ("plus rien à revoir"). */
  | { status: "nothing-left"; filedAt: string };

/** A finished review waiting to be fetched, as listed to Claude. */
export interface WaitingChangeReview {
  id: string;
  requester: string;
  folder: string;
  finishedAt: string;
}

/** An open review with its progress, as listed to Claude. */
export interface OpenChangeReview {
  id: string;
  requester: string;
  folder: string;
  seen: number;
  total: number;
  remarks: number;
}

/** Web route (hash part) of a review, and of one of its steps (1-based). */
export const reviewHash = (reviewId: string, step?: number): string => `#/reviews/${encodeURIComponent(reviewId)}${step === undefined ? "" : `/steps/${step}`}`;

/** `review_feedback`: a review id, or none and the projects linked to the folder (the finished, not yet fetched reviews of those are looked at). */
export interface ChangeReviewFeedbackRequest {
  reviewId?: string;
  projectIds?: string[];
  /** Fetch a finished review that another account requested (leaves a trace on its threads). */
  takeOver?: boolean;
}

/** Path of the reviews that cover a page, for the banner under the canvas header. */
export const pageChangeReviewsPath = (pageId: string): string => `/api/pages/${encodeURIComponent(pageId)}/change-reviews`;

/** How long a fetched review stays in the banner list, so the green "fetched" state shows on load. */
export const FETCHED_BANNER_MS = 60 * 60 * 1000;

/** The banner's four states: `requested` (nobody answered yet), `in-progress`, `finished` (waiting for fetch), `fetched`. */
export type ChangeReviewBannerState = "requested" | "in-progress" | "finished" | "fetched";

/** One review as the banner of a page shows it. */
export interface PageChangeReview {
  id: string;
  state: ChangeReviewBannerState;
  stepCount: number;
  /** Titles of the pages of the review, in review order. */
  pageTitles: string[];
  seen: number;
  /** Validations given on all steps. */
  okCount: number;
  /** Steps with feedback: a step counts once, whatever its number of pins and remarks. */
  feedbackStepCount: number;
  /** People who answered, in order of first answer. */
  contributors: Person[];
  requester: { person?: Person; folder: string; label?: string };
  /** The viewer is the requester (always true when the instance has no accounts). */
  viewerIsRequester: boolean;
  createdAt: string;
  finishedBy?: Person;
  fetchedBy?: Person;
  fetchedAt?: string;
}

/** Which banner state a review is in: an open review splits on whether anybody answered. */
export function bannerStateOf(state: Exclude<ChangeReviewState, "filed">, seen: number): ChangeReviewBannerState {
  if (state === "open") return seen === 0 ? "requested" : "in-progress";
  return state;
}

/** A page version as the baseline rules see it, oldest first and without tweak versions: `hash` is the artboard's file in it (absent: the artboard is not on the page then). */
export interface BaselineVersion {
  id: string;
  createdAt: string;
  origin: string;
  originLabel?: string;
  hash?: string;
  /** The terminal session that published it; absent on versions from before sessions were recorded. */
  terminalSessionId?: string;
}

/** Where "Avant" points: a page version, or `"new"` when the artboard did not exist before the series. */
export type Baseline = { versionId: string } | "new";

export interface BaselineInput {
  versions: readonly BaselineVersion[];
  /** Last segment of the requesting terminal session's folder: what its publishes are labelled with (terminal publishes are unsigned). */
  requesterFolder: string;
  /** The requesting terminal session: when versions record the session that published them, only its own publishes count (the folder is the fallback for the others). */
  requesterSessionId?: string;
  /** When the last fetched or filed review covering the artboard was fetched or filed (ISO). */
  afterReviewAt?: string;
}

/**
 * The automatic baseline of an artboard ("Avant", when Claude gave no version):
 * the version current right after the last fetched or filed review covering it; else the version before the requester's first publish of the artboard
 * (the version before their latest publish when they did not change it); none when the requester never published.
 */
export function automaticBaseline({ versions, requesterFolder, requesterSessionId, afterReviewAt }: BaselineInput): Baseline | undefined {
  const before = (index: number): Baseline => (index >= 0 && versions[index]!.hash !== undefined ? { versionId: versions[index]!.id } : "new");
  if (afterReviewAt !== undefined) return before(versions.map((version) => version.createdAt <= afterReviewAt).lastIndexOf(true));
  const publishedByRequester = (version: BaselineVersion) =>
    version.origin === "terminal" && (version.terminalSessionId !== undefined ? version.terminalSessionId === requesterSessionId : version.originLabel === requesterFolder);
  const firstPublish = versions.findIndex((version, index) => publishedByRequester(version) && version.hash !== undefined && version.hash !== versions[index - 1]?.hash);
  if (firstPublish >= 0) return before(firstPublish - 1);
  const latestPublish = versions.map(publishedByRequester).lastIndexOf(true);
  return latestPublish >= 0 ? before(latestPublish - 1) : undefined;
}
