import { describe, expect, it } from "vitest";
import { announceZoom } from "../src/announcedZoom.js";

describe("zoom announced on the page for the browser around it", () => {
  it("announces the largest zoom shown, and nothing once every surface is gone", () => {
    const left = Symbol("left");
    const right = Symbol("right");
    expect(announceZoom(left, 0.5)).toBe("0.5");
    expect(announceZoom(right, 2.90001)).toBe("2.9");
    expect(announceZoom(left, 1)).toBe("2.9");
    expect(announceZoom(right, undefined)).toBe("1");
    expect(announceZoom(left, undefined)).toBeNull();
  });
});
