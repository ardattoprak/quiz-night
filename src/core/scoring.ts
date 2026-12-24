// Mirrors public.answer_points and the team rule in team_points. The
// database is the authority; these are for previews and tests.

export const MAX_POINTS = 1000;

/** Correct answer: 1000 at 0 ms, falling linearly to 500 at the time limit. */
export function answerPoints(responseMs: number, limitMs: number): number {
  if (limitMs <= 0) return 0;
  const t = Math.min(Math.max(responseMs, 0), limitMs);
  return Math.round(MAX_POINTS * (1 - t / limitMs / 2));
}

/** A team scores the average of its members' points; silent members count as 0. */
export function teamAverage(memberPoints: number[]): number {
  if (memberPoints.length === 0) return 0;
  return Math.round(memberPoints.reduce((a, b) => a + b, 0) / memberPoints.length);
}
