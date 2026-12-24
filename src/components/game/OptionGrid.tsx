"use client";

import { ShapeIcon, optionStyle } from "@/components/ui";
import { useSay } from "@/lib/lang";

interface Props {
  options: string[];
  /** answer: clickable; reveal: correct one highlighted; host: correct one marked from the start. */
  mode: "answer" | "locked" | "reveal" | "host";
  selected?: number | null;
  correctIndex?: number | null;
  counts?: number[] | null;
  /** A second, smaller line per option: the same answer in the other language. */
  subtexts?: (string | null | undefined)[] | null;
  subFlag?: string;
  onPick?: (i: number) => void;
  size?: "md" | "lg";
  /** The last seconds: the tiles tremble. */
  shake?: boolean;
  /** Answered: smaller tiles on narrow screens, making room for the windows below. */
  compact?: boolean;
}

export function OptionGrid({
  options,
  mode,
  selected = null,
  correctIndex = null,
  counts = null,
  subtexts = null,
  subFlag = "🇬🇧",
  onPick,
  size = "lg",
  shake = false,
  compact = false,
}: Props) {
  const say = useSay();
  const total = counts?.reduce((a, b) => a + b, 0) ?? 0;
  // Locked with nothing picked means the time ran out.
  const expired = mode === "locked" && selected === null;
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${compact ? "grid-cols-2 max-sm:gap-2" : "grid-cols-1"}`}>
      {options.map((text, i) => {
        const style = optionStyle(i);
        const isCorrect = correctIndex === i;
        const showVerdict = mode === "reveal" || mode === "host";
        const dim = (mode === "reveal" && !isCorrect) || (mode === "locked" && selected !== null && selected !== i) || expired;
        const count = counts?.[i] ?? 0;
        return (
          <button
            key={i}
            type="button"
            disabled={mode !== "answer"}
            onClick={() => onPick?.(i)}
            style={{ backgroundColor: style.color, animationDelay: shake ? `${i * 40}ms` : `${i * 70}ms` }}
            className={`relative flex items-center gap-3 overflow-hidden rounded-2xl px-4 text-left font-bold text-white shadow-[0_5px_0_rgb(0_0_0/0.3)] transition duration-200 ${
              shake ? "animate-shake" : "animate-tile-in"
            } ${size === "lg" ? (compact ? "min-h-14 py-2.5 text-lg max-sm:gap-2 max-sm:px-3 max-sm:text-sm xl:min-h-28 xl:py-4 xl:text-2xl" : "min-h-20 py-4 text-xl sm:min-h-28 sm:text-2xl") : "min-h-14 py-3 text-base max-sm:min-h-12 max-sm:py-2"} ${
              mode === "answer"
                ? "cursor-pointer hover:-translate-y-1.5 hover:scale-[1.02] hover:brightness-110 hover:shadow-[0_10px_0_rgb(0_0_0/0.25)] active:translate-y-1 active:scale-100 active:shadow-none"
                : expired
                  ? "cursor-not-allowed"
                  : "cursor-default"
            } ${dim ? (expired ? "opacity-45 grayscale" : "opacity-35 saturate-50") : ""} ${
              selected === i ? "ring-4 ring-cream ring-offset-2 ring-offset-door-900" : ""
            }`}
            aria-label={`${style.label}: ${text}`}
          >
            {counts && total > 0 && (
              <span
                className="absolute inset-y-0 left-0 bg-black/20 transition-[width] duration-700"
                style={{ width: `${(count / total) * 100}%` }}
                aria-hidden
              />
            )}
            <ShapeIcon shape={style.shape} className={`relative shrink-0 ${size === "lg" ? `h-8 w-8 ${compact ? "max-sm:h-5 max-sm:w-5" : ""}` : "h-5 w-5"}`} />
            <span className="relative flex-1 break-words">
              {text || <em className="opacity-60">{say("(empty)")}</em>}
              {subtexts?.[i] && subtexts[i] !== text && (
                <span className={`block font-semibold opacity-80 ${compact ? "text-xs xl:text-base" : "text-sm sm:text-base"}`}>
                  {subFlag} {subtexts[i]}
                </span>
              )}
            </span>
            {counts && <span className="relative font-display text-2xl">{count}</span>}
            {showVerdict && isCorrect && <span className="relative text-3xl" aria-label={say("correct")}>✓</span>}
            {mode === "reveal" && !isCorrect && <span className="relative text-2xl opacity-80" aria-label={say("wrong")}>✗</span>}
          </button>
        );
      })}
    </div>
  );
}
