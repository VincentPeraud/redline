import { useCallback, useEffect, useState } from "react";

/** Set on <html> while the review is in full screen: the stylesheet hides the question panel. */
const ATTRIBUTE = "data-review-fullscreen";

/**
 * The review in full screen: the browser's full screen on the whole document (so menus and popovers keep showing) when it allows it,
 * otherwise (iPhone, an embedded browser such as Synapse's) the same layout inside the window. Esc leaves either.
 */
export function useFullscreen(): { on: boolean; toggle: () => void } {
  const [on, setOn] = useState(() => document.documentElement.hasAttribute(ATTRIBUTE));
  const apply = useCallback((next: boolean) => {
    document.documentElement.toggleAttribute(ATTRIBUTE, next);
    setOn(next);
  }, []);
  useEffect(() => {
    // Leaving the browser's full screen (Esc, the browser's own control) leaves the layout too.
    const onChange = () => !document.fullscreenElement && apply(false);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !document.fullscreenElement && apply(false);
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [apply]);
  // Leaving the review screen never leaves the panel hidden elsewhere.
  useEffect(() => () => document.documentElement.removeAttribute(ATTRIBUTE), []);
  const toggle = useCallback(() => {
    if (document.documentElement.hasAttribute(ATTRIBUTE)) {
      apply(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      return;
    }
    apply(true);
    if (document.fullscreenEnabled) void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, [apply]);
  return { on, toggle };
}
