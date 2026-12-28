import type { SandboxTrial } from "./sandbox.js";
import type { AgentWorkMessage, Effort, ModelChoice, ThreadContext, ThreadReply, WorkItem } from "./work.js";
import { tweakGridError, type TweakGridDeclaration } from "./tweakGrid.js";
import type { Gap } from "./gaps.js";
import type { Person } from "./people.js";
import type { LinkAuthor, ShareLink } from "./links.js";
import type { InstanceState } from "./instanceState.js";
import type { ThreadRequest } from "./request.js";
import type { ChangeRecordInput } from "./changeRecord.js";

export * from "./work.js";
export * from "./sessions.js";
export * from "./home.js";
export * from "./people.js";
export * from "./relativeTime.js";
export * from "./readingOrder.js";
export * from "./responsiveLayout.js";
export * from "./tweakGrid.js";
export * from "./sandbox.js";
export * from "./addresses.js";

export const PROTOCOL_VERSION = 1;

/**
 * True for a relative, forward-slash path that stays inside a page: no empty, `.` or `..` segment, no backslash,
 * colon (drive letters, streams) or NUL. One implementation for the server and for agents writing to disk.
 */
export function isSafePath(path: string): boolean {
  if (path === "" || path.startsWith("/") || /[\\:\0]/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** `UUID` v1-v8 as produced by `randomUUID()`; page ids are used to build folder names on agents. */
export const isUuid = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** Équipe: every member sees the project. Privé: its creator, the admins and the members chosen for it. */
export type ProjectVisibility = "team" | "private";

export interface Project {
  id: string;
  title: string;
  visibility: ProjectVisibility;
  /** Who created the project; absent for a design system's own project and for projects that predate accounts without SSO. */
  createdBy?: Person;
  /** Brief that becomes the first message of the project's first conversation. */
  instructions: string;
  /** Id of the shared design system the project follows, or null for none (its project style is then its whole style). */
  designSystem: string | null;
  /** The project agent serving it, once an agent has linked the project. */
  agent?: { id: string; machine: string; folder: string; status: AgentStatus };
  /** Effective takeover: whether the global agent may run the project's work, in new sessions, while its project agent is offline (`globalTakeoverOverride ?? Settings.globalTakeover`). */
  globalTakeover: boolean;
  /** The project's own choice; null follows the global setting. */
  globalTakeoverOverride: boolean | null;
  /** Link visitors in Écriture only: whether an agent serves the project now (the agent itself stays unnamed). */
  claudeAvailable?: boolean;
  /** The online agent that would run the project's work now (`GET /api/projects...`); absent when none can. */
  servedBy?: { id: string; machine: string; folder: string; kind: AgentKind; takeover: boolean };
  /** When the project was archived (ISO time): it is then read-only, hidden from sessions, and only it can be deleted. */
  archivedAt?: string;
  /** The viewer's level when it is below Écriture (absent means Écriture: admin, creator, or no accounts). */
  viewerLevel?: AccessLevel;
}

/** `PATCH /api/projects/:id`: any field may be sent alone. */
export interface UpdateProjectRequest {
  /** Rename the project (trimmed, 1 to `MAX_TITLE_LENGTH` characters). */
  title?: string;
  /** true / false overrides the global takeover setting for this project, null goes back to following it. */
  globalTakeoverOverride?: boolean | null;
  /** Switch between Équipe and Privé: its creator or an admin only. */
  visibility?: ProjectVisibility;
}

/**
 * What a member may do on a project: Lecture views, plays, previews and reads the history; Commentaire also comments;
 * Écriture does everything on its pages. Administrators and the creator are always at Écriture.
 */
export type AccessLevel = "read" | "comment" | "write";
export const ACCESS_LEVELS: readonly AccessLevel[] = ["read", "comment", "write"];
/** 0 for Lecture, 1 for Commentaire, 2 for Écriture: compares levels. */
export const levelRank = (level: AccessLevel): number => ACCESS_LEVELS.indexOf(level);
export const isAccessLevel = (value: unknown): value is AccessLevel => ACCESS_LEVELS.includes(value as AccessLevel);

/** A member with their own level on a project: lowered below Écriture on an Équipe project, chosen on a Privé one. */
export interface ProjectMember {
  person: Person;
  level: AccessLevel;
  /** Their working links on the project above their level: they keep working, and the creator may disable them. Empty for a viewer who cannot change levels. */
  aboveLinks: ShareLink[];
}

/** `PUT /api/projects/:id/members/:personId`. */
export interface SetMemberLevelRequest {
  level: AccessLevel;
}

/** `GET /api/projects/:id/sharing`: who may see the project and whether the viewer may change that. */
export interface ProjectSharing {
  visibility: ProjectVisibility;
  /** The viewer's own level on the project. */
  viewerLevel: AccessLevel;
  /** The members with a level of their own: the lowered ones (Équipe) or the chosen ones (Privé), the creator and the admins left out. */
  members: ProjectMember[];
  /** The accounts the creator could still give a level to; empty for a viewer who cannot change levels. */
  candidates: Person[];
  createdBy?: Person;
  /** True for the project's creator and the admins. */
  canChange: boolean;
  /** Active accounts: the "N personnes" of an Équipe project. */
  accountCount: number;
  /** The accounts that would no longer see the project if it became Privé: every active member but the creator. Empty when it already is. */
  wouldLoseAccess: Person[];
  /** The working links on the project made by those accounts: they keep working after the switch, and the creator may disable them. Empty for a viewer who cannot change levels. */
  lostAccessLinks: ShareLink[];
}

/** The answer to a member level change or removal: the links of that member now above their level. */
export interface MemberChangeResponse {
  links: ShareLink[];
}

/** The `code` of the 403 a person gets on a project they may not see; `creator` names who to ask. */
export const NO_ACCESS_CODE = "no-access";
export interface NoAccessResponse {
  error: string;
  code: typeof NO_ACCESS_CODE;
  creator?: Person;
}

/** The `code` of the 403 a member gets for an action above their level on a project they can see. */
export const INSUFFICIENT_LEVEL_CODE = "insufficient-level";
export interface InsufficientLevelResponse {
  error: string;
  code: typeof INSUFFICIENT_LEVEL_CODE;
  creator?: Person;
}

/** `PATCH /api/pages/:id`: rename the page. */
export interface UpdatePageRequest {
  title: string;
}

/** Longest project or page name accepted. */
export const MAX_TITLE_LENGTH = 120;

/** Instance-wide settings, `GET|PATCH /api/settings`. */
export interface Settings {
  /** Whether the global agent takes over a project's work while its project agent is offline, unless the project overrides it. */
  globalTakeover: boolean;
}

export interface CreateProjectRequest {
  title: string;
  /** Équipe when absent. */
  visibility?: ProjectVisibility;
  instructions?: string;
  designSystem?: string | null;
}

/** "creation": the first version of a page (new page, design system, page created by Claude); "terminal": a publish from the user's own Claude Code; "user": a change made by hand in Redline (e.g. switching the project's design system). */
export type VersionOrigin = "creation" | "thread" | "conversation" | "terminal" | "tweak" | "restore" | "user";

export const VERSION_ORIGINS: readonly VersionOrigin[] = ["creation", "thread", "conversation", "terminal", "tweak", "restore", "user"];

export interface PageVersionSummary {
  id: string;
  message: string;
  origin: VersionOrigin;
  /** Thread or conversation that produced the version (first thread of a batch); absent for other origins and for versions recorded before this field. */
  originId?: string;
  /** Title of that thread or conversation, as it was when the version was recorded. */
  originLabel?: string;
  /** The person who made the version, or whom Claude made it for (the requesting person of its run); absent for terminal publishes, versions from before the SSO and without SSO. */
  person?: Person;
  /** The link a version was made through, shown "Alix (lien)"; instead of `person`. */
  linkAuthor?: LinkAuthor;
  createdAt: string;
  /** Only in the answer to an agent's publish: the page had moved since `baseVersionId` and the changes were merged onto its current version. */
  merged?: boolean;
  /** Only in the answer to an agent's publish: the design system gaps of the new version, without the user's exceptions. */
  gaps?: Gap[];
}

/** Body of an agent's gap check: the page files of its working copy, analysed against the page's design system. */
export interface AgentGapsRequest {
  files: Record<string, string>;
}

export interface CreateVersionRequest {
  /** File path -> UTF-8 content. */
  files: Record<string, string>;
  message: string;
  origin: VersionOrigin;
  /**
   * `POST /agent-api/pages/:id/versions` only (required there): the version the files were checked out from. The server
   * records what changed relative to it on top of the page's current version, and answers 409 when the same file changed on both sides.
   */
  baseVersionId?: string;
  /** `/agent-api` only: the work item publishing; the server derives the version's origin id and label (thread or conversation title) from it. */
  workId?: string;
  /**
   * `/agent-api` only: the DESIGN.md of the working copy, sent when the session changed it. `base` is the DESIGN.md the
   * working copy started from; the server answers 409 when DESIGN.md changed meanwhile (nothing is published).
   */
  designMd?: { content: string; base: string };
  /** `/agent-api` only: the project style `tokens.css` of the working copy, sent when the session changed it; same `base` rule as `designMd`. */
  projectStyle?: { content: string; base: string };
  /** `/agent-api` terminal publishes only: the terminal session publishing (its folder labels the version). */
  terminalSessionId?: string;
  /**
   * Design system pages only: removing a token or a component that pages of a using project still reference is refused with the list
   * of pages, unless this is true (Claude asks the user first).
   */
  confirmRemovals?: boolean;
  /** Whether the project followed the design system draft when the page was checked out; the publish is refused when the setting changed since. */
  followsDraft?: boolean;
  /** `/agent-api` design system pages only: the changes the session made per component, recorded with the version. */
  changes?: ChangeRecordInput[];
}

// Per-artboard history (decision 3 of 2026-10-22). Storage is the page versions; these are derived views.

/** One state of one artboard file: a page version in which that file's content changed. */
export interface ArtboardVersion {
  /** The page version that introduced this content; pass it to the preview path and to restore. */
  versionId: string;
  /** Claude's run summary / terminal message; fixed texts "Artboard créé", "Version du … restaurée", "Remis depuis les artboards supprimés". */
  title: string;
  origin: VersionOrigin;
  originId?: string;
  originLabel?: string;
  person?: Person;
  /** Made through a share link: shown "Alix (lien)". */
  linkAuthor?: LinkAuthor;
  createdAt: string;
  /** The content the page shows now. At most one entry per artboard is current. */
  current: boolean;
  /** Design system and diffusion the version is drawn with (1 for versions from before diffusions); absent on a design system's own pages, which read the draft. */
  diffusion?: { designSystemTitle: string; number: number; /** Published while the project followed the draft: `number` is the diffusion the draft came after. */ onDraft?: boolean };
}

/** `GET /api/pages/:pageId/artboard-versions?file=<artboard file>` -> ArtboardVersion[], newest first (tweaks excluded). */
export const artboardVersionsPath = (pageId: string, file: string) => `/api/pages/${pageId}/artboard-versions?file=${encodeURIComponent(file)}`;

/** Path on the ARTBOARD origin that serves any file of a page as it was in a version (read-only preview, same sandbox as live artboards). */
export const versionPreviewPath = (pageId: string, versionId: string, file: string) => `/page-versions/${pageId}/${versionId}/${file}`;

/** An artboard that is no longer on the page, with what is needed to list it and to put it back. */
export interface DeletedArtboard {
  file: string;
  title?: string;
  /** Who removed it: sessions (threads, conversations, terminal) = "claude", undoing an action = "user". */
  deletedBy: "claude" | "user";
  origin: VersionOrigin;
  originId?: string;
  originLabel?: string;
  /** Who removed it, or whom Claude removed it for. */
  person?: Person;
  deletedAt: string;
  /** Last page version that still had it: preview it with `versionPreviewPath` for the thumbnail, and pass it to restore to put it back. */
  lastVersionId: string;
  width: number;
  height: number;
}

/** Body of `POST /api/pages/:pageId/artboards/restore`. */
export interface RestoreArtboardRequest {
  file: string;
  /** Put `file` back as it was in this page version (file content, and its manifest entry when it is not on the page now). Absent in that version = the artboard is removed. */
  versionId: string;
  /** IANA time zone used to write the date in the version message ("Version du 21 octobre à 14:32 restaurée"); default: the server's. */
  timeZone?: string;
}

export interface RestoreArtboardResponse {
  version: PageVersionSummary;
  /** To undo: POST the same request with `versionId = previousVersionId`. */
  previousVersionId: string;
}

/** `POST /api/pages/:id/fit-height`: saves the measured page height as the artboard's height in the manifest (one version, origin "user"). */
export interface FitArtboardHeightRequest {
  file: string;
  height: number;
}

/** Body of `POST /api/pages/:pageId/move-artboard` (and of the agent API's twin): move `file` to another page of the project, or to a new page. */

export type MoveArtboardRequest = { file: string; /** Agent API: the run whose own page lock may be passed. */ workId?: string } & ({ targetPageId: string } | { newPageTitle: string });

export interface MoveArtboardResponse {
  /** The page the artboard landed on (just created when the request had `newPageTitle`). */
  targetPage: Page;
  /** The version each page got. */
  sourceVersion: PageVersionSummary;
  targetVersion: PageVersionSummary;
}

export interface PageVersion {
  id: string;
  /** Maps each file path of the page to the content hash of its blob. */
  files: Record<string, string>;
}

export interface Page {
  id: string;
  projectId: string;
  title: string;
  /** Who made the page: a session through `create_page`, or the user. Pages from before this field are "user". */
  createdBy: PageCreator;
  /** The person who created the page, or whom Claude created it for; absent for pages from before the SSO and without SSO. */
  createdByPerson?: Person;
  version: PageVersion;
  /** Only on `GET /api/pages/:pageId`. */
  viewSettings?: PageViewSettings;
  /** Only on `GET /api/pages/:pageId`: the page belongs to a design system's own project (its `projectId` is the design system's id). */
  designSystem?: boolean;
  /** When the page was archived (ISO time): it is then read-only, out of the page lists and of sessions, and only it can be deleted. */
  archivedAt?: string;
  /** Who handles the page's new comments: "conversation" (default, they wait to be taken) or "agent". */
  commentMode: CommentMode;
  /** Only on a project's page list: the page's open threads. */
  openThreadCount?: number;
  /** Only on a project's page list: the open threads a conversation can take now (not taken, not waiting for an agent). */
  toTakeCount?: number;
}

/** The comment mode of a page: new threads wait to be taken by a Claude Code conversation, or go to the agent. */
export type CommentMode = "conversation" | "agent";

export const COMMENT_MODES: readonly CommentMode[] = ["conversation", "agent"];

/** Body of `POST /api/pages/:pageId/comment-mode`. */
export interface SetCommentModeRequest {
  mode: CommentMode;
}

/** Answer of `POST /api/pages/:pageId/comment-mode`: the page, and how many threads changed hands (left to the agent, or turned back to take). */
export type SetCommentModeResponse = Page & { movedThreads: number };

/** Body of `POST /api/threads/:threadId/hand-over` ("Confier à l'agent"): `confirm` says the member saw who took the thread and still hands it over. */
export interface HandOverRequest {
  confirm?: boolean;
}

/** Why `POST /api/threads/:threadId/hand-over` answered 409: no agent would take the project's work, or the thread is taken by someone else and the request was not confirmed. */
export interface HandOverRefusal {
  error: string;
  code: "no-agent" | "taken" | "not-open" | "already-agent";
  /** With `taken`: the take the member did not confirm over. */
  take?: ThreadTake;
}

/** Body of `POST /agent-api/pages/:pageId/hand-over-comments`: the running conversation message ("traite les commentaires") on that page. */
export interface HandOverCommentsRequest {
  workId: string;
}

/** What "traite les commentaires" in the web chat did: threads now the agent's, threads left alone (taken by someone), or why nothing was handed over. */
export interface HandOverCommentsResponse {
  handedOver: { threadId: string; number: number; target: string }[];
  leftAlone: OtherTake[];
  /** Set when no agent could take the work: nothing was handed over. */
  noAgent?: string;
}

/** An account's hold on a thread, made by `pending_comments`: it belongs to the account, whichever of its conversations answers. */
export interface ThreadTake {
  /** The account that took the thread; absent without SSO (the shared token is one account). */
  person?: Person;
  /** Folder of the conversation that took it, home shortened (`~/crm`). */
  folder: string;
  machine: string;
  /** When it was taken (ISO time). */
  takenAt: string;
  /** Another active account has the taker's display name: the card adds the e-mail to tell them apart. */
  sameName?: true;
  /** Set when the account took the thread over from someone else ("repris par"); `person` is absent when that someone had no account (no SSO). */
  takenOver?: { from?: Person };
}

/** What a system line of a thread records: how the thread changed hands, or who closed it. */
export type ThreadTraceKind = "handed-over" | "taken-over" | "released" | "resolved";

/**
 * A system line of a thread ("Pris par Victor, puis confié à l'agent par Vincent"). `taker` is the account that held the thread
 * before (absent when nobody did, or without SSO), `by` the person who acted (absent without SSO).
 */
export interface ThreadTrace {
  id: string;
  kind: ThreadTraceKind;
  taker?: Person;
  by?: Person;
  createdAt: string;
}

/** The line a trace shows, as the card and the tool answers say it. `name` turns a person into what is shown ("quelqu'un" when absent). */
export function threadTraceText(trace: Pick<ThreadTrace, "kind" | "taker" | "by">, name: (person: Person | undefined) => string): string {
  const taker = name(trace.taker);
  const by = name(trace.by);
  switch (trace.kind) {
    case "handed-over":
      return trace.taker ? `Pris par ${taker}, puis confié à l'agent par ${by}` : `Confié à l'agent par ${by}`;
    case "taken-over":
      return trace.taker ? `Pris par ${taker}, puis repris par ${by}` : `Repris à l'agent par ${by}`;
    case "released":
      return `Pris par ${taker}, puis libéré : ${taker} n'a plus accès`;
    case "resolved":
      return `Résolu par ${by}`;
  }
}

export type PageCreator = "claude" | "user";

/** `POST /agent-api/terminal-sessions/:id/heartbeat`: a terminal session says it is present. */
export interface TerminalHeartbeatRequest {
  folder: string;
  machine: string;
}

/** One comment waiting for a conversation to take it, as the agents screen shows it. */
export interface TerminalWaitingComment {
  author: string;
  /** When it was written (ISO time). */
  at: string;
  /** "accueil.html, the hero title" style label of what it is about. */
  target: string;
  text: string;
  /** Present when an account's conversation took the thread: the person's name ("" without sign-in) and the `~`-shortened folder. Absent: still to take. */
  taken?: { by: string; folder: string };
}

/** `GET /agent-api/terminal-comments`: the pages with threads to take or taken, read-only (nothing is taken). */
export interface TerminalCommentsPage {
  pageId: string;
  title: string;
  projectTitle: string;
  comments: TerminalWaitingComment[];
}

/**
 * `POST /agent-api/terminal-sessions/:id/take`: what a conversation takes for its account.
 * `pageId`: every thread to take of the page (and those waiting for an offline agent). `threadIds`: those threads, `takeOver` also taking
 * a thread another account took. Neither: nothing is taken and the answer is `CommentsOverview` (see `projectIds`).
 */
export interface TakeCommentsRequest {
  pageId?: string;
  threadIds?: string[];
  takeOver?: boolean;
  /** Without `pageId` and `threadIds`: the projects linked to the folder to list (a take is never made). */
  projectIds?: string[];
}

/** A thread given to a conversation; `message` is the text an agent session would receive. */
export interface TakenComment {
  threadId: string;
  pageId: string;
  pageTitle: string;
  /**
   * "new": taken just now; "taken": already taken by the account; "relaunch": taken by the account, a message waits since its last answer;
   * "waiting-agent": taken just now while it waited for an offline agent; "taken-over": taken from another account (or an idle agent session) just now.
   */
  state: "new" | "taken" | "relaunch" | "waiting-agent" | "taken-over";
  /** Where and when the account took it, for a thread it already had. */
  folder?: string;
  takenAt?: string;
  /** For a "taken-over" thread: who it was taken from. */
  from?: string;
  message: string;
}

/** A thread another account took, listed and not taken. */
export interface OtherTake {
  threadId: string;
  number: number;
  pageId: string;
  pageTitle: string;
  /** "dialogue.html, « Copier le lien »" style label of what it is about. */
  target: string;
  by: string;
  folder: string;
  takenAt: string;
}

/** A thread that could not be taken, with the reason. */
export interface RefusedThread {
  threadId: string;
  reason: string;
}

export interface TakeCommentsResponse {
  pageId?: string;
  title?: string;
  comments: TakenComment[];
  /** Threads of the page the account took from another folder (listed, not handled unless the person asks). */
  mineElsewhere: OtherTake[];
  /** Threads of the page taken by other accounts (never taken). */
  others: OtherTake[];
  refused: RefusedThread[];
}

/** One thread in the overview (nothing is taken). */
export interface OverviewThread {
  threadId: string;
  number: number;
  target: string;
}

export interface OverviewPage {
  pageId: string;
  title: string;
  toTake: OverviewThread[];
  /** Taken by the account from this folder: a relaunch waits when `relaunch` is set. */
  mine: (OverviewThread & { relaunch?: true })[];
  /** Taken by the account from another folder. */
  mineElsewhere: (OverviewThread & { folder: string; takenAt: string })[];
  others: (OverviewThread & { by: string; folder: string; takenAt: string })[];
  /** Queued for an agent that is offline, never started by it. */
  waitingAgent: OverviewThread[];
}

export interface OverviewProject {
  projectId: string;
  title: string;
  /** Pages of the project (archived ones left out). */
  pageCount: number;
  /** Set when the account lacks Écriture here: nothing of the project is listed. */
  refused?: string;
  /** Pages with something to say, in page order. */
  pages: OverviewPage[];
}

export interface CommentsOverview {
  projects: OverviewProject[];
}

/** `POST /agent-api/terminal-sessions/:id/release`: the account lets go of its takes. */
export interface ReleaseCommentsRequest {
  pageId?: string;
  threadIds?: string[];
}

export interface ReleaseCommentsResponse {
  released: { threadId: string; number: number; pageTitle: string }[];
  /** Threads asked for that the account did not hold. */
  notYours: string[];
}

/** `POST /agent-api/terminal-sessions/:id/pages`: this conversation published or checked out the page. */
export interface RememberPageRequest {
  pageId: string;
}

/** `GET /agent-api/terminal-sessions/:id/reminder`: the pages this conversation's folder published or checked out that have something waiting. */
export interface CommentsReminder {
  pages: { pageId: string; title: string; count: number }[];
}

/** A page a run created through `create_page`, shown as a link card under the answer. */
export interface CreatedPage {
  pageId: string;
  name: string;
  artboardCount: number;
}

export interface CreatePageRequest {
  title: string;
  /** File path -> UTF-8 content. */
  files: Record<string, string>;
}

/**
 * Version of the protocol between the agent host (the global `redline` command) and the workers of the installations: bump it when
 * the messages change. A host accepts workers of its version and of the previous one.
 */
export const HOST_PROTOCOL_VERSION = 1;

/** `GET /agent-api/instance`: the server's configuration, plus the host protocol of the CLI build it serves. */
export type RedlineInstanceResponse = ServerConfig & { hostProtocol: number };

/** `GET /api/config`. */
export interface ServerConfig {
  artboardOrigin: string;
  /** The Redline instance's name (for example "Lumora"); absent when the administrator set none. */
  redlineInstanceName?: string;
  /** The Redline version of the server. */
  version: string;
  /** Hash of the build the image carries; absent in development. */
  buildHash?: string;
}

/** Path segment before a capability in an artboard url: `<origin>/c/<capability>/pages/...`. */
export const ARTBOARD_CAPABILITY_SEGMENT = "c";

/** `GET /api/projects/:projectId/artboard-capability`: a signed viewing capability for the artboards of one project. */
export interface ArtboardCapability {
  capability: string;
  /** The capability stops working after this long; the app asks for a new one after `renewAfterMs`. */
  lifetimeMs: number;
  renewAfterMs: number;
}

/** `held`: a finished comment kept back ("Plus tard") until "Tout envoyer"; not yet sent to any session. */
/** "review" is "À relire": posted at Commentaire level, not sent to Claude until a member in Écriture sends it. */
export type ThreadStatus = "held" | "review" | "open" | "resolved";

/**
 * A rectangle a reviewer drew: in percent of an artboard, or in pixels of the page canvas (a canvas step).
 * An artboard zone follows the artboard's own size; a canvas zone sits at fixed canvas coordinates.
 */
export type ZoneRect = { space: "artboard"; xPct: number; yPct: number; wPct: number; hPct: number } | { space: "canvas"; x: number; y: number; w: number; h: number };

/** What a thread is about: an element of an artboard, a whole artboard, an element of the page canvas, or a zone. */
export type ThreadTarget =
  | {
      kind: "element";
      artboard: string;
      selector: string;
      elementName: string | null;
      xPct: number;
      yPct: number;
      rendering?: ThreadRendering;
      cell?: TweakValues;
      instanceState?: InstanceState[];
      sandbox?: SandboxTrial;
    }
  | { kind: "artboard"; artboard: string }
  | { kind: "canvas-element"; elementId: string; elementKind: ManifestElementKind; /** What the element shows now (`canvasElementSummary`); what it showed when the user commented it once the element is removed. */ elementSummary?: string }
  | ({ kind: "zone" } & (
      | { space: "artboard"; artboard: string; xPct: number; yPct: number; wPct: number; hPct: number; rendering?: ThreadRendering; cell?: TweakValues }
      | { space: "canvas"; x: number; y: number; w: number; h: number }
    ));

export const CANVAS_ELEMENT_KIND_LABELS: Record<ManifestElementKind, string> = {
  title: "Titre",
  text: "Texte",
  sticky: "Post-it",
  link: "Lien",
  image: "Image",
  shape: "Forme",
  arrow: "Flèche",
};

/** "accueil.html · bouton « Réserver ma place »", "accueil.html · Artboard entier", "Post-it · note-parcours". */
export function threadTargetLabel(target: ThreadTarget): string {
  switch (target.kind) {
    case "element":
      return target.sandbox ? `${target.artboard} · bac à sable` : `${target.artboard} · ${target.elementName ?? target.selector}`;
    case "artboard":
      return `${target.artboard} · Artboard entier`;
    case "canvas-element":
      return `${CANVAS_ELEMENT_KIND_LABELS[target.elementKind]} · ${target.elementId}`;
    case "zone":
      return target.space === "artboard" ? `${target.artboard} · Zone` : "Canevas · Zone";
  }
}

export interface Thread {
  id: string;
  pageId: string;
  /** Explicit target; for an element thread the flat fields below repeat it. */
  target: ThreadTarget;
  /** Per-page number shown on the pin and in the thread list; never reused. */
  number: number;
  /** Path of the artboard file the thread is pinned on. */
  artboard: string;
  /** CSS selector of the pinned element; may stop matching after edits. */
  selector: string;
  /** Fallback position, in percent of the artboard document size. */
  xPct: number;
  yPct: number;
  /** Short readable name of the commented element (role + visible text), computed by the artboard bridge; null on old threads. */
  elementName: string | null;
  /** Rendering of a responsive artboard the thread was pinned in; absent on other artboards. */
  rendering?: ThreadRendering;
  /** Tweak grid cell the thread was pinned in: the values of the grid's tweaks (tweak id to value); absent on other artboards. */
  cell?: TweakValues;
  /** Component instances that were in a state of their own (an open modal) when the thread was written; clicking the thread replays it. */
  instanceState?: InstanceState[];
  /** Written in the component's sandbox (not on its artboard): what the sandbox showed; clicking the thread opens the sandbox on it. */
  sandbox?: SandboxTrial;
  /** First line of the comment, kept visible when the thread is resolved. */
  title: string;
  body: string;
  /** When the thread was written (ISO time). */
  createdAt: string;
  /** The signed-in person who wrote `body` (the thread's first message, or the held comment); absent for comments from before the SSO and without SSO. */
  person?: Person;
  /** Set instead of `person` when `body` came through a share link. */
  linkAuthor?: LinkAuthor;
  /** Opened by Redline itself (signed "Redline"), for example when a diffusion removes something a page uses; no person wrote it. */
  automatic?: true;
  /** Opened from a finished review: when that review was finished (ISO time). */
  fromReviewAt?: string;
  /** Set on a request to the design system (a thread on a component's artboard, opened by a project's session). */
  request?: ThreadRequest;
  status: ThreadStatus;
  /** An account's take: a conversation of that account handles the thread (see `ThreadTake`). Absent when nobody or an agent handles it. */
  take?: ThreadTake;
  /** System lines (hand-over, takeover, release, resolution by someone else), oldest first. */
  traces?: ThreadTrace[];
  /** Who resolved the thread (set while it is resolved); absent without SSO, or when a run of the agent resolved it. */
  resolvedBy?: Person;
  /** When the thread was resolved (ISO time), while it is resolved. */
  resolvedAt?: string;
  /** Derived, never stored: an open thread nobody handles ("À prendre"), waiting for a conversation to take it. */
  toTake?: true;
  /** Derived, never stored: a message of a user waits for the account that took the thread since its last answer ("Relance pour <person>"). */
  relaunch?: true;
  /** Derived, never stored: a canvas-element thread whose element is absent from the page's current manifest. */
  removed?: true;
  /** Claude's answers, oldest first. */
  replies: ThreadReply[];
  /** Context of the thread's session after the last reply; absent before the first usage or after "Nouvelle session". */
  context?: ThreadContext;
  /** "summarizing" while the old session writes its summary; "ready" once the next reply starts a new session. */
  newSession?: "summarizing" | "ready";
}

interface CreateThreadCommon extends ModelChoice {
  body: string;
  /** Short name of the thread; defaults to the first line of the body. */
  title?: string;
  /** "Plus tard": store the comment without sending it. */
  held?: boolean;
  /** On a design system's page: the project it was opened from, whose agent runs the work (ignored when that project does not use it). */
  viaProjectId?: string;
  /** Through a generic share link: the name the visitor signs with (a personal link signs with its own name). */
  visitorName?: string;
}

/** A comment pinned on an element of an artboard. */
export interface CreateElementThreadRequest extends CreateThreadCommon {
  artboard: string;
  selector: string;
  xPct: number;
  yPct: number;
  /** Readable name of the element, e.g. `bouton « Continuer »`; at most `MAX_ELEMENT_NAME_LENGTH` characters. */
  elementName?: string;
  /** Rendering of a responsive artboard the comment was pinned in. */
  rendering?: ThreadRendering;
  /** Tweak grid cell the comment was pinned in (tweak id to value). */
  cell?: TweakValues;
  /** Instances that were in a state of their own when the comment was written (the bridge reports them with the pick). */
  instanceState?: InstanceState[];
  /** Pinned in the component's sandbox: the settings, states and slot texts it showed. */
  sandbox?: SandboxTrial;
}

/** A comment on a whole artboard: no element, no pin, no rendering. The artboard must be on the page. */
export interface CreateArtboardThreadRequest extends CreateThreadCommon {
  target: { kind: "artboard"; artboard: string };
}

/**
 * A comment on an element of the page canvas. The element must carry that id in the page's current manifest; the server fills its kind.
 * `elementKind` and `elementSummary` are read only by a review fetch, for a pin on an element deleted since: the thread is then opened as removed.
 */
export interface CreateCanvasElementThreadRequest extends CreateThreadCommon {
  target: { kind: "canvas-element"; elementId: string; elementKind?: ManifestElementKind; elementSummary?: string };
}

/** A comment on a rectangle a reviewer drew. Only a review fetch opens these: the public thread route refuses them. */
export interface CreateZoneThreadRequest extends CreateThreadCommon {
  target: Extract<ThreadTarget, { kind: "zone" }>;
}

export type CreateThreadRequest = CreateElementThreadRequest | CreateArtboardThreadRequest | CreateCanvasElementThreadRequest | CreateZoneThreadRequest;

export const MAX_ELEMENT_NAME_LENGTH = 200;

/** `PATCH /api/threads/:id`: edits a held comment. */
export interface UpdateThreadRequest {
  body: string;
}

/** `POST /api/pages/:pageId/send-held`: sends the held comments of that page as one message. Model and effort apply to it. */
export interface SendHeldRequest extends ModelChoice {
}

export interface SendHeldResponse {
  /** Held comments sent (0 when the page had none). */
  threads: number;
}

/** `POST /api/pages/:pageId/send-review`: sends "À relire" threads of that page to Claude as one message (every one of them when `threadIds` is absent). */
export interface SendReviewRequest extends ModelChoice {
  threadIds?: string[];
}

export interface SendReviewResponse {
  /** Threads sent (0 when none was À relire). */
  threads: number;
}

// Page manifest (ticket 19). Contract shared by the canvas, play mode, tweaks, design systems and MCP tools.

/** Path of the manifest inside a page's files. */
export const MANIFEST_PATH = "manifest.json";

/** Largest JSON request the server reads: a published version carries every file of the page (images and fonts go to the project assets instead). */
export const MAX_PAGE_BYTES = 10 * 1024 * 1024;

export const DEFAULT_ARTBOARD_WIDTH = 800;
export const DEFAULT_ARTBOARD_HEIGHT = 500;
/** Horizontal gap between artboards laid out automatically. */
export const ARTBOARD_GAP = 80;

/** The frame play mode draws around an artboard. An artboard without a frame is shown as is. */
export type ArtboardFrame = "phone" | "tablet" | "browser" | "paper";
export const ARTBOARD_FRAMES: readonly ArtboardFrame[] = ["phone", "tablet", "browser", "paper"];
/** Column grid drawn over an artboard when the viewer shows guides (canvas pixels). */
export interface ArtboardGuides {
  columns: number;
  gutter: number;
  margin: number;
  /** Height of the baseline grid; no baseline lines when absent. */
  baseline?: number;
}

/** Formats a responsive artboard can be rendered at. */
export type ResponsiveFormat = "desktop" | "tablet-landscape" | "tablet" | "mobile";
export const RESPONSIVE_FORMATS: Record<ResponsiveFormat, { label: string; width: number; height: number }> = {
  desktop: { label: "Desktop", width: 1440, height: 900 },
  "tablet-landscape": { label: "Tablette paysage", width: 1024, height: 768 },
  tablet: { label: "Tablette", width: 768, height: 1024 },
  mobile: { label: "Mobile", width: 390, height: 844 },
};
/** One rendering of a responsive artboard: its format and the viewport it is laid out in. */
export interface ArtboardRendering {
  format: ResponsiveFormat;
  width: number;
  /** Viewport height; the canvas shows the real height of the page once the bridge reported it. */
  height: number;
}
/** The rendering a thread is pinned in: its format and viewport width (what `renderingKey` / `renderingLabel` need). */
export type ThreadRendering = Pick<ArtboardRendering, "format" | "width">;
/** Identity of a rendering within its artboard. */
export const renderingKey = (rendering: ThreadRendering) => `${rendering.format}-${rendering.width}`;
/** "Desktop · 1440" */
export const renderingLabel = (rendering: ThreadRendering) => `${RESPONSIVE_FORMATS[rendering.format].label} · ${rendering.width}`;
/**
 * How a viewer sees a page, kept on the server per page: not part of a version, never sent to a session.
 * `hiddenFormats`: formats hidden in every responsive frame. `renderingOverrides[artboard file][renderingKey]`:
 * a frame's own choice (true = shown) for one rendering, which wins over the format's.
 * `gapExceptions`: keys of the design system gaps marked "Exception voulue" (hidden from the list and the counts).
 */
export interface PageViewSettings {
  hiddenFormats: ResponsiveFormat[];
  renderingOverrides: Record<string, Record<string, boolean>>;
  gapExceptions: string[];
}
export const EMPTY_VIEW_SETTINGS: PageViewSettings = { hiddenFormats: [], renderingOverrides: {}, gapExceptions: [] };

/** Padding of a responsive frame, and gap between its renderings (canvas pixels). */
export const RESPONSIVE_SPACING = 96;

export interface ManifestArtboard {
  /** Path of the HTML file; also the artboard's identity (threads reference it). */
  file: string;
  title?: string;
  /** Size and position on the canvas, in canvas pixels. */
  width: number;
  height: number;
  x: number;
  y: number;
  /** Declared `"height": "fit"`: the canvas sizes the artboard to the measured height of its page; `height` is the default until then. */
  fitHeight?: true;
  /** Declared frame in play mode; absent = shown as is. */
  frame?: ArtboardFrame;
  /** Text shown in the address bar of the `browser` frame; never invented. */
  url?: string;
  /** `fill`: in play mode the artboard fills the whole window (ignored on a phone); the canvas keeps the declared size. */
  expand?: "fill";
  guides?: ArtboardGuides;
  /** One HTML file rendered at several widths, side by side in one frame; `frame` is ignored. `width`/`height` then describe the frame with the declared heights. */
  responsive?: ArtboardRendering[];
  /** Tweak grid: the file rendered once per combination of up to three of its tweaks. `width`/`height` are the size of one cell. */
  matrix?: TweakGridDeclaration;
}

export const DEFAULT_TITLE_WIDTH = 1200;

/** Tallest page an artboard follows or saves (canvas pixels): beyond it, a page that grows with its own viewport would never stop. */
export const MAX_FIT_HEIGHT = 30000;

export const ANCHOR_SIDES = ["below", "rightOf"] as const;
export type AnchorSide = (typeof ANCHOR_SIDES)[number];
export const DEFAULT_ANCHOR_GAP = 40;

/**
 * Placement against another box (an artboard file or an element id): below it, left edges aligned, or right of it, top edges
 * aligned, `gap` canvas pixels away. The element's x and y are then computed on the canvas from the target's rendered size
 * (`placeAnchoredElements`); until then they read 0.
 */
export interface ElementAnchor {
  side: AnchorSide;
  target: string;
  gap: number;
}

/** Big group title above a row of artboards. */
export interface ManifestTitleElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "title";
  text: string;
  subtitle?: string;
  /** Maximum width in canvas pixels. */
  width: number;
  x: number;
  y: number;
}

/** Palette shared by sticky notes, text notes, shapes and arrows. The web package maps each name to its shades. */
export const PALETTE_COLORS = ["yellow", "orange", "pink", "green", "blue", "purple", "gray"] as const;
export type PaletteColor = (typeof PALETTE_COLORS)[number];

export const NOTE_SIZES = ["s", "m", "l"] as const;
export type NoteSize = (typeof NOTE_SIZES)[number];
/** Font size in canvas pixels of text notes and stickies, per size: large on purpose, to stay readable zoomed out. */
export const NOTE_FONT_SIZE: Record<NoteSize, number> = { s: 16, m: 18, l: 22 };

export const DEFAULT_TEXT_WIDTH = 360;
export const DEFAULT_STICKY_WIDTH = 240;

/** Prose with a fixed width; `color` tints the text. Limited markdown. */
export interface ManifestTextElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "text";
  text: string;
  width: number;
  size: NoteSize;
  color?: PaletteColor;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

/** Coloured paper for an open question or a reminder; `color` fills the background. Limited markdown. */
export interface ManifestStickyElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "sticky";
  text: string;
  width: number;
  size: NoteSize;
  color: PaletteColor;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

export const SHAPE_KINDS = ["rect", "ellipse"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const SHAPE_STYLES = ["outline", "fill"] as const;
export type ShapeStyle = (typeof SHAPE_STYLES)[number];

/** Frame around a group of variants or one detail, drawn under the artboards. `fill` is a light 15 % fill. */
export interface ManifestShapeElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "shape";
  shape: ShapeKind;
  style: ShapeStyle;
  color: PaletteColor;
  label?: string;
  width: number;
  height: number;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

export const DEFAULT_IMAGE_WIDTH = 400;

/** Image from the project assets (screenshot, reference), shown with its file name as caption. */
export interface ManifestImageElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "image";
  /** `assets/…` path of the project; never an external URL. */
  src: string;
  /** Width in canvas pixels; the height follows the image ratio. */
  width: number;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

export const LINK_CARD_WIDTH = 640;
export const LINK_CARD_HEIGHT = 112;

/** Link card (640x112) to another Redline page; opens in the same tab. */
export interface ManifestPageLinkElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "link";
  page: string;
  /** Artboard file of the target page: the card shows that artboard and opens the page centred on it. */
  file?: string;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

/** Link card (640x112) to an external URL, with the title Claude gives it; opens in a new tab. */
export interface ManifestUrlLinkElement {
  /** Target for arrows; unique across artboard files and element ids. */
  id?: string;
  kind: "link";
  url: string;
  title: string;
  x: number;
  y: number;
  anchor?: ElementAnchor;
}

export type ManifestLinkElement = ManifestPageLinkElement | ManifestUrlLinkElement;

export const ARROW_LINES = ["solid", "dashed"] as const;
export type ArrowLine = (typeof ARROW_LINES)[number];

/** End of an arrow: an artboard `file`, an element `id`, or a free canvas point. */
export type ArrowEnd = string | { x: number; y: number };

/** Arrow between two elements, drawn on their nearest edges. */
export interface ManifestArrowElement {
  kind: "arrow";
  id?: string;
  from: ArrowEnd;
  to: ArrowEnd;
  label?: string;
  color: PaletteColor;
  line: ArrowLine;
}

/** Decoration drawn on the canvas, written by Claude. Add a kind here and a parser in ELEMENT_PARSERS. */
export type ManifestElement = ManifestTitleElement | ManifestTextElement | ManifestStickyElement | ManifestShapeElement | ManifestImageElement | ManifestLinkElement | ManifestArrowElement;
export type ManifestElementKind = ManifestElement["kind"];

const MAX_SUMMARY_LENGTH = 120;

/** What a canvas element shows, in one line: its text, label, link target or image file ("" when it shows nothing). */
export function canvasElementSummary(element: ManifestElement): string {
  const quoted = (text: string | undefined) => {
    const line = (text ?? "").replace(/\s+/g, " ").trim();
    if (line === "") return "";
    return `« ${line.length > MAX_SUMMARY_LENGTH ? `${line.slice(0, MAX_SUMMARY_LENGTH)}…` : line} »`;
  };
  switch (element.kind) {
    case "title":
    case "text":
    case "sticky":
      return quoted(element.text);
    case "shape":
    case "arrow":
      return quoted(element.label);
    case "link":
      return "page" in element ? (element.file === undefined ? `link to page ${element.page}` : `link to artboard ${element.file} of page ${element.page}`) : element.url;
    case "image":
      return element.src;
  }
}

/** Play mode: clicking `selector` in artboard `from` goes to artboard `to`, of page `page` when given (a page of the same project), else of this page. */
export interface ManifestLink {
  from: string;
  selector: string;
  to: string;
  page?: string;
}

export type TweakType = "color" | "choice" | "toggle" | "range" | "count" | "text";

/** How a `choice` tweak is drawn: segmented buttons (default), a dropdown, or live thumbnails of the artboard. */
export type TweakDisplay = "buttons" | "dropdown" | "previews";
export const TWEAK_DISPLAYS: readonly TweakDisplay[] = ["buttons", "dropdown", "previews"];

/** What a tweak touches. The tweaks panel lists them in this order; a tweak without a scope counts as "page". */
export type TweakScope = "element" | "artboard" | "page";
export const TWEAK_SCOPES: readonly TweakScope[] = ["element", "artboard", "page"];

/** Declaration only; chosen values live in the page's tweaks file, never in the manifest. */
export interface ManifestTweak {
  id: string;
  type: TweakType;
  label: string;
  default?: string | number | boolean;
  /** `choice`: the choices. `color`: suggested colours. `text`: suggested phrasings. */
  options?: string[];
  /** `range` and `count` only. */
  min?: number;
  max?: number;
  /** `range` and `count`: shown after the value ("px", "cartes"). */
  unit?: string;
  /** `choice` only. */
  display?: TweakDisplay;
  /** `color` only: also offer a free colour picker next to the suggested `options`. */
  allowCustom?: boolean;
  scope?: TweakScope;
  /** Artboard file the tweak is shown on; page-level tweaks without it go on the first artboard. */
  artboard?: string;
}

export interface Manifest {
  /** Legacy: older guides asked for the page title here. It renames nothing (the page title is in the database), and a publish that changes it is refused. */
  title?: string;
  /** Id of the design system the page uses. */
  designSystem?: string;
  artboards: ManifestArtboard[];
  /** Ordered: drawn in list order. */
  elements: ManifestElement[];
  links: ManifestLink[];
  tweaks: ManifestTweak[];
}

const TWEAK_TYPES: readonly TweakType[] = ["color", "choice", "toggle", "range", "count", "text"];
const TWEAK_TYPE_ALIASES: Record<string, TweakType> = { boolean: "toggle", int: "count" };

function fail(message: string): never {
  throw new Error(`Invalid ${MANIFEST_PATH}: ${message}`);
}

function list(value: unknown, name: string): Record<string, unknown>[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(`${name} must be a list`);
  value.forEach((item, i) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) fail(`${name}[${i}] must be an object`);
  });
  return value as Record<string, unknown>[];
}

function str(item: Record<string, unknown>, key: string, name: string): string {
  const value = item[key];
  if (typeof value !== "string" || value === "") fail(`${name}.${key} must be a non-empty string`);
  return value;
}

/** A text field that may be left out (or empty); anything else than a string is refused. */
function optionalStr(item: Record<string, unknown>, key: string, name: string): string | undefined {
  const value = item[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") fail(`${name}.${key} must be a string`);
  return value === "" ? undefined : value;
}

function num(item: Record<string, unknown>, key: string, name: string, fallback: number, positive = false): number {
  const value = item[key];
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || (positive && value <= 0)) {
    fail(`${name}.${key} must be ${positive ? "a positive number" : "a number"}`);
  }
  return value;
}

function oneOf<T extends string>(item: Record<string, unknown>, key: string, name: string, allowed: readonly T[]): T | undefined {
  const value = item[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) fail(`${name}.${key} must be one of ${allowed.join(", ")}`);
  return value as T;
}

function arrowEnd(item: Record<string, unknown>, key: string, name: string): ArrowEnd {
  const value = item[key];
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const { x, y } = value as Record<string, unknown>;
    if (typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y)) return { x, y };
  }
  return fail(`${name}.${key} must be an element id or an {x, y} point`);
}

const ELEMENT_PARSERS: { [K in ManifestElementKind]: (item: Record<string, unknown>, name: string) => Extract<ManifestElement, { kind: K }> } = {
  title(item, name) {
    const title: ManifestTitleElement = {
      kind: "title",
      text: str(item, "text", name),
      width: num(item, "width", name, DEFAULT_TITLE_WIDTH, true),
      x: num(item, "x", name, 0),
      y: num(item, "y", name, 0),
    };
    const subtitle = optionalStr(item, "subtitle", name);
    if (subtitle) title.subtitle = subtitle;
    return title;
  },
  text(item, name) {
    const note: ManifestTextElement = {
      kind: "text",
      text: str(item, "text", name),
      width: num(item, "width", name, DEFAULT_TEXT_WIDTH, true),
      size: oneOf(item, "size", name, NOTE_SIZES) ?? "m",
      x: num(item, "x", name, 0),
      y: num(item, "y", name, 0),
    };
    const color = oneOf(item, "color", name, PALETTE_COLORS);
    if (color) note.color = color;
    return note;
  },
  sticky(item, name) {
    return {
      kind: "sticky",
      text: str(item, "text", name),
      width: num(item, "width", name, DEFAULT_STICKY_WIDTH, true),
      size: oneOf(item, "size", name, NOTE_SIZES) ?? "m",
      color: oneOf(item, "color", name, PALETTE_COLORS) ?? "yellow",
      x: num(item, "x", name, 0),
      y: num(item, "y", name, 0),
    };
  },
  shape(item, name) {
    const shape = oneOf(item, "shape", name, SHAPE_KINDS);
    if (!shape) fail(`${name}.shape must be one of ${SHAPE_KINDS.join(", ")}`);
    if (item.width === undefined) fail(`${name}.width must be a positive number`);
    if (item.height === undefined) fail(`${name}.height must be a positive number`);
    const element: ManifestShapeElement = {
      kind: "shape",
      shape,
      style: oneOf(item, "style", name, SHAPE_STYLES) ?? "outline",
      color: oneOf(item, "color", name, PALETTE_COLORS) ?? "gray",
      width: num(item, "width", name, 0, true),
      height: num(item, "height", name, 0, true),
      x: num(item, "x", name, 0),
      y: num(item, "y", name, 0),
    };
    const label = optionalStr(item, "label", name);
    if (label) element.label = label;
    return element;
  },
  image(item, name) {
    const src = str(item, "src", name);
    if (!src.startsWith("assets/") || src === "assets/" || src.split("/").some((part) => part === ".." || part === ".")) {
      fail(`${name}.src must be a path inside the project assets, like assets/screenshot.png`);
    }
    return {
      kind: "image",
      src,
      width: num(item, "width", name, DEFAULT_IMAGE_WIDTH, true),
      x: num(item, "x", name, 0),
      y: num(item, "y", name, 0),
    };
  },
  link(item, name) {
    const x = num(item, "x", name, 0);
    const y = num(item, "y", name, 0);
    if (item.page !== undefined) {
      if (item.url !== undefined) fail(`${name}.page and ${name}.url cannot be used together`);
      const page = str(item, "page", name);
      return item.file === undefined ? { kind: "link", page, x, y } : { kind: "link", page, file: str(item, "file", name), x, y };
    }
    if (item.file !== undefined) fail(`${name}.file needs ${name}.page`);
    if (item.url === undefined) fail(`${name}.page must be a non-empty string (or ${name}.url with ${name}.title)`);
    const url = str(item, "url", name);
    if (!/^https?:\/\/[^\s/]+/i.test(url)) fail(`${name}.url must be an http(s) address`);
    return { kind: "link", url, title: str(item, "title", name), x, y };
  },
  arrow(item, name) {
    const arrow: ManifestArrowElement = {
      kind: "arrow",
      from: arrowEnd(item, "from", name),
      to: arrowEnd(item, "to", name),
      color: oneOf(item, "color", name, PALETTE_COLORS) ?? "gray",
      line: oneOf(item, "line", name, ARROW_LINES) ?? "solid",
    };
    const label = optionalStr(item, "label", name);
    if (label) arrow.label = label;
    return arrow;
  },
};

/** `below` / `rightOf` and `gap` of an element; an anchored element has no x or y of its own. */
function parseAnchor(item: Record<string, unknown>, name: string, kind: ManifestElementKind): ElementAnchor | undefined {
  const sides = ANCHOR_SIDES.filter((side) => item[side] !== undefined);
  if (sides.length === 0) {
    if (item.gap !== undefined) fail(`${name}.gap needs below or rightOf`);
    return undefined;
  }
  if (kind === "title" || kind === "arrow") fail(`${name}.${sides[0]} is not available on ${kind === "title" ? "a title" : "an arrow"}`);
  if (sides.length > 1) fail(`${name}: below and rightOf cannot be used together`);
  const side = sides[0]!;
  for (const key of ["x", "y"]) if (item[key] !== undefined) fail(`${name}.${key} cannot be used with ${side}: the position is computed from its target`);
  const gap = item.gap;
  if (gap !== undefined && (typeof gap !== "number" || !Number.isFinite(gap) || gap < 0)) fail(`${name}.gap must be a number of 0 or more`);
  return { side, target: str(item, side, name), gap: (gap as number | undefined) ?? DEFAULT_ANCHOR_GAP };
}

function parseElement(item: Record<string, unknown>, name: string): ManifestElement {
  const kind = item.kind === undefined ? "title" : item.kind;
  if (typeof kind !== "string" || !Object.hasOwn(ELEMENT_PARSERS, kind)) {
    fail(`${name}.kind must be one of ${Object.keys(ELEMENT_PARSERS).join(", ")}`);
  }
  const anchor = parseAnchor(item, name, kind as ManifestElementKind);
  const element = ELEMENT_PARSERS[kind as ManifestElementKind](item, name);
  if (anchor && "x" in element && element.kind !== "title") element.anchor = anchor;
  if (item.id !== undefined) element.id = str(item, "id", name);
  return element;
}

/** Ids are unique across artboard files and element ids; an anchor never names an arrow nor loops. */
function checkElementIds(artboards: ManifestArtboard[], elements: ManifestElement[], elementsName: string): void {
  const known = new Set(artboards.map((artboard) => artboard.file));
  elements.forEach((element, i) => {
    if (element.id === undefined) return;
    if (known.has(element.id)) fail(`${elementsName}[${i}].id "${element.id}" is already used by an artboard file or another element`);
    known.add(element.id);
  });
  checkAnchors(elements, elementsName);
}

/**
 * Error message when an arrow end or an anchor names no artboard file nor element id, else null. Only checked at publish:
 * a stored manifest keeps reading when an artboard it names was deleted or moved (the arrow is not drawn, the element stays put).
 */
function unknownReferencesError({ artboards, elements }: Manifest): string | null {
  const known = new Set([...artboards.map((artboard) => artboard.file), ...elements.flatMap((element) => (element.id === undefined ? [] : [element.id]))]);
  const errors = elements.flatMap((element, i) => {
    const references = element.kind === "arrow" ? (["from", "to"] as const).map((key) => [key, element[key]] as const) : "anchor" in element && element.anchor ? [[element.anchor.side, element.anchor.target] as const] : [];
    return references.flatMap(([key, name]) => (typeof name === "string" && !known.has(name) ? [`elements[${i}].${key} names "${name}", which is not an artboard file or an element id`] : []));
  });
  return errors.length === 0 ? null : errors.join("; ");
}

/** An anchor never names an arrow, and anchors never loop. */
function checkAnchors(elements: ManifestElement[], elementsName: string): void {
  const arrows = new Set(elements.flatMap((element) => (element.kind === "arrow" && element.id !== undefined ? [element.id] : [])));
  const targetOf = new Map(elements.flatMap((element) => (element.id !== undefined && "anchor" in element && element.anchor ? [[element.id, element.anchor.target] as const] : [])));
  elements.forEach((element, i) => {
    if (!("anchor" in element) || !element.anchor) return;
    const { side, target } = element.anchor;
    const field = `${elementsName}[${i}].${side}`;
    if (arrows.has(target)) fail(`${field} names the arrow "${target}": anchor to an artboard or another element`);
    if (element.id === undefined) return;
    const chain = [element.id];
    for (let next = target; next !== undefined; next = targetOf.get(next)!) {
      chain.push(next);
      if (next === element.id) fail(`${field} forms a loop: ${chain.join(" → ")}`);
      if (!targetOf.has(next) || chain.length > elements.length + 1) break;
    }
  });
}

/** Error message when a manifest about to be saved does not parse or names an unknown artboard or element (arrow end, anchor), else null. */
export function savedManifestError(text: string): string | null {
  let parsed: Manifest;
  try {
    parsed = parseManifest(text);
  } catch (error) {
    return (error as Error).message;
  }
  const unknown = unknownReferencesError(parsed);
  return unknown ? `Invalid ${MANIFEST_PATH}: ${unknown}` : null;
}

/**
 * Error message when a manifest about to be published has `elements` entries without an `id` (every one is named by index and kind),
 * names an unknown artboard or element (arrow end, anchor), carries the legacy `notes` list, or does not parse, else null. Reading stays
 * lenient: stored manifests and the legacy `notes` list may lack ids, and may name an artboard deleted or moved since.
 */
export function publishManifestError(text: string): string | null {
  const invalid = savedManifestError(text);
  if (invalid) return invalid;
  const manifest = JSON.parse(text) as { elements?: Record<string, unknown>[]; notes?: unknown };
  if (manifest.notes !== undefined) return "notes is legacy: move these titles to elements, each with an id";
  const elements = manifest.elements ?? [];
  const missing = elements.flatMap((item, i) => (typeof item.id === "string" && item.id !== "" ? [] : [`elements[${i}] (${item.kind ?? "title"}) has no id`]));
  return missing.length === 0 ? null : missing.join("; ");
}

/**
 * A manifest as written (raw JSON) without the artboard `file`, which is being deleted or moved away: elements anchored to it
 * get the x and y they had (from its declared box), and arrows aiming at it go, so the page stays publishable.
 */
export function manifestWithoutArtboard<T extends { artboards?: { file: string }[]; elements?: Record<string, unknown>[] }>(raw: T, file: string): T {
  const box = parseManifest(JSON.stringify(raw)).artboards.find((artboard) => artboard.file === file);
  const elements = raw.elements?.flatMap((element): Record<string, unknown>[] => {
    if (element.kind === "arrow") return element.from === file || element.to === file ? [] : [element];
    const side = ANCHOR_SIDES.find((key) => element[key] === file);
    if (!side || !box) return [element];
    const { below: _below, rightOf: _rightOf, gap: rawGap, ...rest } = element;
    const gap = typeof rawGap === "number" ? rawGap : DEFAULT_ANCHOR_GAP;
    return [{ ...rest, ...(side === "below" ? { x: box.x, y: box.y + box.height + gap } : { x: box.x + box.width + gap, y: box.y }) }];
  });
  return { ...raw, artboards: (raw.artboards ?? []).filter((artboard) => artboard.file !== file), ...(elements ? { elements } : {}) };
}

function parseGuides(value: unknown, name: string): ArtboardGuides {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(`${name} must be an object`);
  const item = value as Record<string, unknown>;
  const required = (key: string, integer = false, positive = false): number => {
    const n = item[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || (positive && n === 0) || (integer && !Number.isInteger(n))) {
      fail(`${name}.${key} must be ${integer ? "a positive whole number" : positive ? "a positive number" : "a number of 0 or more"}`);
    }
    return n;
  };
  const guides: ArtboardGuides = { columns: required("columns", true, true), gutter: required("gutter"), margin: required("margin") };
  if (item.baseline !== undefined) guides.baseline = required("baseline", false, true);
  return guides;
}

const RESPONSIVE_FORMAT_NAMES = Object.keys(RESPONSIVE_FORMATS) as ResponsiveFormat[];

function parseRenderings(value: unknown, name: string): ArtboardRendering[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${name} must be a non-empty list of formats (${RESPONSIVE_FORMAT_NAMES.join(", ")})`);
  const seen = new Set<string>();
  return (value as unknown[]).map((entry, i) => {
    const entryName = `${name}[${i}]`;
    let rendering: ArtboardRendering;
    if (typeof entry === "string") {
      if (!RESPONSIVE_FORMAT_NAMES.includes(entry as ResponsiveFormat)) fail(`${entryName} must be one of ${RESPONSIVE_FORMAT_NAMES.join(", ")}`);
      const { width, height } = RESPONSIVE_FORMATS[entry as ResponsiveFormat];
      rendering = { format: entry as ResponsiveFormat, width, height };
    } else if (typeof entry === "object" && entry !== null && !Array.isArray(entry)) {
      const item = entry as Record<string, unknown>;
      if (item.device !== undefined) fail(`${entryName}.device was renamed to format (${RESPONSIVE_FORMAT_NAMES.join(", ")})`);
      if (!RESPONSIVE_FORMAT_NAMES.includes(item.format as ResponsiveFormat)) fail(`${entryName}.format must be one of ${RESPONSIVE_FORMAT_NAMES.join(", ")}`);
      const size = (key: "width" | "height") => {
        const n = item[key];
        if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) fail(`${entryName}.${key} must be a positive number`);
        return n as number;
      };
      rendering = { format: item.format as ResponsiveFormat, width: size("width"), height: size("height") };
    } else {
      return fail(`${entryName} must be a format name or {format, width, height}`);
    }
    if (seen.has(renderingKey(rendering))) fail(`${entryName} repeats ${renderingLabel(rendering)}`);
    seen.add(renderingKey(rendering));
    return rendering;
  });
}

export function parseManifest(text: string): Manifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail("not valid JSON");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("must be a JSON object");
  const root = raw as Record<string, unknown>;

  let nextX = 0;
  const artboards = list(root.artboards, "artboards").map((item, i): ManifestArtboard => {
    const name = `artboards[${i}]`;
    const width = num(item, "width", name, DEFAULT_ARTBOARD_WIDTH, true);
    const fitHeight = item.height === "fit";
    if (typeof item.height === "string" && !fitHeight) fail(`${name}.height must be a positive number or "fit"`);
    const artboard: ManifestArtboard = {
      file: str(item, "file", name),
      width,
      height: fitHeight ? DEFAULT_ARTBOARD_HEIGHT : num(item, "height", name, DEFAULT_ARTBOARD_HEIGHT, true),
      x: num(item, "x", name, nextX),
      y: num(item, "y", name, 0),
    };
    if (fitHeight) {
      if (item.responsive !== undefined || item.matrix !== undefined) fail(`${name}.height "fit" is only for a plain artboard: responsive renderings already follow their page, and a tweak grid has fixed cells`);
      artboard.fitHeight = true;
    }
    if (typeof item.title === "string") artboard.title = item.title;
    if (item.device !== undefined) fail(`${name}.device was renamed to frame (${ARTBOARD_FRAMES.map((f) => `"${f}"`).join(" | ")}; leave it out to show the artboard as is)`);
    if (item.frame !== undefined && !ARTBOARD_FRAMES.includes(item.frame as ArtboardFrame)) fail(`${name}.frame must be one of ${ARTBOARD_FRAMES.join(", ")}`);
    if (item.responsive !== undefined) {
      const renderings = parseRenderings(item.responsive, `${name}.responsive`);
      artboard.responsive = renderings;
      artboard.width = renderings.reduce((sum, r) => sum + r.width, 0) + RESPONSIVE_SPACING * (renderings.length + 1);
      artboard.height = Math.max(...renderings.map((r) => r.height)) + RESPONSIVE_SPACING * 2;
    } else if (item.frame !== undefined) {
      artboard.frame = item.frame as ArtboardFrame;
    }
    const url = optionalStr(item, "url", name);
    if (url !== undefined) {
      if (!artboard.responsive && artboard.frame !== "browser") fail(`${name}.url is only for artboards whose frame is browser`);
      artboard.url = url;
    }
    if (item.expand !== undefined) {
      if (item.expand !== "fill") fail(`${name}.expand must be "fill"`);
      artboard.expand = "fill";
    }
    if (item.guides !== undefined) artboard.guides = parseGuides(item.guides, `${name}.guides`);
    if (item.matrix !== undefined) {
      if (typeof item.matrix !== "object" || item.matrix === null || Array.isArray(item.matrix)) fail(`${name} (${artboard.file}).matrix must be an object`);
      if (artboard.responsive) fail(`${name} (${artboard.file}).matrix cannot be used with responsive`);
      artboard.matrix = item.matrix as TweakGridDeclaration;
    }
    nextX = artboard.x + artboard.width + ARTBOARD_GAP;
    return artboard;
  });

  if (root.notes !== undefined && root.elements !== undefined) fail("notes and elements cannot be used together; notes is replaced by elements");
  // Legacy `notes` are title elements.
  const elements =
    root.notes !== undefined
      ? list(root.notes, "notes").map((item, i) => parseElement({ ...item, kind: "title" }, `notes[${i}]`))
      : list(root.elements, "elements").map((item, i) => parseElement(item, `elements[${i}]`));

  checkElementIds(artboards, elements, root.notes !== undefined ? "notes" : "elements");

  const links = list(root.links, "links").map((item, i): ManifestLink => {
    const name = `links[${i}]`;
    const page = optionalStr(item, "page", name);
    return { from: str(item, "from", name), selector: str(item, "selector", name), to: str(item, "to", name), ...(page === undefined ? {} : { page }) };
  });

  const tweaks = list(root.tweaks, "tweaks").map((item, i): ManifestTweak => {
    const name = `tweaks[${i}]`;
    const declared = str(item, "type", name);
    const type = TWEAK_TYPE_ALIASES[declared] ?? declared;
    if (!TWEAK_TYPES.includes(type as TweakType)) fail(`${name}.type must be one of ${[...TWEAK_TYPES, ...Object.keys(TWEAK_TYPE_ALIASES)].join(", ")}`);
    if (item.display !== undefined && !TWEAK_DISPLAYS.includes(item.display as TweakDisplay)) fail(`${name}.display must be one of ${TWEAK_DISPLAYS.join(", ")}`);
    if (item.scope !== undefined && !TWEAK_SCOPES.includes(item.scope as TweakScope)) fail(`${name}.scope must be one of ${TWEAK_SCOPES.join(", ")}`);
    return { ...(item as unknown as ManifestTweak), id: str(item, "id", name), type: type as TweakType, label: str(item, "label", name) };
  });

  artboards.forEach((artboard, i) => {
    if (!artboard.matrix) return;
    const invalid = tweakGridError(artboard.matrix as Record<string, unknown>, tweaks, artboard.file, artboards[0]?.file);
    if (invalid) fail(`artboards[${i}] (${artboard.file}).${invalid}`);
  });

  const manifest: Manifest = { artboards, elements, links, tweaks };
  if (typeof root.title === "string") manifest.title = root.title;
  if (typeof root.designSystem === "string") manifest.designSystem = root.designSystem;
  return manifest;
}

/** Layout used when a page has no manifest: every HTML file, side by side at the default size. */
export function defaultManifest(paths: string[]): Manifest {
  const files = paths.filter((path) => path.endsWith(".html"));
  return parseManifest(JSON.stringify({ artboards: files.map((file) => ({ file })) }));
}

/** WebSocket path of the agent endpoint (outside the reverse proxy's protection; guarded by the token). */
export const AGENT_ENDPOINT = "/agent";

/** Where the server serves the CLI tarball. */
export const CLI_TARBALL_PATH = "/cli/redline-cli.tgz";

/** Header carrying the CLI's build hash on the agents' API; the server answers with `OUTDATED_HEADER` when it differs from its own. */
export const BUILD_HASH_HEADER = "x-redline-build";
export const OUTDATED_HEADER = "x-redline-outdated";

/** Command that installs the CLI served by the server at `origin`. */
export function cliUpdateCommand(origin: string): string {
  return `npm i -g ${origin}${CLI_TARBALL_PATH}`;
}

/** The command that sets up this server's instance on a computer: installs the global command when needed, then the instance. */
export function cliSetupCommand(origin: string, token: string): string {
  return `npx -y ${origin}${CLI_TARBALL_PATH} setup ${origin} --token ${token}`;
}

/** The command that moves a computer installed before instances to them. */
export function cliMigrateCommand(origin: string): string {
  return `npx -y ${origin}${CLI_TARBALL_PATH} migrate`;
}

/** The command that brings an instance's installation up to this server's version. */
export function redlineUpdateCommand(origin: string): string {
  return `redline update ${origin}`;
}

/** The name a computer gives this server's instance when the administrator set none: the first label of its address, skipping a leading `redline`. */
export function redlineInstanceFallbackName(origin: string): string {
  const labels = new URL(origin).hostname.split(".");
  return (labels[0] === "redline" && labels.length > 1 ? labels[1] : labels[0]) ?? "";
}

/** The word `redline link` and `--instance` take for an instance: its name, lowercased, without accents or punctuation. */
export function redlineInstanceHandle(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** What a refused agent runs: `migrate` when it was installed before instances (its hello has no host protocol), else `redline update`. */
export function refusedAgentCommand(origin: string, beforeInstallations: boolean): string {
  return beforeInstallations ? cliMigrateCommand(origin) : redlineUpdateCommand(origin);
}

/** WebSocket close codes sent by the server on the agent endpoint. */
export const AgentCloseCode = {
  /** Wrong token, or token regenerated while connected. */
  Unauthorized: 4401,
  /** The agent's protocol version is not the server's. */
  IncompatibleProtocol: 4426,
  /** Malformed first message. */
  BadHello: 4400,
  /** The hello names a project that does not exist. */
  UnknownProject: 4404,
  /** Another project agent already serves the project. */
  ProjectTaken: 4409,
} as const;

export type AgentKind = "project" | "global";

/** First message an agent sends after the socket opens. */
export interface AgentHello extends ModelChoice {
  type: "hello";
  token: string;
  protocolVersion: number;
  machine: string;
  folder: string;
  kind: AgentKind;
  /** The projects a project agent serves (the links recorded in its folder). */
  projectIds?: string[];
  /** The single project sent by agents built before a folder could serve several; read as `projectIds: [projectId]`. */
  projectId?: string;
  /** Hash of the CLI build the agent runs ("dev" from sources). */
  buildHash?: string;
  /** Host protocol of the build the agent runs; absent from a build installed before instances. */
  hostProtocol?: number;
}

/** The agent could not install the update; it keeps running its previous build. */
export interface AgentUpdateFailedMessage {
  type: "update-failed";
  message: string;
}

export type AgentToServerMessage = AgentHello | AgentWorkMessage | AgentUpdateFailedMessage;

/** Messages the server sends on the agent endpoint. */
export type ServerToAgentMessage =
  | { type: "welcome"; agentId: string; /** The agent's build differs from the server's. */ outdated?: boolean }
  | { type: "work"; item: WorkItem }
  /** Stop taking work, let the running sessions finish, reinstall the CLI from the server and restart. */
  | { type: "update" }
  | { type: "error"; code: "unauthorized" | "incompatible_protocol" | "bad_hello" | "unknown_project" | "project_taken"; message: string };

export type AgentStatus = "online" | "offline";

export interface AgentInfo extends ModelChoice {
  id: string;
  machine: string;
  folder: string;
  kind: AgentKind;
  status: AgentStatus;
  /** ISO timestamp of the last connection or disconnection. */
  lastSeenAt: string;
  /** Present when this connected agent runs another CLI build than the server's. */
  outdated?: true;
  /** The agent was asked to update and has not come back (or failed) yet: the server sends it no new work. */
  /** Host protocol of the build the agent runs; absent from a build installed before instances. */
  hostProtocol?: number;
  updating?: true;
  /** Why the last update failed; the agent kept running its previous build. */
  updateError?: string;
  /** The account whose token the agent connected with; its rights are the agent's. Absent without accounts. */
  launchedBy?: Person;
}

/** An agent the server refused for its protocol; listed until it connects again. */
export interface RefusedAgent {
  machine: string;
  folder: string;
  kind: AgentKind;
  /** Title of the project a project agent was serving. */
  project?: string;
  /** ISO time of the refusal. */
  refusedAt: string;
  /** Installed before instances (its hello has no host protocol): it needs `migrate`, not `redline update`. */
  beforeInstallations?: true;
}

export interface AgentTokenResponse {
  token: string;
}

// Tweaks (ticket 22). Declarations are in the manifest; chosen values are in the tweaks file.

/** Path of the tweaks file inside a page's files: a flat JSON object of tweak id to chosen value. */
export const TWEAKS_PATH = "tweaks.json";

export type TweakValue = string | number | boolean;
export type TweakValues = Record<string, TweakValue>;

export const DEFAULT_TWEAK_MIN = 0;
export const DEFAULT_TWEAK_MAX = 100;

/** Body of `POST /api/pages/:id/tweaks`: sets one tweak value and records a version with origin "tweak". */
export interface SetTweakRequest {
  id: string;
  value: TweakValue;
}

export function parseTweaks(text: string): TweakValues {
  const fail = (message: string): never => {
    throw new Error(`Invalid ${TWEAKS_PATH}: ${message}`);
  };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("not valid JSON");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return fail("must be a JSON object");
  for (const [id, value] of Object.entries(raw)) {
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      fail(`${id} must be a string, number or boolean`);
    }
  }
  return raw as TweakValues;
}

/** Error message when `value` does not fit the tweak's declaration, else null. */
export function tweakValueError(tweak: ManifestTweak, value: unknown): string | null {
  const min = tweak.min ?? DEFAULT_TWEAK_MIN;
  const max = tweak.max ?? DEFAULT_TWEAK_MAX;
  switch (tweak.type) {
    case "color":
      return typeof value === "string" && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value) ? null : "value must be a color like #1a2b3c";
    case "choice":
      return typeof value === "string" && (tweak.options ?? []).includes(value) ? null : "value must be one of the options";
    case "toggle":
      return typeof value === "boolean" ? null : "value must be a boolean";
    case "range":
    case "count":
      if (typeof value !== "number" || !Number.isFinite(value)) return "value must be a number";
      if (tweak.type === "count" && !Number.isInteger(value)) return "value must be an integer";
      return value >= min && value <= max ? null : `value must be between ${min} and ${max}`;
    case "text":
      return typeof value === "string" ? null : "value must be a string";
  }
}

function typeDefault(tweak: ManifestTweak): TweakValue {
  switch (tweak.type) {
    case "color":
      return tweak.options?.[0] ?? "#000000";
    case "choice":
      return tweak.options?.[0] ?? "";
    case "toggle":
      return false;
    case "range":
    case "count":
      return tweak.min ?? DEFAULT_TWEAK_MIN;
    case "text":
      return "";
  }
}

/** Value of every declared tweak: stored value, else declared default, else the type's default. Undeclared or invalid stored values are ignored. */
export const resolveTweakValues = (manifest: Manifest, stored: TweakValues): TweakValues => resolveDeclaredTweakValues(manifest.tweaks, stored);

/**
 * The values one artboard shows: every tweak of the page, where an id declared more than once takes this artboard's own
 * declaration, else the page-level one. A stored value its declaration does not accept falls back to that declaration's default.
 */
export function resolveArtboardTweakValues(manifest: Manifest, stored: TweakValues, file: string): TweakValues {
  const pageLevel = manifest.tweaks.filter((tweak) => tweak.artboard === undefined);
  const own = manifest.tweaks.filter((tweak) => tweak.artboard === file);
  return resolveDeclaredTweakValues([...manifest.tweaks, ...pageLevel, ...own], stored);
}

/** `resolveTweakValues` for a list of declarations; the last one wins when an id is declared twice. */
export function resolveDeclaredTweakValues(tweaks: readonly ManifestTweak[], stored: Readonly<Record<string, unknown>>): TweakValues {
  const values: TweakValues = {};
  for (const tweak of tweaks) {
    const candidates: unknown[] = [stored[tweak.id], tweak.default];
    values[tweak.id] =
      (candidates.find((v) => v !== undefined && tweakValueError(tweak, v) === null) as TweakValue | undefined) ?? typeDefault(tweak);
  }
  return values;
}

/** Files of a new page: a manifest with no artboard (the session that fills the page adds them). The title stays out: it lives with the page. */
export function starterPageFiles(designSystem?: string | null): Record<string, string> {
  const manifest = { ...(designSystem ? { designSystem } : {}), artboards: [] };
  return { [MANIFEST_PATH]: JSON.stringify(manifest, null, 2) };
}

export * from "./designSystem.js";
export * from "./tokens.js";
export * from "./projectFiles.js";
export * from "./hoverFinish.js";
export * from "./components.js";
export * from "./componentDefinition.js";
export * from "./instanceUses.js";
export * from "./instanceAnchor.js";
export * from "./instanceState.js";
export * from "./diffusion.js";
export * from "./projectDesignSystem.js";
export * from "./gaps.js";
export * from "./canvasAnchors.js";
export * from "./columnShift.js";
export * from "./arrowGeometry.js";
export * from "./layoutIssues.js";
export * from "./request.js";
export * from "./changeRecord.js";
export * from "./diffusionReview.js";
export * from "./componentComparison.js";
export * from "./links.js";
export * from "./changeReview.js";
