import { translate } from "./i18n";

// The database raises short codes; this turns them into what people read.
const MESSAGES: Record<string, string> = {
  GAME_NOT_FOUND: "There is no open game with this PIN.",
  TOO_MANY_TRIES: "Too many wrong PINs. Wait a few minutes and try again.",
  NICKNAME_TAKEN: "This name is taken; try another one.",
  BAD_NICKNAME: "A name needs 1–20 characters.",
  KICKED: "You were removed from this game.",
  GAME_FULL: "The game is full.",
  TIME_UP: "Time is up!",
  TOO_EARLY: "The answers are not open yet.",
  ALREADY_ANSWERED: "You have already answered this question.",
  NOT_ACCEPTING: "Answers are not being taken right now.",
  NOT_IN_GAME: "You are not in this game.",
  BAD_OPTION: "There is no such answer.",
  NOT_AUTHENTICATED: "Could not connect; reload the page.",
  NOT_HOST: "Only its host can run this game.",
  NOT_ADMIN: "This needs a host account.",
  QUIZ_NOT_FOUND: "The quiz was not found.",
  NO_QUESTIONS: "Add at least one question to the quiz first.",
  NO_TEAMS: "Make at least one team before you start a team game.",
  NO_MORE_QUESTIONS: "There are no more questions.",
  BAD_PHASE: "This cannot be done at this point of the game.",
  TEAM_NOT_FOUND: "The team was not found.",
  PLAYER_NOT_FOUND: "The player was not found.",
  AVATAR_TAKEN: "Someone else took this avatar; choose another one.",
  NO_PROOF: "This question has no proof scene.",
  BAD_PHOTO: "This photo could not be saved; try another one.",
  TOO_MANY_PHOTOS: "You can add up to 5 photos; choose one you added before.",
};

export function errorCode(e: unknown): string | null {
  const msg = typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  return Object.keys(MESSAGES).find((code) => msg.includes(code)) ?? null;
}

/** No answer came from the server at all, so whether the step was done is not known. */
export function isUnreachable(e: unknown): boolean {
  return errorCode(e) === null && !(typeof e === "object" && e && "code" in e && e.code);
}

export function errorMessage(e: unknown): string {
  const code = errorCode(e);
  if (code) return translate(MESSAGES[code]);
  const msg = typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "";
  // What Chrome, Firefox and Safari say when the server cannot be reached.
  if (/failed to fetch|networkerror|load failed/i.test(msg || String(e))) {
    return translate("The server cannot be reached. Check your internet; if it goes on, the Supabase project may be asleep.");
  }
  return msg || translate("Something went wrong, try again.");
}
