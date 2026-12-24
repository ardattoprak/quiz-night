"use client";

import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { releasable, runClip, type Deck } from "@/core/clip-sync";
import { hasMedia, isVideo, type MediaRef } from "@/core/types";
import { onSoundChange, serverSoundSettings, setVolume, soundSettings, toggleVideoSound, videoVolume } from "@/lib/sound";
import { loadYouTubeApi, youtubeError, YT_STATE, type YTPlayer } from "@/lib/youtube-player";
import { useSay } from "@/lib/lang";

// Shows a question's image, uploaded video or YouTube clip. With `startsAtMs`
// the video starts at that server time on every screen and stops when its
// slot ends, whatever the local buffering did (core/clip-sync.ts). `standby`
// gets a clip ready before its start is known. With neither, the video simply
// gets controls.

type Media = MediaRef & { media_duration_sec?: number | null };

interface Props {
  media: Media;
  startsAtMs?: number | null;
  now?: () => number;
  /** Load the clip and hold it on its first frame until `startsAtMs` arrives. */
  standby?: boolean;
  /** Keep the sound off (the host's console). */
  silent?: boolean;
  /** The clip has ended and only its last frame is left: nothing to hear or read, so all the room is the picture's. */
  over?: boolean;
  className?: string;
  onDuration?: (seconds: number) => void;
  onError?: (message: string) => void;
}

export function QuestionMedia({ media, className = "", ...rest }: Props) {
  const say = useSay();
  if (media.media_type === "none" || (!media.media_url && !media.youtube_id)) return null;
  return (
    <div className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl ${isVideo(media) ? "bg-black" : "bg-black/40"} ${className}`}>
      {(media.media_type === "image_upload" || media.media_type === "image_url") && (
        <>
          {/* The picture itself, blurred, instead of grey bars beside it. */}
          <div
            className="absolute -inset-10 bg-cover bg-center opacity-70 blur-2xl"
            style={{ backgroundImage: `url(${JSON.stringify(media.media_url ?? "")})` }}
            aria-hidden
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={media.media_url ?? ""}
            alt={say("Picture for the question")}
            className="relative min-h-0 w-full flex-1 object-contain"
            onError={() => rest.onError?.(say("The picture did not load; check the link."))}
          />
        </>
      )}
      <MediaBoundary key={media.youtube_id ?? media.media_url}>
        {media.media_type === "video_upload" && media.media_url && <VideoMedia src={media.media_url} media={media} {...rest} />}
        {media.media_type === "youtube" && media.youtube_id && <YouTubeMedia media={media} {...rest} />}
      </MediaBoundary>
    </div>
  );
}

function Broken() {
  const say = useSay();
  return <p className="p-6 text-center text-white">{say("The video did not open; the game goes on.")}</p>;
}

/** A video that breaks must not take the whole game screen down with it. */
class MediaBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Broken /> : this.props.children;
  }
}

/** At the top of the picture: subtitles run along the bottom. */
function SoundBlocked({ onClick }: { onClick: () => void }) {
  const say = useSay();
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-3 right-3 z-10 rounded-full bg-frame px-4 py-2 font-display font-bold text-ink uppercase shadow-lg"
    >
      {say("🔊 Turn on sound")}
    </button>
  );
}

function useVideoVolume() {
  return videoVolume(useSyncExternalStore(onSoundChange, soundSettings, serverSoundSettings));
}

/** Volume for the game's videos, above the picture so it is never near the subtitles; it applies to every video. */
function VolumeBar({ onUnmute }: { onUnmute: () => void }) {
  const say = useSay();
  const volume = useVideoVolume();
  const pct = Math.round(volume * 100);
  return (
    <div className="flex w-full shrink-0 items-center gap-3 bg-white/20 px-3 py-1.5 text-white">
      <button
        type="button"
        onClick={() => {
          toggleVideoSound();
          onUnmute();
        }}
        className="rounded-full px-1 text-lg hover:bg-white/15"
        aria-label={volume > 0 ? say("Mute the video") : say("Unmute the video")}
      >
        {volume === 0 ? "🔇" : volume < 0.5 ? "🔉" : "🔊"}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => {
          setVolume("video", Number(e.target.value) / 100);
          onUnmute();
        }}
        className="min-w-0 flex-1 accent-frame sm:max-w-56"
        aria-label={say("Video volume")}
      />
      <span className="w-10 text-right text-sm tabular-nums opacity-80">{pct}%</span>
    </div>
  );
}

// The timers below depend on this number, not on `media`: the game row is read
// again during a clip, and a new but equal object must not restart the video.
function slotSeconds(media: Media) {
  return media.media_duration_sec && media.media_duration_sec > 0 ? media.media_duration_sec : null;
}

interface ClipHookOptions {
  startsAtMs: number | null;
  now?: () => number;
  silent: boolean;
  seconds: () => number;
  onBlocked: () => void;
}

/** Drives a player by the server clock while the clip is scheduled or on standby. */
function useClip(deck: Deck | null, { startsAtMs, now, silent, seconds, onBlocked }: ClipHookOptions) {
  const latest = useRef({ silent, seconds, onBlocked });
  useEffect(() => {
    latest.current = { silent, seconds, onBlocked };
  });
  useEffect(() => {
    if (!deck || !now) return;
    return runClip(deck, {
      startsAtMs,
      now,
      seconds: () => latest.current.seconds(),
      silent: () => latest.current.silent,
      onBlocked: () => latest.current.onBlocked(),
    });
  }, [deck, startsAtMs, now]);
}

function VideoMedia({ src, media, startsAtMs = null, now, standby, silent = false, over = false, onDuration, onError }: Props & { src: string }) {
  const say = useSay();
  const ref = useRef<HTMLVideoElement>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [blocked, setBlocked] = useState(false);
  const scheduled = now != null && (startsAtMs != null || Boolean(standby));
  const slotSec = slotSeconds(media);
  const volume = useVideoVolume();

  useEffect(() => {
    if (ref.current && !silent) ref.current.volume = volume;
  }, [volume, silent]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !scheduled) return;
    let refused = () => {};
    const play = () =>
      void v.play().catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "NotAllowedError") refused();
      });
    const held = releasable({
      state: () => (v.ended ? "ended" : v.paused ? "paused" : v.seeking || v.readyState < 3 ? "buffering" : "playing"),
      position: () => v.currentTime,
      seek: (sec) => {
        v.currentTime = sec;
      },
      play,
      pause: () => v.pause(),
      setRate: (rate) => {
        v.playbackRate = rate;
      },
      setMuted: (muted) => {
        v.muted = muted;
      },
      onRefused: (fn) => {
        refused = fn;
      },
    });
    setDeck(held.deck);
    return () => {
      held.release();
      setDeck(null);
    };
  }, [scheduled]);

  useClip(deck, {
    startsAtMs,
    now,
    silent,
    seconds: () => slotSec ?? (Number.isFinite(ref.current?.duration) ? ref.current!.duration : 600),
    onBlocked: () => setBlocked(true),
  });

  const unmute = () => {
    if (ref.current) ref.current.muted = false;
    setBlocked(false);
  };

  return (
    <>
      {scheduled && !silent && !over && <VolumeBar onUnmute={unmute} />}
      <video
        ref={ref}
        src={src}
        preload="auto"
        playsInline
        muted={silent}
        controls={!scheduled}
        className="min-h-0 w-full flex-1 object-contain"
        onLoadedMetadata={(e) => {
          if (!silent) e.currentTarget.volume = volume;
          onDuration?.(e.currentTarget.duration);
        }}
        onError={() => onError?.(say("The video did not load."))}
      />
      {blocked && !silent && !over && (
        <div className="absolute inset-x-0 top-10">
          <SoundBlocked onClick={unmute} />
        </div>
      )}
    </>
  );
}

function YouTubeMedia({ media, startsAtMs = null, now, standby, silent = false, over = false, onDuration, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [blocked, setBlocked] = useState(false);
  const scheduled = now != null && (startsAtMs != null || Boolean(standby));
  const start = media.youtube_start ?? 0;
  const end = media.youtube_end ?? null;
  const videoId = media.youtube_id!;
  const slotSec = slotSeconds(media);
  const volume = useVideoVolume();
  const volumeRef = useRef(volume);

  useEffect(() => {
    volumeRef.current = volume;
    if (deck && !silent) player.current?.setVolume(Math.round(volume * 100));
  }, [volume, deck, silent]);

  useEffect(() => {
    let cancelled = false;
    let refused = () => {};
    let release = () => {};
    const el = document.createElement("div");
    host.current?.appendChild(el);
    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const p = new YT.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          controls: scheduled ? 0 : 1,
          disablekb: scheduled ? 1 : 0,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          fs: 0,
          start: Math.floor(start),
          // In the game the clip is stopped by the clock; YouTube's own end would show its suggestions.
          ...(end != null && !scheduled ? { end: Math.ceil(end) } : {}),
        },
        events: {
          onReady: () => {
            if (cancelled) return;
            if (silent) p.mute();
            else p.setVolume(Math.round(volumeRef.current * 100));
            onDuration?.(p.getDuration());
            if (!scheduled) return;
            const held = releasable({
              state: () => {
                const st = p.getPlayerState();
                return st === YT_STATE.playing ? "playing" : st === YT_STATE.paused ? "paused" : st === YT_STATE.buffering ? "buffering" : st === YT_STATE.ended ? "ended" : "loading";
              },
              position: () => p.getCurrentTime() - start,
              seek: (sec) => p.seekTo(start + sec, true),
              play: () => p.playVideo(),
              pause: () => p.pauseVideo(),
              setRate: (rate) => p.setPlaybackRate(rate),
              setMuted: (muted) => {
                if (muted) return p.mute();
                p.unMute();
                p.setVolume(Math.round(volumeRef.current * 100));
              },
              onRefused: (fn) => {
                refused = fn;
              },
            });
            release = held.release;
            setDeck(held.deck);
          },
          onError: (e) => onError?.(youtubeError(e.data)),
          // The browser refused to start it with sound.
          onAutoplayBlocked: () => refused(),
        },
      });
      player.current = p;
    });
    return () => {
      cancelled = true;
      release();
      setDeck(null);
      player.current?.destroy();
      player.current = null;
      el.remove();
    };
    // The player is rebuilt only for a different clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, start, end, scheduled]);

  useClip(deck, {
    startsAtMs,
    now,
    silent,
    seconds: () => slotSec ?? (end != null ? end - start : 600),
    onBlocked: () => setBlocked(true),
  });

  const unmute = () => {
    player.current?.unMute();
    setBlocked(false);
  };

  return (
    <>
      {scheduled && !silent && !over && <VolumeBar onUnmute={unmute} />}
      {/* In the game the player is 120px taller than the video, which puts YouTube's title bar in a black
          band above the picture and its subtitles in one below. The top band is cut off (a title can give
          the answer away), the bottom one stays, and the picture itself is never cropped. */}
      <div className={`relative aspect-video min-h-0 w-full overflow-hidden ${scheduled ? `[container-type:size] box-content ${over ? "" : "pb-14"}` : "max-h-full"}`}>
        <div
          ref={host}
          className={`absolute [&>iframe]:h-full [&>iframe]:w-full ${scheduled ? `-top-[60px] ${over ? "-bottom-[60px]" : "-bottom-1"} left-1/2 w-[min(100cqw,100cqh*16/9)] -translate-x-1/2` : "inset-0"}`}
        />
        {/* Players cannot click through to YouTube during the game. */}
        {scheduled && <div className="absolute inset-0" />}
        {blocked && !over && <SoundBlocked onClick={unmute} />}
      </div>
    </>
  );
}

/** Gets the next question's media ready while something else is on screen. */
export function MediaPreloader({ media }: { media: MediaRef | null }) {
  if (!media || !hasMedia(media)) return null;
  if (media.media_type === "youtube") {
    // Loads YouTube's player (the slowest part of a first clip), without playing anything.
    return (
      <div className="pointer-events-none invisible fixed bottom-0 left-0 -z-10 w-80" aria-hidden>
        <YouTubeMedia media={media} silent />
      </div>
    );
  }
  if (media.media_type === "video_upload") {
    return <video src={media.media_url!} preload="auto" muted className="hidden" aria-hidden />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={media.media_url!} alt="" className="hidden" aria-hidden />;
}
