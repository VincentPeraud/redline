import { createContext, useContext } from "react";
import { cellText, renderingLabel, sandboxTrialText, type ManifestTweak, type Thread } from "@redline/shared";
import { FlaskIcon } from "./SandboxCard.js";
import styles from "./Thread.module.css";

/** The tweaks of an artboard of the page: a toggle value in a grid cell reads with its label ("Icône : non"). */
export const ArtboardTweaksContext = createContext<(file: string) => readonly ManifestTweak[]>(() => []);

/** "Mobile · 390": the rendering of a responsive artboard the thread is pinned in; "vu en Hover · Outlined": its tweak grid cell. */
export function RenderingChip({ thread }: { thread: Pick<Thread, "artboard" | "rendering" | "cell"> }) {
  const tweaksOf = useContext(ArtboardTweaksContext);
  return (
    <>
      {thread.rendering && (
        <span data-testid="thread-rendering" className={styles.renderingChip}>
          {renderingLabel(thread.rendering)}
        </span>
      )}
      {thread.cell && (
        <span data-testid="thread-cell" className={styles.renderingChip}>
          vu en {cellText(thread.cell, tweaksOf(thread.artboard))}
        </span>
      )}
    </>
  );
}

/** "Vu en bac à sable : secondary · lg · Contenu « … »": what the component sandbox showed when the thread was written in it. */
export function SandboxSeen({ thread }: { thread: Pick<Thread, "artboard" | "sandbox"> }) {
  const tweaksOf = useContext(ArtboardTweaksContext);
  if (!thread.sandbox) return null;
  const text = sandboxTrialText(thread.sandbox, tweaksOf(thread.artboard));
  return (
    <div data-testid="thread-sandbox" className={styles.sandboxSeen}>
      <span className={styles.sandboxSeenIcon}>
        <FlaskIcon />
      </span>
      <span>Vu en bac à sable{text ? ` : ${text}` : ""}</span>
    </div>
  );
}
