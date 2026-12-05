function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dayNumber(value) {
  return Math.floor(new Date(`${value}T00:00:00.000Z`).getTime() / 86400000);
}

function longestRun(days) {
  const sorted = [...days].sort();
  let best = 0;
  let current = 0;
  let previous = null;
  for (const day of sorted) {
    const number = dayNumber(day);
    current = previous !== null && number === previous + 1 ? current + 1 : 1;
    best = Math.max(best, current);
    previous = number;
  }
  return best;
}

function activeRun(days, today) {
  const set = new Set(days);
  let cursor = new Date(`${today}T00:00:00.000Z`);
  if (!set.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let count = 0;
  while (set.has(cursor.toISOString().slice(0, 10))) {
    count += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return count;
}

function nonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function calculateProgressStats(state, puzzles = [], now = new Date()) {
  const safeState = isRecord(state) ? state : {};
  const completed = isRecord(safeState.completed) ? safeState.completed : {};
  const byId = new Map((Array.isArray(puzzles) ? puzzles : []).filter((puzzle) => puzzle && typeof puzzle.id === 'string').map((puzzle) => [puzzle.id, puzzle]));
  const entries = Object.entries(completed).filter(([id, record]) => byId.has(id) && isRecord(record));
  const startedIds = Array.isArray(safeState.startedIds) ? [...new Set(safeState.startedIds.filter((id) => typeof id === 'string' && byId.has(id)))] : [];
  const solvedByDifficulty = { Beginner: 0, Easy: 0, Intermediate: 0, Advanced: 0, Expert: 0 };
  let bestTimeMs = null;
  let totalTimeMs = 0;
  let completedRuns = 0;

  for (const [id, record] of entries) {
    const best = nonNegative(record.bestMs);
    if (best !== null) bestTimeMs = bestTimeMs === null ? best : Math.min(bestTimeMs, best);
    const runs = Math.max(1, Math.floor(nonNegative(record.completionCount) ?? 1));
    const total = nonNegative(record.totalMs);
    if (total !== null) {
      totalTimeMs += total;
      completedRuns += runs;
    } else if (best !== null) {
      // Older saved records only retained the best time, so count that as one known solve.
      totalTimeMs += best;
      completedRuns += 1;
    }
    const difficulty = byId.get(id)?.difficulty;
    if (Object.prototype.hasOwnProperty.call(solvedByDifficulty, difficulty)) solvedByDifficulty[difficulty] += 1;
  }

  const dailyDays = Array.isArray(safeState.dailyCompletions) ? [...new Set(safeState.dailyCompletions.filter(validDay))] : [];
  const today = now.toISOString().slice(0, 10);
  const solvedCount = entries.length;
  const startedCount = startedIds.length;

  return {
    puzzlesStarted: startedCount,
    puzzlesSolved: solvedCount,
    completionRate: startedCount ? Math.round(solvedCount / startedCount * 100) : 0,
    bestTimeMs,
    averageTimeMs: completedRuns ? Math.round(totalTimeMs / completedRuns) : null,
    completedRuns,
    currentDailyStreak: activeRun(dailyDays, today),
    longestDailyStreak: longestRun(dailyDays),
    dailyChallengesCompleted: dailyDays.length,
    solvedByDifficulty,
  };
}
