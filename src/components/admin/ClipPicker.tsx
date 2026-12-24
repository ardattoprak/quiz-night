"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { firstClip, fitClip, formatTime, moveEnd, moveStart, readTime, type Clip } from "@/core/youtube";
import { loadYouTubeApi, youtubeError, YT_STATE, type YTPlayer } from "@/lib/youtube-player";
import { useSay } from "@/lib/lang";

// Choosing a clip from a YouTube video without typing seconds: watch the
// video and press "starts here" and "ends here", then fine-tune by dragging
// the two handles. Every change plays the spot that changed.

interface Props {
  videoId: string;
  start: number;
  /** Null right after a link was pasted; a first clip is then suggested. */
  end: number | null;
  onChange: (clip: Clip) => void;
  onError: (message: string) => void;
}

const LENGTHS = [5, 8, 10, 15, 20];

export function ClipPicker({ videoId, start, end, onChange, onError }: Props) {
  const say = useSay();
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(start);
  // The clip while a handle is being dragged; saved when it is let go.
  const [drag, setDrag] = useState<Clip | null>(null);
  const stopAt = useRef<number | null>(null);
  const saved: Clip = { start, end: end ?? start + 10 };
  const clip = drag ?? saved;

  const latest = useRef({ start, onChange, onError });
  useEffect(() => {
    latest.current = { start, onChange, onError };
  });

  // A link was just pasted: suggest a clip once the video's length is known.
  useEffect(() => {
    if (end != null || !duration) return;
    latest.current.onChange(firstClip(start, duration));
    player.current?.seekTo(start, true);
  }, [end, start, duration]);

  useEffect(() => {
    let cancelled = false;
    const el = document.createElement("div");
    host.current?.appendChild(el);
    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const p = new YT.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, start: Math.floor(latest.current.start) },
        events: {
          onReady: () => {
            if (cancelled) return;
            setDuration(p.getDuration());
          },
          onError: (e) => latest.current.onError(youtubeError(e.data)),
        },
      });
      player.current = p;
    });
    const timer = setInterval(() => {
      const p = player.current;
      if (!p?.getCurrentTime) return;
      const t = p.getCurrentTime();
      setNow(t);
      if (stopAt.current != null && t >= stopAt.current && p.getPlayerState() === YT_STATE.playing) {
        stopAt.current = null;
        p.pauseVideo();
      }
    }, 100);
    return () => {
      cancelled = true;
      clearInterval(timer);
      player.current?.destroy();
      player.current = null;
      el.remove();
    };
  }, [videoId]);

  /** Plays from `from` and stops at the end of the clip. */
  const play = (from: number, c: Clip) => {
    stopAt.current = c.end;
    player.current?.seekTo(from, true);
    player.current?.playVideo();
  };
  const save = (c: Clip) => {
    setDrag(null);
    if (c.start !== start || c.end !== end) onChange(c);
  };
  const setStart = (sec: number) => {
    const c = moveStart(saved, sec, duration);
    save(c);
    play(c.start, c);
  };
  const setEnd = (sec: number) => {
    const c = moveEnd(saved, sec, duration);
    save(c);
    play(Math.max(c.start, c.end - 2), c);
  };

  const ready = duration > 0;
  const length = Math.round((clip.end - clip.start) * 10) / 10;

  return (
    <div className="flex flex-col gap-3">
      <div ref={host} className="aspect-video w-full overflow-hidden rounded-2xl bg-black [&>iframe]:h-full [&>iframe]:w-full" />

      <p className="text-sm text-cream/70">{say("Play the video to the scene, then press the two buttons below. No need to type seconds.")}</p>
      <div className="grid grid-cols-2 gap-2">
        <MarkButton
          disabled={!ready}
          onClick={() => {
            // Keeps playing, so the end can be marked in the same go.
            stopAt.current = null;
            save(moveStart(saved, now, duration));
          }}
          title={say("▶ Start here")}
          time={now}
        />
        <MarkButton
          disabled={!ready}
          onClick={() => {
            stopAt.current = null;
            player.current?.pauseVideo();
            save(moveEnd(saved, now, duration));
          }}
          title={say("⏹ End here")}
          time={now}
        />
      </div>

      {ready && (
        <div className="panel flex flex-col gap-3 p-3">
          <TrimBar
            clip={clip}
            saved={saved}
            duration={duration}
            now={now}
            onDrag={(c, at) => {
              setDrag(c);
              stopAt.current = null;
              player.current?.pauseVideo();
              player.current?.seekTo(at, false);
            }}
            onDrop={(side) => {
              if (!drag) return;
              save(drag);
              play(side === "start" ? drag.start : Math.max(drag.start, drag.end - 2), drag);
            }}
            onStep={(side, by) => (side === "start" ? setStart(saved.start + by) : setEnd(saved.end + by))}
          />
          <div className="grid grid-cols-2 items-center justify-items-center gap-2 sm:flex sm:justify-between">
            <TimeStepper label={say("Start")} value={clip.start} onStep={(by) => setStart(saved.start + by)} onSet={setStart} />
            <button
              type="button"
              onClick={() => play(clip.start, clip)}
              className="order-last col-span-2 rounded-full bg-frame px-4 py-2 font-display font-bold text-ink uppercase transition hover:brightness-105 active:translate-y-0.5 sm:order-none"
            >
              {say("▶ Watch the clip ·")} {length} {say("s")}
            </button>
            <TimeStepper label={say("End")} value={clip.end} onStep={(by) => setEnd(saved.end + by)} onSet={setEnd} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-cream/70">{say("Clip length:")}</span>
            {LENGTHS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={length === n}
                onClick={() => {
                  const c = fitClip({ start: saved.start, end: saved.start + n }, duration);
                  save(c);
                  play(Math.max(c.start, c.end - 2), c);
                }}
                className={`rounded-full border px-3 py-1 font-bold transition ${length === n ? "border-frame bg-frame/25" : "border-veil/20 hover:bg-veil/10"}`}
              >
                {n} {say("s")}
              </button>
            ))}
            {length > 60 && <span className="text-xs text-cream/60">{say("A long clip can slow the game down.")}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function MarkButton({ title, time, ...props }: { title: string; time: number; disabled: boolean; onClick: () => void }) {
  const say = useSay();
  return (
    <button
      type="button"
      {...props}
      className="flex flex-col items-center gap-0.5 rounded-2xl border-2 border-frame bg-frame/15 px-2 py-3 text-sm font-bold transition hover:bg-frame/30 sm:text-base active:translate-y-0.5 disabled:opacity-50"
    >
      <span>{title}</span>
      <span className="text-sm font-normal text-cream/70 tabular-nums">{say("now at")} {formatTime(time)}</span>
    </button>
  );
}

function TimeStepper({ label, value, onStep, onSet }: { label: string; value: number; onStep: (by: number) => void; onSet: (sec: number) => void }) {
  const say = useSay();
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const sec = text == null ? null : readTime(text);
    setText(null);
    if (sec != null && sec !== value) onSet(sec);
  };
  return (
    <div className="flex items-center gap-1 sm:gap-1.5">
      <StepButton label={say("{label}: half a second back", { label })} onClick={() => onStep(-0.5)}>
        −
      </StepButton>
      <label className="flex flex-col items-center">
        <span className="text-xs text-cream/60">{label}</span>
        <input
          className="w-16 rounded-lg sm:w-20 bg-transparent text-center font-bold tabular-nums"
          value={text ?? formatTime(value)}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          inputMode="decimal"
        />
      </label>
      <StepButton label={say("{label}: half a second forward", { label })} onClick={() => onStep(0.5)}>
        +
      </StepButton>
    </div>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="size-8 shrink-0 rounded-full sm:size-9 bg-veil/10 text-lg font-bold hover:bg-veil/20">
      {children}
    </button>
  );
}

type Side = "start" | "end";

/** The part of the video around the clip, with a handle on each end. */
function TrimBar({
  clip,
  saved,
  duration,
  now,
  onDrag,
  onDrop,
  onStep,
}: {
  clip: Clip;
  saved: Clip;
  duration: number;
  now: number;
  onDrag: (clip: Clip, at: number) => void;
  onDrop: (side: Side) => void;
  onStep: (side: Side, by: number) => void;
}) {
  const say = useSay();
  const track = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Side | null>(null);
  // Zoomed in on the saved clip, so it does not shift under a finger that is dragging.
  const pad = Math.max(5, (saved.end - saved.start) * 0.75);
  const from = Math.max(0, saved.start - pad);
  const to = Math.min(duration, saved.end + pad);
  const pct = (sec: number) => `${Math.min(100, Math.max(0, ((sec - from) / (to - from)) * 100))}%`;

  const handle = (side: Side) => {
    const value = clip[side];
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={side === "start" ? say("Start of the clip") : say("End of the clip")}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={value}
        aria-valuetext={formatTime(value)}
        className={`absolute inset-y-0 z-10 flex w-7 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-lg bg-frame text-ink shadow-md ${held === side ? "ring-4 ring-frame/40" : ""}`}
        style={{ left: pct(value) }}
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(side);
        }}
        onPointerMove={(e) => {
          if (held !== side || !track.current) return;
          const box = track.current.getBoundingClientRect();
          const sec = from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from);
          const next = fitClip(side === "start" ? { start: Math.min(sec, saved.end - 1), end: saved.end } : { start: saved.start, end: sec }, duration);
          onDrag(next, next[side]);
        }}
        onPointerUp={() => {
          setHeld(null);
          onDrop(side);
        }}
        onPointerCancel={() => {
          setHeld(null);
          onDrop(side);
        }}
        onKeyDown={(e: KeyboardEvent) => {
          const by = e.key === "ArrowLeft" ? -0.5 : e.key === "ArrowRight" ? 0.5 : 0;
          if (!by) return;
          e.preventDefault();
          onStep(side, by);
        }}
      >
        <span aria-hidden>⋮</span>
        {held === side && (
          <span className="absolute -top-8 rounded-md bg-ink px-2 py-0.5 text-sm font-bold whitespace-nowrap text-white tabular-nums">{formatTime(value)}</span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="px-3.5">
        <div ref={track} className="relative h-12 rounded-lg bg-veil/15">
          <div className="absolute inset-y-0 bg-frame/35" style={{ left: pct(clip.start), right: `calc(100% - ${pct(clip.end)})` }} />
          {now >= from && now <= to && <div className="absolute inset-y-0 w-0.5 bg-bad" style={{ left: pct(now) }} />}
          {handle("start")}
          {handle("end")}
        </div>
      </div>
      <div className="flex justify-between px-1 text-xs text-cream/50 tabular-nums">
        <span>{formatTime(from)}</span>
        <span>{say("drag the yellow ends")}</span>
        <span>{formatTime(to)}</span>
      </div>
    </div>
  );
}
