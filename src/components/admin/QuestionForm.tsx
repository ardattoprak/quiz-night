"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseYouTube } from "@/core/youtube";
import { hasProof, type MediaType, type Question } from "@/core/types";
import { Button, Notice, ShapeIcon, optionStyle } from "@/components/ui";
import { ClipPicker } from "./ClipPicker";
import { QuestionMedia } from "@/components/game/QuestionMedia";
import { useSay } from "@/lib/lang";
import { translate } from "@/core/i18n";

export type QuestionPatch = Partial<Omit<Question, "id" | "quiz_id" | "created_at" | "updated_at">>;

const TIME_LIMITS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const MAX_BYTES = 50 * 1024 * 1024;
const WARN_BYTES = 20 * 1024 * 1024;

// Three choices; a link (image URL or YouTube) is a secondary way inside the image and video ones.
type MediaKind = "none" | "image" | "video";

const kindOf = (t: MediaType): MediaKind =>
  t === "image_upload" || t === "image_url" ? "image" : t === "video_upload" || t === "youtube" ? "video" : "none";

const KIND_TABS: { kind: MediaKind; icon: string; label: string }[] = [
  { kind: "none", icon: "📝", label: "Text only" },
  { kind: "image", icon: "🖼️", label: "Picture" },
  { kind: "video", icon: "🎬", label: "Video" },
];

const EMPTY_MEDIA = { media_url: null, storage_path: null, youtube_id: null, youtube_start: null, youtube_end: null, media_duration_sec: null };

/** What still needs fixing before the question can be played well. */
export function questionProblems(q: Question): string[] {
  const out: string[] = [];
  if (!q.text.trim() && q.media_type === "none") out.push("The question has no text");
  if (q.options.some((o) => !o.trim())) out.push("An answer is empty");
  if (q.media_type !== "none" && !q.media_url && !q.youtube_id) out.push("No media added");
  if ((q.media_type === "video_upload" || q.media_type === "youtube") && !q.media_duration_sec) out.push("The video length is unknown");
  if (q.reveal_media_type !== "none" && !hasProof(q)) out.push("No proof scene added");
  return out;
}

const finiteSeconds = (d: number) => (Number.isFinite(d) && d > 0 ? d : null);

function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    let settled = false;
    const done = (d: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(v.src);
      resolve(finiteSeconds(d));
    };
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return done(v.duration);
      // Some WebM files (screen recorders) carry no duration; seeking past
      // the end makes the browser work it out.
      v.ondurationchange = () => Number.isFinite(v.duration) && done(v.duration);
      v.currentTime = 1e9;
      setTimeout(() => done(v.duration), 5000);
    };
    v.onerror = () => reject(new Error(translate("This video could not be read. Try MP4 (H.264).")));
    v.src = URL.createObjectURL(file);
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function QuestionForm({
  client,
  question: q,
  onChange,
}: {
  client: SupabaseClient;
  question: Question;
  onChange: (patch: QuestionPatch) => void;
}) {
  const say = useSay();
  const problems = questionProblems(q);

  const english = q.options.map((_, i) => q.options_en?.[i] ?? "");
  const setOption = (i: number, text: string) => onChange({ options: q.options.map((o, j) => (j === i ? text : o)) });
  const setEnglish = (i: number, text: string) => onChange({ options_en: english.map((o, j) => (j === i ? text : o)) });
  const removeOption = (i: number) => {
    const options = q.options.filter((_, j) => j !== i);
    const options_en = english.filter((_, j) => j !== i);
    const correct_index = q.correct_index === i ? 0 : q.correct_index > i ? q.correct_index - 1 : q.correct_index;
    onChange({ options, options_en, correct_index });
  };
  // The proof clip uses the same picker, mapped onto the reveal_* columns.
  const proof: MediaValue = {
    media_type: q.reveal_media_type,
    media_url: q.reveal_media_url,
    storage_path: q.reveal_storage_path,
    youtube_id: q.reveal_youtube_id,
    youtube_start: q.reveal_youtube_start,
    youtube_end: q.reveal_youtube_end,
    media_duration_sec: q.reveal_media_duration_sec,
  };
  const setProof = (patch: Partial<MediaValue>) =>
    onChange(Object.fromEntries(Object.entries(patch).map(([k, v]) => [`reveal_${k}`, v])) as QuestionPatch);

  return (
    <div className="flex flex-col gap-5">
      <label className="flex flex-col gap-2">
        <span className="font-display text-lg font-bold uppercase">{say("Question")}</span>
        <textarea
          className="field min-h-20 text-lg"
          value={q.text}
          maxLength={300}
          placeholder={say("E.g. Which planet has the most moons?")}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </label>

      <MediaPicker client={client} quizId={q.quiz_id} media={q} onChange={onChange} title={say("Media")} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-display text-lg font-bold uppercase">{say("Answers · click the shape of the correct one")}</legend>
        <p className="mb-1 text-xs text-cream/60">{say("The 🇬🇧 field on the right is optional: an English version for players who use the app in English.")}</p>
        {q.options.map((opt, i) => {
          const style = optionStyle(i);
          const correct = q.correct_index === i;
          return (
            <div key={i} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange({ correct_index: i })}
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white transition ${correct ? "ring-4 ring-ok" : "opacity-70 hover:opacity-100"}`}
                style={{ backgroundColor: style.color }}
                aria-label={say("Make {letter} the correct answer", { letter: style.label })}
                aria-pressed={correct}
                title={say("Make this the correct answer")}
              >
                {correct ? <span className="text-2xl">✓</span> : <ShapeIcon shape={style.shape} />}
              </button>
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <input
                  className={`field ${correct ? "border-ok" : ""}`}
                  value={opt}
                  maxLength={120}
                  placeholder={say("Answer {letter}", { letter: style.label })}
                  onChange={(e) => setOption(i, e.target.value)}
                />
                <input
                  className={`field ${correct ? "border-ok" : ""}`}
                  value={english[i]}
                  maxLength={120}
                  placeholder={`🇬🇧 ${style.label} (English)`}
                  aria-label={say("Answer {letter} in English", { letter: style.label })}
                  onChange={(e) => setEnglish(i, e.target.value)}
                />
              </div>
              {q.options.length > 2 && (
                <button type="button" className="px-2 text-cream/50 hover:text-bad" onClick={() => removeOption(i)} aria-label={say("Delete this answer")}>
                  ✕
                </button>
              )}
            </div>
          );
        })}
        {q.options.length < 4 && (
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => onChange({ options: [...q.options, ""], options_en: [...english, ""] })}>
            {say("+ Add answer")}
          </Button>
        )}
      </fieldset>

      <section className="rounded-2xl border-2 border-dashed border-frame/60 bg-frame/5 p-4">
        <MediaPicker
          client={client}
          quizId={q.quiz_id}
          media={proof}
          onChange={setProof}
          noneLabel={say("No proof")}
          continueFrom={
            q.media_type === "youtube" && q.youtube_id && q.media_url ? { url: q.media_url, id: q.youtube_id, at: q.youtube_end ?? q.youtube_start ?? 0 } : undefined
          }
          title={say("🎬 Answer scene (proof)")}
          hint={say("The scene that settles the answer: a YouTube clip, a recording or a picture. Once the answer is out, 'Play the scene' in the console starts it on every screen at once.")}
        />
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold uppercase">{say("Time to answer")}</span>
          <select className="field" value={q.time_limit_sec} onChange={(e) => onChange({ time_limit_sec: Number(e.target.value) })}>
            {TIME_LIMITS.map((s) => (
              <option key={s} value={s} className="bg-door-900">
                {s} {say("seconds")}
              </option>
            ))}
          </select>
          {(q.media_type === "video_upload" || q.media_type === "youtube") && (
            <span className="text-xs text-cream/60">{say("The time starts after the video ends.")}</span>
          )}
        </label>
        <label className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold uppercase">{say("Host note")}</span>
          <textarea
            className="field min-h-12 text-sm"
            value={q.host_note}
            maxLength={1000}
            placeholder={say("Only you see this: a fun fact, the joke you want to tell…")}
            onChange={(e) => onChange({ host_note: e.target.value })}
          />
        </label>
      </div>

      {problems.length > 0 && <Notice tone="error">{say("Missing:")} {problems.map((p) => say(p)).join(" · ")}</Notice>}
    </div>
  );
}

type MediaValue = Pick<Question, "media_type" | "media_url" | "storage_path" | "youtube_id" | "youtube_start" | "youtube_end" | "media_duration_sec">;

function MediaPicker({
  client,
  quizId,
  media: q,
  onChange,
  title,
  hint,
  noneLabel,
  continueFrom,
}: {
  client: SupabaseClient;
  quizId: string;
  media: MediaValue;
  onChange: (p: Partial<MediaValue>) => void;
  title: string;
  hint?: string;
  noneLabel?: string;
  /** A YouTube clip this one can carry on from: the question's, for its proof scene. */
  continueFrom?: { url: string; id: string; at: number };
}) {
  const say = useSay();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [ytInput, setYtInput] = useState(q.media_type === "youtube" ? (q.media_url ?? "") : "");

  const kind = kindOf(q.media_type);

  const switchTo = (next: MediaKind) => {
    setMessage(null);
    if (next === kind) return;
    onChange({ media_type: next === "image" ? "image_upload" : next === "video" ? "video_upload" : "none", ...EMPTY_MEDIA });
    setYtInput("");
  };

  const setImageLink = (value: string) => {
    const url = value.trim();
    onChange(url ? { ...EMPTY_MEDIA, media_type: "image_url", media_url: url } : { ...EMPTY_MEDIA, media_type: "image_upload" });
  };

  const upload = async (file: File, kind: "image" | "video") => {
    setMessage(null);
    if (file.size > MAX_BYTES) {
      setMessage({ tone: "error", text: say("The file is larger than 50 MB. Try a shorter video, exported at 720p.") });
      return;
    }
    if (!file.type.startsWith(`${kind}/`)) {
      setMessage({ tone: "error", text: kind === "image" ? say("This is not a picture.") : say("This is not a video.") });
      return;
    }
    setBusy(true);
    try {
      const duration = kind === "video" ? await videoDuration(file) : null;
      const ext = file.name.split(".").pop()?.toLowerCase() || (kind === "image" ? "jpg" : "mp4");
      const path = `${quizId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await client.storage.from("quiz-media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
      if (error) throw error;
      const { data } = client.storage.from("quiz-media").getPublicUrl(path);
      onChange({
        media_type: kind === "image" ? "image_upload" : "video_upload",
        media_url: data.publicUrl,
        storage_path: path,
        media_duration_sec: duration != null ? round1(duration) : null,
      });
      if (file.size > WARN_BYTES) {
        setMessage({ tone: "info", text: say("A large file: every player downloads it. Keep it under 15 MB if you can.") });
      }
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : say("The upload failed.") });
    } finally {
      setBusy(false);
    }
  };

  const setYouTube = (value: string) => {
    setYtInput(value);
    if (!value.trim()) {
      setMessage(null);
      // The link was removed; offer the upload again.
      if (q.media_type === "youtube") onChange({ ...EMPTY_MEDIA, media_type: "video_upload" });
      return;
    }
    const ref = parseYouTube(value);
    if (!ref) {
      setMessage({ tone: "error", text: say("This does not look like a YouTube link.") });
      return;
    }
    setMessage(null);
    onChange({
      media_type: "youtube",
      media_url: value.trim(),
      youtube_id: ref.id,
      youtube_start: ref.start ?? 0,
      youtube_end: null,
      media_duration_sec: null,
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <span className="font-display text-lg font-bold uppercase">{title}</span>
      {hint && <p className="-mt-2 text-xs text-cream/60">{hint}</p>}
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {KIND_TABS.map((t) => (
          <button
            key={t.kind}
            type="button"
            role="tab"
            aria-selected={kind === t.kind}
            onClick={() => switchTo(t.kind)}
            className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-3 py-3 font-bold transition ${
              kind === t.kind ? "border-frame bg-frame/20" : "border-veil/15 hover:bg-veil/10"
            }`}
          >
            <span className="text-2xl" aria-hidden>
              {t.icon}
            </span>
            <span className="text-sm">{t.kind === "none" && noneLabel ? noneLabel : say(t.label)}</span>
          </button>
        ))}
      </div>

      {kind === "image" && (
        <>
          <DropZone
            accept="image/*"
            busy={busy}
            icon="🖼️"
            filled={q.media_type === "image_upload" && Boolean(q.media_url)}
            hint={say("JPG, PNG, GIF or WEBP")}
            onFile={(f) => upload(f, "image")}
          />
          <details className="text-sm" open={q.media_type === "image_url"}>
            <summary className="cursor-pointer text-cream/60">{say("or paste the link of a picture on the web")}</summary>
            <input
              className="field mt-2"
              placeholder="https://… (.jpg, .png, .gif, .webp)"
              value={q.media_type === "image_url" ? (q.media_url ?? "") : ""}
              onChange={(e) => setImageLink(e.target.value)}
            />
          </details>
        </>
      )}

      {kind === "video" && (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">{say("▶️ Paste a YouTube link")}</span>
            <input className="field" placeholder="https://www.youtube.com/watch?v=…" value={ytInput} onChange={(e) => setYouTube(e.target.value)} />
          </label>
          {continueFrom && !q.youtube_id && !q.media_url && (
            <button
              type="button"
              className="self-start rounded-full border border-frame bg-frame/15 px-4 py-2 text-sm font-bold transition hover:bg-frame/30"
              onClick={() => {
                setYtInput(continueFrom.url);
                onChange({ ...EMPTY_MEDIA, media_type: "youtube", media_url: continueFrom.url, youtube_id: continueFrom.id, youtube_start: continueFrom.at });
              }}
            >
              {say("↪ Carry on from the question's video")}
            </button>
          )}
          {q.media_type !== "youtube" && (
            <>
              <span className="text-center text-xs text-cream/50">{say("or upload your own video")}</span>
              <DropZone
                accept="video/mp4,video/webm,video/quicktime"
                busy={busy}
                icon="🎬"
                filled={q.media_type === "video_upload" && Boolean(q.media_url)}
                hint={say("MP4, MOV or WEBM, up to 50 MB. Short and 720p works best.")}
                onFile={(f) => upload(f, "video")}
              />
            </>
          )}
        </>
      )}

      {q.media_type === "video_upload" && q.media_url && (
        <label className="flex items-center gap-2 text-sm text-cream/70">
          {say("Video length (s)")}
          <input
            className="field w-28 py-1.5"
            type="number"
            min={1}
            max={600}
            step={0.5}
            value={q.media_duration_sec ?? ""}
            placeholder={say("unknown")}
            onChange={(e) => onChange({ media_duration_sec: e.target.value === "" ? null : Math.min(600, Math.max(0, Number(e.target.value))) })}
          />
          <span className="text-xs">{say("Read automatically; correct it if needed.")}</span>
        </label>
      )}

      {q.media_type === "youtube" && q.youtube_id && (
        <ClipPicker
          key={q.youtube_id}
          videoId={q.youtube_id}
          start={q.youtube_start ?? 0}
          end={q.youtube_end}
          onChange={(c) => onChange({ youtube_start: c.start, youtube_end: c.end, media_duration_sec: round1(c.end - c.start) })}
          onError={(text) => setMessage({ tone: "error", text })}
        />
      )}

      {q.media_type !== "none" && q.media_type !== "youtube" && q.media_url && (
        <QuestionMedia
          key={q.media_url}
          media={q}
          className="aspect-video w-full"
          onDuration={(d) => {
            if (q.media_type === "video_upload" && !q.media_duration_sec && finiteSeconds(d)) onChange({ media_duration_sec: round1(d) });
          }}
          onError={(text) => setMessage({ tone: "error", text })}
        />
      )}

      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </section>
  );
}

/** Click or drop a file. */
function DropZone({
  accept,
  busy,
  icon,
  filled,
  hint,
  onFile,
}: {
  accept: string;
  busy: boolean;
  icon: string;
  filled: boolean;
  hint: string;
  onFile: (f: File) => void;
}) {
  const say = useSay();
  const [over, setOver] = useState(false);
  return (
    <label
      className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed p-5 text-center transition ${
        over ? "border-frame bg-frame/15" : "border-veil/25 hover:bg-veil/5"
      } ${busy ? "pointer-events-none opacity-60" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      <input
        type="file"
        className="hidden"
        accept={accept}
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
      <span className="text-3xl" aria-hidden>
        {busy ? "⏳" : icon}
      </span>
      <span className="font-bold">{busy ? say("Loading…") : filled ? say("Choose or drop a new file to replace it") : say("Drop a file here, or click")}</span>
      <span className="text-xs text-cream/60">{hint}</span>
    </label>
  );
}
