import { beforeAll, describe, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

type Game = {
  id: string;
  pin: string;
  phase: string;
  mode: string;
  current_index: number;
  starts_at: string;
  answers_open_at: string;
  answers_close_at: string;
  current_question: Record<string, unknown> | null;
  next_media: Record<string, unknown> | null;
  reveal: {
    correct_index: number;
    counts: number[];
    results: Record<string, { o: number; c: boolean; p: number }>;
    totals: Record<string, number>;
    team_points: Record<string, number> | null;
    team_totals: Record<string, number> | null;
  } | null;
  answered_count: number;
};
type Player = { id: string; game_id: string; nickname: string; team_id: string | null; score: number };

let t: TestDb;
let host: TestUser;

beforeAll(async () => {
  t = await TestDb.create();
  host = await t.user(false);
});

async function makeQuiz(questions: Array<{ text: string; correct: number; media?: string; duration?: number; limit?: number }>) {
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Sample') returning id");
  for (const [i, q] of questions.entries()) {
    await t.as(
      host,
      `insert into questions (quiz_id, position, text, options, correct_index, media_type, media_url, media_duration_sec, time_limit_sec)
       values ($1, $2, $3, '["Mert","Defne","Elif","Can"]', $4, $5::media_type, $6, $7, $8)`,
      [quiz.id, i, q.text, q.correct, q.media ?? "none", q.media ? "https://example.com/clip.mp4" : null, q.duration ?? null, q.limit ?? 20],
    );
  }
  return quiz.id;
}

async function join(pin: string, nickname: string) {
  const user = await t.user(true);
  const player = await t.rpc<Player>(user, "join_game", [pin, nickname, nickname.toLowerCase()]);
  return { user, player };
}

/** Pretends the answer window opened `secondsAgo` seconds ago. */
async function openAnswers(gameId: string, secondsAgo: number) {
  await t.admin(
    `update games set
       starts_at = now() - make_interval(secs => $2 + 1),
       answers_open_at = clock_timestamp() - make_interval(secs => $2),
       answers_close_at = clock_timestamp() - make_interval(secs => $2) + interval '20 seconds'
     where id = $1`,
    [gameId, secondsAgo],
  );
}

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

describe("access rules", () => {
  it("lets only the admin create quizzes", async () => {
    const anon = await t.user(true);
    expect(await errorOf(t.as(anon, "insert into quizzes (title) values ('x')"))).toMatch(/row-level security/);
    const id = await makeQuiz([{ text: "Q1", correct: 0 }]);
    expect(id).toBeTruthy();
  });

  it("hides questions, answers and the correct answer from players", async () => {
    const quizId = await makeQuiz([{ text: "Who said PIVOT?", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const { user } = await join(game.pin, "Ege");

    expect(await t.as(user, "select * from questions")).toHaveLength(0);
    expect(await t.as(user, "select * from quizzes")).toHaveLength(0);

    await t.rpc(host, "start_question", [game.id]);
    const [seen] = await t.as<Game>(user, "select * from games where id = $1", [game.id]);
    expect(seen.current_question?.text).toBe("Who said PIVOT?");
    expect(JSON.stringify(seen.current_question)).not.toContain("correct");

    await openAnswers(game.id, 1);
    await t.rpc(user, "submit_answer", [game.id, 0]);
    expect(await t.as(user, "select * from answers")).toHaveLength(0);
  });

  it("keeps players of one game out of another", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const g1 = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const g2 = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const { user } = await join(g1.pin, "Deniz");
    await join(g2.pin, "Mike");
    expect(await t.as(user, "select id from games")).toEqual([{ id: g1.id }]);
    expect(await t.as<Player>(user, "select * from players")).toHaveLength(1);
  });

  it("gives requests without a session nothing", async () => {
    expect(await errorOf(t.asAnon("select * from games"))).toMatch(/permission denied/);
    expect(await errorOf(t.asAnon("select public.peek_game('123456')"))).toMatch(/permission denied/);
  });

  it("refuses host actions from anyone but the host", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const { user } = await join(game.pin, "Efe");
    const otherAdmin = await t.user(false);
    expect(await errorOf(t.rpc(user, "start_question", [game.id]))).toBe("NOT_HOST");
    expect(await errorOf(t.rpc(otherAdmin, "start_question", [game.id]))).toBe("NOT_HOST");
    expect(await errorOf(t.rpc(user, "create_game", [quizId, "individual"]))).toBe("NOT_ADMIN");
  });
});

describe("joining", () => {
  it("rejects unknown pins and taken nicknames, and rejoins the same player", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const anon = await t.user(true);
    // A wrong PIN gives an empty row, not an error, so that the try is counted.
    expect((await t.rpc<{ id: string | null }>(anon, "join_game", ["000000x", "Mert", "🦖"])).id).toBeNull();

    const { user, player } = await join(game.pin, "Mert");
    expect(await errorOf(join(game.pin, "mert"))).toBe("NICKNAME_TAKEN");
    const again = await t.rpc<Player>(user, "join_game", [game.pin, "Mert B.", "🦖"]);
    expect(again.id).toBe(player.id);
    expect(again.nickname).toBe("Mert B.");

    const peek = await t.rpc<{ peek_game: { title: string; mode: string } }>(anon, "peek_game", [game.pin]);
    expect(peek.peek_game.title).toBe("Sample");
  });
});

describe("a question", () => {
  it("scores by speed with the scoring formula and reveals totals", async () => {
    const quizId = await makeQuiz([
      { text: "Q1", correct: 1 },
      { text: "Q2", correct: 2 },
    ]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const fast = await join(game.pin, "Elif");
    const slow = await join(game.pin, "Can");
    const wrong = await join(game.pin, "Ege");
    await join(game.pin, "Deniz"); // never answers

    const started = await t.rpc<Game>(host, "start_question", [game.id]);
    expect(started.phase).toBe("question");
    expect(new Date(started.answers_open_at).getTime() - new Date(started.starts_at).getTime()).toBe(0);
    expect(await errorOf(t.rpc(fast.user, "submit_answer", [game.id, 1]))).toBe("TOO_EARLY");

    await openAnswers(game.id, 0);
    await t.rpc(fast.user, "submit_answer", [game.id, 1]);
    await openAnswers(game.id, 10);
    await t.rpc(slow.user, "submit_answer", [game.id, 1]);
    await t.rpc(wrong.user, "submit_answer", [game.id, 3]);
    expect(await errorOf(t.rpc(fast.user, "submit_answer", [game.id, 1]))).toBe("ALREADY_ANSWERED");
    expect(await errorOf(t.rpc(fast.user, "submit_answer", [game.id, 9]))).toBe("BAD_OPTION");

    const answers = await t.admin<{ player_id: string; points: number }>("select player_id, points from answers where game_id = $1", [game.id]);
    const pts = Object.fromEntries(answers.map((a) => [a.player_id, a.points]));
    expect(pts[fast.player.id]).toBeGreaterThanOrEqual(995);
    expect(pts[slow.player.id]).toBeGreaterThanOrEqual(748);
    expect(pts[slow.player.id]).toBeLessThanOrEqual(750);
    expect(pts[wrong.player.id]).toBe(0);

    const revealed = await t.rpc<Game>(host, "reveal_question", [game.id]);
    expect(revealed.phase).toBe("reveal");
    expect(revealed.reveal?.correct_index).toBe(1);
    expect(revealed.reveal?.counts).toEqual([0, 2, 0, 1]);
    expect(revealed.reveal?.results[wrong.player.id]).toMatchObject({ o: 3, c: false, p: 0 });
    expect(revealed.reveal?.totals[slow.player.id]).toBe(pts[slow.player.id]);

    const [me] = await t.as<Player>(fast.user, "select * from players where id = $1", [fast.player.id]);
    expect(me.score).toBe(pts[fast.player.id]);
    expect(await errorOf(t.rpc(host, "reveal_question", [game.id]))).toBe("BAD_PHASE");

    await t.rpc(host, "show_leaderboard", [game.id]);
    const second = await t.rpc<Game>(host, "start_question", [game.id]);
    expect(second.current_index).toBe(1);
    expect(second.reveal).toBeNull();
    await t.rpc(host, "reveal_question", [game.id]);
    expect(await errorOf(t.rpc(host, "start_question", [game.id]))).toBe("NO_MORE_QUESTIONS");
    expect((await t.rpc<Game>(host, "show_podium", [game.id])).phase).toBe("podium");
  });

  it("rejects late answers and closes early once everyone answered", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const a = await join(game.pin, "A");
    const b = await join(game.pin, "B");
    await t.rpc(host, "start_question", [game.id]);

    await openAnswers(game.id, 25);
    expect(await errorOf(t.rpc(a.user, "submit_answer", [game.id, 0]))).toBe("TIME_UP");

    await openAnswers(game.id, 2);
    await t.rpc(a.user, "submit_answer", [game.id, 0]);
    let [g] = await t.admin<Game>("select * from games where id = $1", [game.id]);
    expect(new Date(g.answers_close_at).getTime()).toBeGreaterThan(Date.now());
    await t.rpc(b.user, "submit_answer", [game.id, 0]);
    [g] = await t.admin<Game>("select * from games where id = $1", [game.id]);
    expect(g.answered_count).toBe(2);
    expect(new Date(g.answers_close_at).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("opens answers only after the video ends", async () => {
    const quizId = await makeQuiz([
      { text: "Watch", correct: 0, media: "video_upload", duration: 12.5 },
      { text: "Next", correct: 0, media: "image_url" },
    ]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    expect(game.next_media).toMatchObject({ media_type: "video_upload" });
    const started = await t.rpc<Game>(host, "start_question", [game.id]);
    const gap = new Date(started.answers_open_at).getTime() - new Date(started.starts_at).getTime();
    expect(gap).toBe(12_500);
    const window = new Date(started.answers_close_at).getTime() - new Date(started.answers_open_at).getTime();
    expect(window).toBe(20_000);
    expect(started.next_media).toMatchObject({ media_type: "image_url" });
  });
});

describe("teams", () => {
  it("scores a team by its members' average, counting silence as zero", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "team"]);
    const [central] = await t.as<{ id: string }>(host, "insert into teams (game_id, name) values ($1, 'Night Owls') returning id", [game.id]);
    const [lobster] = await t.as<{ id: string }>(host, "insert into teams (game_id, name) values ($1, 'Lobsters') returning id", [game.id]);

    const a = await join(game.pin, "A");
    const b = await join(game.pin, "B");
    const c = await join(game.pin, "C"); // no team chosen: placed in the smaller team at start
    await t.rpc(a.user, "set_my_team", [game.id, central.id]);
    await t.rpc(b.user, "set_my_team", [game.id, central.id]);

    await t.rpc(host, "start_question", [game.id]);
    const [cRow] = await t.admin<Player>("select * from players where id = $1", [c.player.id]);
    expect(cRow.team_id).toBe(lobster.id);
    expect(await errorOf(t.rpc(c.user, "set_my_team", [game.id, central.id]))).toBe("BAD_PHASE");

    await openAnswers(game.id, 0);
    await t.rpc(a.user, "submit_answer", [game.id, 0]); // ~1000, b stays silent
    await t.rpc(c.user, "submit_answer", [game.id, 0]); // ~1000
    const revealed = await t.rpc<Game>(host, "reveal_question", [game.id]);
    const tp = revealed.reveal!.team_points!;
    expect(tp[central.id]).toBeGreaterThanOrEqual(497);
    expect(tp[central.id]).toBeLessThanOrEqual(500);
    expect(tp[lobster.id]).toBeGreaterThanOrEqual(995);
    expect(revealed.reveal!.team_totals![lobster.id]).toBe(tp[lobster.id]);
  });

  it("needs at least one team to start a team game", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "team"]);
    expect(await errorOf(t.rpc(host, "start_question", [game.id]))).toBe("NO_TEAMS");
  });
});

describe("kicking", () => {
  it("removes a player who can then neither answer nor rejoin", async () => {
    const quizId = await makeQuiz([{ text: "Q", correct: 0 }]);
    const game = await t.rpc<Game>(host, "create_game", [quizId, "individual"]);
    const p = await join(game.pin, "Ada");
    await t.rpc(host, "kick_player", [p.player.id]);
    await t.rpc(host, "start_question", [game.id]);
    await openAnswers(game.id, 1);
    expect(await errorOf(t.rpc(p.user, "submit_answer", [game.id, 0]))).toBe("NOT_IN_GAME");
    expect(await errorOf(t.rpc(p.user, "join_game", [game.pin, "Ada", "😱"]))).toBe("KICKED");
    const [own] = await t.as<{ is_kicked: boolean }>(p.user, "select is_kicked from players where id = $1", [p.player.id]);
    expect(own.is_kicked).toBe(true);
    expect(await t.as(p.user, "select * from games")).toHaveLength(0);
  });
});

describe("question order", () => {
  it("reorders questions for the owner", async () => {
    const quizId = await makeQuiz([
      { text: "first", correct: 0 },
      { text: "second", correct: 0 },
    ]);
    const qs = await t.as<{ id: string }>(host, "select id from questions where quiz_id = $1 order by position", [quizId]);
    await t.rpc(host, "reorder_questions", [quizId, [qs[1].id, qs[0].id]]);
    const after = await t.as<{ text: string }>(host, "select text from questions where quiz_id = $1 order by position", [quizId]);
    expect(after.map((q) => q.text)).toEqual(["second", "first"]);
  });
});
