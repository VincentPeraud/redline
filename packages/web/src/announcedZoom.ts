import { useEffect } from "react";

/** Attribute of `<html>` holding the largest zoom shown on screen (1 = 100 %). Synapse's browser reads it: keep the name in step with its `PreviewSharpness`. */
export const ZOOM_ATTRIBUTE = "data-canvas-zoom";

/** The zoom of every mounted canvas, stage or panel. */
const shown = new Map<symbol, number>();

/** Records one surface's zoom (`undefined`: it is gone) and returns the attribute's value, or `null` when nothing is shown. */
export function announceZoom(surface: symbol, zoom: number | undefined): string | null {
  if (zoom === undefined) shown.delete(surface);
  else shown.set(surface, zoom);
  return shown.size === 0 ? null : String(Math.round(Math.max(...shown.values()) * 1000) / 1000);
}

function write(value: string | null): void {
  if (value === null) document.documentElement.removeAttribute(ZOOM_ATTRIBUTE);
  else document.documentElement.setAttribute(ZOOM_ATTRIBUTE, value);
}

/**
 * Tells the browser around the page how much its artboards are enlarged. WebKit stretches the pixels it already drew when a scaled artboard holds
 * a composited element (animation, backdrop-filter), which looks blurry; a WebKit host that knows the zoom can draw the page finer.
 */
export function useAnnouncedZoom(zoom: number): void {
  useEffect(() => {
    const surface = Symbol("zoom");
    write(announceZoom(surface, zoom));
    return () => write(announceZoom(surface, undefined));
  }, [zoom]);
}
