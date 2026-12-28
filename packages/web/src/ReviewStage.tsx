import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openedArtboard, openedMemberOf, stepIsCanvasOnly, stepIsChoice, stepIsGroup, variantLetter, variantRemoved, versionPreviewPath, type ChangeReview, type ChangeReviewMember, type ChangeReviewStep } from "@redline/shared";
import { useAnnouncedZoom } from "./announcedZoom.js";
import { ArtboardIframe, useArtboardOrigin } from "./artboardCapability.js";
import { useFitHeight } from "./useFitHeight.js";
import { PlayFrame } from "./PlayFrame.js";
import { presentationOf } from "./playFrames.js";
import { openingZoom, reviewFit, stepZoom, zoomTagLabel, MAX_REVIEW_ZOOM, MIN_REVIEW_ZOOM, type ReviewZoom } from "./reviewZoom.js";
import { relativeTime } from "./relativeTime.js";
import { TweaksPanel } from "./TweaksPanel.js";
import { PinHint, PinLayer, type PinsController } from "./ReviewPins.js";
import { ReviewCanvas } from "./ReviewCanvas.js";
import { firstCanvasFrame, hasCanvasView } from "./reviewMixed.js";
import { ReviewZoomBar, ARTBOARD_ZOOM_BAR_ASIDE_ROOM, ARTBOARD_ZOOM_BAR_ROOM } from "./ReviewZoomBar.js";
import { type StepControls } from "./useReviewControls.js";
import { cx } from "./ui/index.js";
import { formatWhen } from "./reviewView.js";
import styles from "./ReviewScreen.module.css";

/** What a device frame draws outside the viewport (a shadow ring), which the stage padding does not count. */
const DEVICE_BEZEL: Partial<Record<string, number>> = { phone: 10, tablet: 14 };
/** Space kept above Claude's first frame when the stage scrolls to it. */
const SCROLL_LEAD = 72;


/** The artboard of the step at full size, in the same frame and fit as Present, with the Tweaks panel over its right side. */
export function ReviewStage({
  review,
  step,
  example,
  modified,
  controls,
  openedMember,
  onOpenMember,
  canvasShown,
  onShowCanvas,
  pins,
  phone,
}: {
  pins: PinsController;
  phone: boolean;
  review: ChangeReview;
  /** What the stage shows: the step, or the artboard of its group that was opened. */
  step: ChangeReviewStep;
  example: ChangeReviewStep;
  modified: boolean;
  controls: StepControls;
  openedMember: number | undefined;
  onOpenMember: (member: number | undefined) => void;
  /** The canvas view of a mixed step is on screen (`step` is then the canvas seen as a step). */
  canvasShown: boolean;
  onShowCanvas: (shown: boolean) => void;
}) {
  const origin = useArtboardOrigin(review.projectId);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [bridgeEpoch, setBridgeEpoch] = useState(0);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && (event.data as { type?: string }).type === "redline:ready") setBridgeEpoch((epoch) => epoch + 1);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => {
    if (bridgeEpoch > 0) frame.current?.contentWindow?.postMessage({ type: "redline:set-tweaks", values: controls.values }, "*");
  }, [controls.values, bridgeEpoch]);
  // The elements Claude points at: framed and numbered in the declared order (the same on every artboard of a group, before and after).
  const targetsKey = JSON.stringify(example.targets ?? []);
  useEffect(() => {
    if (bridgeEpoch === 0) return;
    const markers = (JSON.parse(targetsKey) as string[]).map((selector, index) => ({ number: index + 1, selector }));
    frame.current?.contentWindow?.postMessage({ type: "redline:set-compare-markers", visible: controls.markersShown && markers.length > 0, markers }, "*");
  }, [targetsKey, controls.markersShown, bridgeEpoch]);
  const stepKey = `${review.id}/${step.id}/${step.pageId}/${step.artboard}`;
  const entry = useFitHeight(step.artboardEntry, frame, `${stepKey}/${controls.showBefore ? "before" : "after"}`);
  /** The stage's own padding keeps the artboard off its edges, so the fit takes the space inside it. */
  const shown = entry && presentationOf(entry, controls.framed, windowWidth, entry.responsive ? controls.rendering : undefined);
  const presentation = shown && { ...shown, stagePadding: DEVICE_BEZEL[shown.frame] ?? 0 };
  // The zoom of the step: chosen once it is measured (fitted when the whole artboard stays readable), then by the person.
  const [zoomState, setZoomState] = useState<{ key: string; opening: "natural" | "fit"; zoom: ReviewZoom }>();
  const zoomKey = `${stepKey}/${presentation ? `${presentation.viewport.width}x${presentation.viewport.height}/${presentation.frame}` : ""}`;
  // On a phone the bar is not offered: the step keeps today's fit.
  const measuredOpening = presentation && size.width > 0 ? (phone ? "natural" : openingZoom(presentation, size)) : undefined;
  useEffect(() => {
    if (measuredOpening && zoomState?.key !== zoomKey) setZoomState({ key: zoomKey, opening: measuredOpening, zoom: measuredOpening });
  }, [measuredOpening, zoomKey, zoomState?.key]);
  const zoom = zoomState?.key === zoomKey ? zoomState.zoom : (measuredOpening ?? "natural");
  // Scrolling or not changes the stage padding, so the measured stage: the decision holds until the window, the zoom or the layout change.
  const scrollDecision = useRef<{ key: string; scrolling: boolean }>();
  const decisionKey = [zoomKey, String(zoom), `${window.innerWidth}x${window.innerHeight}`, controls.tweaksOpen, controls.showBefore, modified, openedMember, canvasShown, phone].join("/");
  const held = scrollDecision.current?.key === decisionKey ? scrollDecision.current.scrolling : undefined;
  const fitted = presentation && reviewFit(presentation, size, zoom, held);
  if (fitted && size.width > 0 && held === undefined) scrollDecision.current = { key: decisionKey, scrolling: fitted.scroll !== null };
  const scale = fitted?.scale ?? 1;
  useAnnouncedZoom(scale);
  const scrolling = fitted?.scroll ?? null;
  // A tall artboard opens on Claude's first frame, once per step: switching Avant / Après reloads the iframe but keeps the scroll position.
  const openedOn = useRef<string>();
  // A zoom from the bar keeps the point in the middle of the stage in the middle: its place on the artboard is noted before the zoom.
  const anchor = useRef<{ x: number; y: number }>();
  const setZoom = (next: ReviewZoom) => {
    const area = stage.current?.getBoundingClientRect();
    const shownBox = viewport.current?.getBoundingClientRect();
    anchor.current = area && shownBox ? { x: (area.left + area.width / 2 - shownBox.left) / scale, y: (area.top + area.height / 2 - shownBox.top) / scale } : undefined;
    // The person chose the view: the step no longer jumps to Claude's first frame.
    openedOn.current = stepKey;
    setZoomState((current) => current && { ...current, zoom: next });
  };
  useLayoutEffect(() => {
    const point = anchor.current;
    anchor.current = undefined;
    const area = stage.current;
    if (!point || !area || !viewport.current) return;
    const areaBox = area.getBoundingClientRect();
    const shownBox = viewport.current.getBoundingClientRect();
    area.scrollLeft += shownBox.left + point.x * scale - (areaBox.left + areaBox.width / 2);
    area.scrollTop += shownBox.top + point.y * scale - (areaBox.top + areaBox.height / 2);
  }, [scale, zoomState]);
  const firstTarget = example.targets?.[0];
  useEffect(() => {
    if (bridgeEpoch === 0 || !scrolling || !firstTarget || openedOn.current === stepKey) return;
    const onLocated = (event: MessageEvent) => {
      const data = event.data as { type?: string; selector?: string; top?: number };
      if (event.source !== frame.current?.contentWindow || data.type !== "redline:located" || data.selector !== firstTarget) return;
      openedOn.current = stepKey;
      const area = stage.current;
      if (area) area.scrollTop = Math.max(0, (viewport.current?.offsetTop ?? 0) + (data.top ?? 0) * scale - SCROLL_LEAD);
    };
    window.addEventListener("message", onLocated);
    frame.current?.contentWindow?.postMessage({ type: "redline:locate", selector: firstTarget }, "*");
    return () => window.removeEventListener("message", onLocated);
  }, [bridgeEpoch, scrolling, firstTarget, stepKey, scale]);
  const canvasOnly = stepIsCanvasOnly(step);
  const zoomBarShown = !canvasOnly && !!fitted?.zoomable && !phone;
  const hasCanvas = hasCanvasView(example);
  const viewsStrip = hasCanvas && !stepIsGroup(example) && example.artboardEntry !== undefined;
  return (
    <main className={cx(styles.stage, stepIsGroup(example) && styles.stageGroup, stepIsChoice(example) && styles.stageChoice, viewsStrip && styles.stageMixed, scrolling && styles.stageScroll)}>
      {stepIsChoice(example) ? (
        <div className={styles.variantHead}>
          <VariantTabs example={example} openedMember={openedMember} onOpenMember={onOpenMember} />
      {canvasOnly && (
        <span data-testid="review-canvas-tag" className={styles.tag}>
          Canevas de la page · {step.pageTitle}
        </span>
      )}
      {controls.showBefore && step.baselineAt && (
        <span data-testid="review-before-tag" className={styles.tag}>
          Avant · version du {formatWhen(step.baselineAt)}, avant la série
        </span>
      )}
      {modified && !controls.showBefore && (
        <span data-testid="review-modified-tag" className={styles.tag}>
          Nouvelle version{step.modifiedBy ? ` de ${step.modifiedBy}` : ""} depuis ta revue{step.modifiedAt ? ` · ${relativeTime(step.modifiedAt)}` : ""}
        </span>
      )}
        </div>
      ) : (
        <>
      {canvasOnly && (
        <span data-testid="review-canvas-tag" className={styles.tag}>
          Canevas de la page · {step.pageTitle}
        </span>
      )}
      {controls.showBefore && step.baselineAt && (
        <span data-testid="review-before-tag" className={styles.tag}>
          Avant · version du {formatWhen(step.baselineAt)}, avant la série
        </span>
      )}
      {modified && !controls.showBefore && (
        <span data-testid="review-modified-tag" className={styles.tag}>
          Nouvelle version{step.modifiedBy ? ` de ${step.modifiedBy}` : ""} depuis ta revue{step.modifiedAt ? ` · ${relativeTime(step.modifiedAt)}` : ""}
        </span>
      )}
        </>
      )}
      <div className={styles.shotBody}>
      <div ref={stage} className={cx(styles.shotArea, scrolling && styles.shotAreaScroll, !scrolling && !phone && styles.shotAreaHinted, !scrolling && zoomBarShown && !pins.finished && size.width < ARTBOARD_ZOOM_BAR_ASIDE_ROOM && styles.shotAreaHintedRaised)} tabIndex={scrolling ? 0 : undefined} aria-label={scrolling ? "Artboard, fais défiler pour tout voir" : undefined}>
        {scrolling && presentation && (
          <div className={cx(styles.sizeTag, (modified || (controls.showBefore && step.baselineAt)) && styles.sizeTagLow)} data-testid="review-scroll-tag">
            <span>{zoomTagLabel(scrolling, scale, presentation.viewport)}</span>
          </div>
        )}
        {canvasOnly ? (
          step.canvas && origin ? <ReviewCanvas step={step} origin={origin} stage={size} pins={pins} phone={phone} markersShown={controls.markersShown} firstFrame={firstCanvasFrame(example)} /> : null
        ) : entry && presentation && fitted && origin ? (
          <div className={scrolling ? styles.tallWrap : styles.flatWrap}>
            <PlayFrame frame={presentation.frame} url={entry.url}>
              <div ref={viewport} className={styles.viewport} style={{ width: fitted.viewport.width * fitted.scale, height: fitted.viewport.height * fitted.scale }}>
                <ArtboardIframe
                  ref={frame}
                  title={`Revue / ${step.artboard}`}
                  src={controls.showBefore && step.baselineVersionId ? `${origin}${versionPreviewPath(step.pageId, step.baselineVersionId, step.artboard)}` : `${origin}/pages/${step.pageId}/${step.artboard}`}
                  sandbox="allow-scripts"
                  className={styles.frame}
                  style={{ width: fitted.viewport.width, height: fitted.viewport.height, transform: `scale(${fitted.scale})` }}
                />
                <PinLayer frame={frame} bridgeEpoch={bridgeEpoch} size={{ width: fitted.viewport.width * fitted.scale, height: fitted.viewport.height * fitted.scale }} example={example} shown={step} pins={pins} phone={phone} />
              </div>
            </PlayFrame>
          </div>
        ) : entry ? null : (
          <p className={styles.hint}>Cet artboard n'existe plus · {step.artboard}</p>
        )}
        <PinHint pins={pins} phone={phone} sticky={scrolling !== null} aside={zoomBarShown && size.width < ARTBOARD_ZOOM_BAR_ROOM && size.width >= ARTBOARD_ZOOM_BAR_ASIDE_ROOM} />
      </div>
      {zoomBarShown && (
        <ReviewZoomBar
          label="Zoom de l'artboard"
          testId="review-artboard-zoom"
          percent={scale}
          canZoomOut={scale > MIN_REVIEW_ZOOM}
          canZoomIn={scale < MAX_REVIEW_ZOOM}
          onZoomOut={() => setZoom(stepZoom(scale, -1))}
          onZoomIn={() => setZoom(stepZoom(scale, 1))}
          onValue={() => setZoom(zoomState?.opening ?? "natural")}
          raised={!pins.finished && size.width < ARTBOARD_ZOOM_BAR_ASIDE_ROOM}
        >
          <button type="button" className={cx(styles.canvasZoomReset, zoom === "fit" && styles.canvasZoomOn)} aria-pressed={zoom === "fit"} title="Voir tout l'artboard" onClick={() => setZoom("fit")}>
            Ajuster
          </button>
          <button type="button" className={cx(styles.canvasZoomReset, zoom === "width" && styles.canvasZoomOn)} aria-pressed={zoom === "width"} title="Prendre toute la largeur, en faisant défiler vers le bas" onClick={() => setZoom("width")}>
            Largeur
          </button>
          <button type="button" className={cx(styles.canvasZoomReset, zoom !== "fit" && zoom !== "width" && Math.abs(scale - 1) < 0.005 && styles.canvasZoomOn)} aria-pressed={zoom !== "fit" && zoom !== "width" && Math.abs(scale - 1) < 0.005} title="Taille réelle" onClick={() => setZoom(1)}>
            100 %
          </button>
        </ReviewZoomBar>
      )}
      </div>
      {stepIsChoice(example) && !phone && <p className={styles.variantKeys}>Touches {example.variants!.map((_, index) => <kbd key={index}>{index + 1}</kbd>)} pour basculer</p>}
      {viewsStrip && origin && <ViewsStrip example={example} origin={origin} canvasShown={canvasShown} onShowCanvas={onShowCanvas} />}
      {stepIsGroup(example) && <GroupThumbnails example={example} origin={origin} openedMember={openedMember} onOpenMember={onOpenMember} canvas={hasCanvas ? { shown: canvasShown, onShow: onShowCanvas } : undefined} />}
      {controls.tweaksOpen && controls.tweaks.length > 0 && (
        <aside aria-label="Tweaks" className={styles.tweaks}>
          <div className={styles.tweaksHead}>
            <strong>Tweaks</strong>
            <span>Ces réglages restent dans ta revue : rien n'est enregistré sur la page.</span>
          </div>
          <TweaksPanel theme="dark" tweaks={controls.tweaks} values={controls.values} onChange={controls.setValue} previews={entry && origin ? { pageId: step.pageId, artboardOrigin: origin, artboard: entry } : undefined} />
        </aside>
      )}
    </main>
  );
}

/** The variants of a choice step as tabs above the artboard: A, B... in declaration order; one is on screen at a time. */
function VariantTabs({ example, openedMember, onOpenMember }: { example: ChangeReviewStep; openedMember: number | undefined; onOpenMember: (member: number | undefined) => void }) {
  const shown = openedArtboard(example, openedMember);
  return (
    <div className={styles.variantTabs}>
      <div role="tablist" aria-label="Variantes" className={cx(styles.seg, styles.variantSeg)}>
        {example.variants!.map((variant, index) => (
          <button
            key={variant.artboard}
            type="button"
            role="tab"
            aria-selected={variant.artboard === shown}
            className={cx(styles.segButton, styles.variantTab, variant.artboard === shown && styles.segButtonOn, variantRemoved(example, variant.artboard) && styles.variantGone)}
            onClick={() => onOpenMember(openedMemberOf(example, variant.artboard))}
          >
            {variantLetter(index)} · {variant.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The views of a mixed step: its artboard and the canvas, as the "Canevas" thumbnail next to it. */
function ViewsStrip({ example, origin, canvasShown, onShowCanvas }: { example: ChangeReviewStep; origin: string; canvasShown: boolean; onShowCanvas: (shown: boolean) => void }) {
  return (
    <div role="group" aria-label="Vues de l'étape" data-testid="review-views" className={styles.viewsStrip}>
      <button type="button" aria-pressed={!canvasShown} className={cx(styles.viewThumb, !canvasShown && styles.viewThumbOn)} onClick={() => onShowCanvas(false)}>
        <span className={styles.viewPreview}>
          <Thumbnail member={example} origin={origin} />
        </span>
        <span>
          {example.pageTitle} · {example.artboardTitle}
        </span>
      </button>
      <button type="button" aria-pressed={canvasShown} className={cx(styles.viewThumb, canvasShown && styles.viewThumbOn)} onClick={() => onShowCanvas(true)}>
        <span className={cx(styles.viewPreview, styles.canvasPreview)} />
        <span>Canevas</span>
      </button>
    </div>
  );
}

/** The thumbnails shown before "+ N autres" (two rows of four, the last cell being the "+ N autres" tile). */
const THUMBNAILS_SHOWN = 7;

/** The other artboards of a group as clickable thumbnails: a click shows one large, "Revenir à l'exemple" goes back. */
function GroupThumbnails({ example, origin, openedMember, onOpenMember, canvas }: { example: ChangeReviewStep; origin: string; openedMember: number | undefined; onOpenMember: (member: number | undefined) => void; canvas?: { shown: boolean; onShow: (shown: boolean) => void } }) {
  const [all, setAll] = useState(false);
  const members = example.others!;
  const hidden = !all && members.length > THUMBNAILS_SHOWN + 1 ? members.length - THUMBNAILS_SHOWN : 0;
  const shown = members.map((member, index) => ({ member, index })).slice(0, hidden > 0 ? THUMBNAILS_SHOWN : members.length);
  const openedTitle = canvas?.shown ? `Canevas de la page ${example.pageTitle}` : openedMember === undefined ? undefined : `${members[openedMember]!.pageTitle} · ${members[openedMember]!.artboardTitle}`;
  return (
    <section data-testid="review-others" className={styles.others}>
      <div className={styles.othersHead}>
        <h3>
          {openedTitle
            ? `Affiché : ${openedTitle}`
            : `Exemple : ${example.pageTitle} · ${example.artboardTitle}. Même changement sur ${members.length} autre${members.length > 1 ? "s" : ""} artboard${members.length > 1 ? "s" : ""} (un clic l'affiche en grand)`}
        </h3>
        {openedTitle && (
          <button type="button" className={cx(styles.panelButton, styles.backToExample)} onClick={() => onOpenMember(undefined)}>
            Revenir à l'exemple
          </button>
        )}
      </div>
      <div className={styles.grid}>
        {shown.map(({ member, index }) => (
          <button
            key={`${member.pageId}/${member.artboard}`}
            type="button"
            aria-pressed={index === openedMember}
            title={`${member.pageTitle} · ${member.artboardTitle}`}
            className={cx(styles.thumb, index === openedMember && styles.thumbOpened)}
            onClick={() => onOpenMember(index)}
          >
            <Thumbnail member={member} origin={origin} />
            <span>
              {member.pageTitle} · {member.artboardTitle}
            </span>
            {member.modified && <span className={cx(styles.chip, styles.chipChanged, styles.thumbChip)}>Modifié depuis ta revue</span>}
          </button>
        ))}
        {hidden > 0 && (
          <button type="button" className={styles.thumb} onClick={() => setAll(true)}>
            <span className={styles.thumbPreview} />
            <span>+ {hidden} autres</span>
          </button>
        )}
        {canvas && (
          <button type="button" aria-pressed={canvas.shown} className={cx(styles.thumb, canvas.shown && styles.thumbOpened)} onClick={() => canvas.onShow(true)}>
            <span className={cx(styles.thumbPreview, styles.canvasPreview)} />
            <span>Canevas</span>
          </button>
        )}
      </div>
    </section>
  );
}

/** A live, scaled and inert view of the artboard in a 16:9 box. */
function Thumbnail({ member, origin }: { member: Pick<ChangeReviewMember, "pageId" | "artboard" | "artboardEntry">; origin: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const entry = member.artboardEntry;
  const size = entry && (entry.responsive?.[0] ?? entry);
  const scale = size && width > 0 ? Math.min(width / size.width, (width * 9) / 16 / size.height) : 0;
  return (
    <span ref={box} className={styles.thumbPreview}>
      {size && origin && scale > 0 && (
        <ArtboardIframe
          title={`Miniature / ${member.artboard}`}
          src={`${origin}/pages/${member.pageId}/${member.artboard}`}
          sandbox="allow-scripts"
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          className={styles.thumbFrame}
          style={{ width: size.width, height: size.height, transform: `scale(${scale})` }}
        />
      )}
    </span>
  );
}

