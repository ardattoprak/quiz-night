import { describe, expect, it } from "vitest";
import { hasProof, proofOf, type Game, type ProofMedia } from "@/core/types";

const proof = (over: Partial<ProofMedia>): ProofMedia => ({
  media_type: "none", media_url: null, youtube_id: null, youtube_start: null, youtube_end: null, media_duration_sec: null, ...over,
});
const game = (p: ProofMedia | null) => ({ reveal: { proof: p } }) as Pick<Game, "reveal">;

describe("proof scenes", () => {
  it("ignores a scene whose type was picked but never filled in", () => {
    expect(proofOf(game(proof({ media_type: "video_upload" })))).toBeNull();
    expect(proofOf(game(proof({ media_type: "image_upload" })))).toBeNull();
    expect(proofOf(game(proof({ media_type: "youtube" })))).toBeNull();
    expect(hasProof({ reveal_media_type: "video_upload", reveal_media_url: null, reveal_youtube_id: null })).toBe(false);
  });

  it("returns a scene that can be played", () => {
    const clip = proof({ media_type: "youtube", youtube_id: "abc", media_duration_sec: 9 });
    const upload = proof({ media_type: "video_upload", media_url: "https://x/y.mp4" });
    expect(proofOf(game(clip))).toEqual(clip);
    expect(proofOf(game(upload))).toEqual(upload);
    expect(hasProof({ reveal_media_type: "youtube", reveal_media_url: null, reveal_youtube_id: "abc" })).toBe(true);
  });

  it("handles a game without a reveal or a proof", () => {
    expect(proofOf({ reveal: null })).toBeNull();
    expect(proofOf(game(null))).toBeNull();
  });
});
