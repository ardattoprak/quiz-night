import { describe, expect, it } from "vitest";
import { firstClip, fitClip, formatTime, moveEnd, moveStart, readTime } from "@/core/youtube";

describe("clip times", () => {
  it("writes and reads minutes and seconds", () => {
    expect(formatTime(92)).toBe("1:32");
    expect(formatTime(92.5)).toBe("1:32.5");
    expect(formatTime(59.96)).toBe("1:00");
    expect(formatTime(3723)).toBe("1:02:03");
    expect(readTime("1:32.5")).toBe(92.5);
    expect(readTime("1:32,5")).toBe(92.5);
    expect(readTime("92")).toBe(92);
    expect(readTime("1:02:03")).toBe(3723);
    for (const bad of ["", "abc", "1:", "1:2:3:4", "-5", "1.5:10"]) expect(readTime(bad)).toBeNull();
  });

  it("suggests a short clip for a long video and all of a short one", () => {
    expect(firstClip(92, 1400)).toEqual({ start: 92, end: 102 });
    expect(firstClip(0, 22)).toEqual({ start: 0, end: 22 });
    expect(firstClip(1395, 1400)).toEqual({ start: 1395, end: 1400 });
  });

  it("keeps a clip inside the video and within the allowed length", () => {
    expect(fitClip({ start: -3, end: 5 }, 100)).toEqual({ start: 0, end: 5 });
    expect(fitClip({ start: 99.8, end: 130 }, 100)).toEqual({ start: 99, end: 100 });
    expect(fitClip({ start: 0, end: 5000 }, 5000)).toEqual({ start: 0, end: 600 });
  });

  it("moves the start, and the whole clip when it goes elsewhere", () => {
    const clip = { start: 100, end: 110 };
    expect(moveStart(clip, 104, 1400)).toEqual({ start: 104, end: 110 });
    expect(moveStart(clip, 95, 1400)).toEqual({ start: 95, end: 110 });
    expect(moveStart(clip, 300, 1400)).toEqual({ start: 300, end: 310 });
    expect(moveStart(clip, 20, 1400)).toEqual({ start: 20, end: 30 });
    // A long clip is still fine-tuned in place.
    expect(moveStart({ start: 17, end: 137 }, 16.5, 1400)).toEqual({ start: 16.5, end: 137 });
  });

  it("moves the end, also for a long clip", () => {
    const clip = { start: 100, end: 110 };
    expect(moveEnd(clip, 107, 1400)).toEqual({ start: 100, end: 107 });
    expect(moveEnd(clip, 220, 1400)).toEqual({ start: 100, end: 220 });
    expect(moveEnd(clip, 50, 1400)).toEqual({ start: 40, end: 50 });
  });
});
