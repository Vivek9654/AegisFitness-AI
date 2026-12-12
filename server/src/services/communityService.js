import Progress from '../models/Progress.js';
import User from '../models/User.js';

const types = ['gym', 'running', 'yoga'];
const typeOf = (entry) => entry.activityType ?? (entry.workoutId ? 'gym' : 'other');
const completedOf = (rows) => rows.filter((row) => row.completed);
const atOrBefore = (rows, threshold) => rows.length >= threshold ? rows[threshold - 1]?.date ?? null : null;

export function getPeriodStart(period, now = new Date()) {
  if (period === 'monthly') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
}

export function pointsForActivity(entry) {
  if (!entry.completed) return 0;
  const type = typeOf(entry);
  if (type === 'gym') return 10;
  if (type === 'yoga') return 5;
  if (type === 'running') return 5 + Math.floor(entry.distanceKm ?? 0);
  return 0;
}

export function deriveAchievements(records) {
  const completed = completedOf(records).sort((a, b) => new Date(a.date) - new Date(b.date));
  const workouts = completed.filter((entry) => typeOf(entry) === 'gym');
  const runs = completed.filter((entry) => typeOf(entry) === 'running');
  const yoga = completed.filter((entry) => typeOf(entry) === 'yoga');
  const runDistance = runs.reduce((total, entry) => total + (entry.distanceKm ?? 0), 0);
  let cumulativeDistance = 0;
  const distanceDate = (target) => {
    cumulativeDistance = 0;
    for (const run of runs) {
      cumulativeDistance += run.distanceKm ?? 0;
      if (cumulativeDistance >= target) return run.date;
    }
    return null;
  };
  const uniqueDays = [...new Set(completed.map((entry) => new Date(entry.date).toISOString().slice(0, 10)))].sort();
  let streak = 0;
  let maxStreak = 0;
  let streakEarnedAt = null;
  let previousDay = null;
  for (const day of uniqueDays) {
    const current = new Date(`${day}T00:00:00.000Z`);
    streak = previousDay && current - previousDay === 86400000 ? streak + 1 : 1;
    if (streak > maxStreak) {
      maxStreak = streak;
      if (maxStreak === 7 && streakEarnedAt == null) streakEarnedAt = current.toISOString();
    }
    previousDay = current;
  }
  const definitions = [
    ['first-workout', 'First workout', 'Complete your first gym session.', workouts.length, 1, atOrBefore(workouts, 1)],
    ['five-workouts', 'Five workouts', 'Complete five gym sessions.', workouts.length, 5, atOrBefore(workouts, 5)],
    ['ten-workouts', 'Ten workouts', 'Complete ten gym sessions.', workouts.length, 10, atOrBefore(workouts, 10)],
    ['first-run', 'First run', 'Log your first completed run.', runs.length, 1, atOrBefore(runs, 1)],
    ['ten-km', '10 km runner', 'Record 10 km of completed running.', Number(runDistance.toFixed(2)), 10, distanceDate(10)],
    ['twenty-five-km', '25 km runner', 'Record 25 km of completed running.', Number(runDistance.toFixed(2)), 25, distanceDate(25)],
    ['first-yoga', 'First yoga session', 'Complete your first yoga session.', yoga.length, 1, atOrBefore(yoga, 1)],
    ['five-yoga', 'Five yoga sessions', 'Complete five yoga sessions.', yoga.length, 5, atOrBefore(yoga, 5)],
    ['seven-day-streak', '7-day activity streak', 'Record completed activity on seven consecutive days.', maxStreak, 7, streakEarnedAt],
  ];
  return definitions.map(([key, title, description, progress, target, earnedAt]) => ({
    key, title, description, progress: Number(progress.toFixed?.(2) ?? progress), target,
    unlocked: earnedAt != null, earnedAt,
  }));
}

function activityText(type, rows) {
  if (type === 'running') return `${rows.length} run${rows.length === 1 ? '' : 's'} · ${Number(rows.reduce((sum, row) => sum + (row.distanceKm ?? 0), 0).toFixed(1))} km`;
  if (type === 'yoga') return `${rows.length} yoga session${rows.length === 1 ? '' : 's'}`;
  return `${rows.length} workout${rows.length === 1 ? '' : 's'}`;
}

function displayName(name, rank) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) return `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
  return `Athlete ${String(rank).padStart(2, '0')}`;
}

export async function getLeaderboard({ activity = 'all', period = 'weekly', limit = 20 } = {}, now = new Date()) {
  const query = {
    completed: true,
    date: { $gte: getPeriodStart(period, now) },
  };
  if (activity === 'all') query.$or = [{ activityType: { $in: types } }, { activityType: { $exists: false }, workoutId: { $exists: true } }];
  else if (activity === 'workouts') query.$or = [{ activityType: 'gym' }, { activityType: { $exists: false }, workoutId: { $exists: true } }];
  else query.activityType = activity;
  const rows = await Progress.find(query).select('userId activityType workoutId distanceKm durationMinutes date').lean();
  const grouped = new Map();
  for (const row of rows) {
    const key = String(row.userId);
    const group = grouped.get(key) ?? [];
    group.push(row);
    grouped.set(key, group);
  }
  const ranked = [...grouped.entries()].map(([userId, entries]) => ({
    userId,
    entries,
    points: entries.reduce((total, entry) => total + pointsForActivity(entry), 0),
  })).sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId)).slice(0, limit);
  if (!ranked.length) return { activity, period, items: [] };
  const users = await User.find({ _id: { $in: ranked.map(({ userId }) => userId) } }).select('name').lean();
  const names = new Map(users.map((user) => [String(user._id), user.name]));
  return {
    activity, period,
    items: ranked.map((row, index) => {
      const type = activity === 'all' ? null : activity === 'workouts' ? 'gym' : activity;
      const displayRows = type ? row.entries.filter((entry) => typeOf(entry) === type) : row.entries;
      return { rank: index + 1, displayName: displayName(names.get(row.userId) ?? '', index + 1), points: row.points, activity: type ? activityText(type, displayRows) : `${row.entries.length} activities` };
    }),
  };
}

export async function getUserAchievements(userId) {
  const rows = await Progress.find({ userId, completed: true }).select('activityType workoutId distanceKm date').sort({ date: 1, _id: 1 }).lean();
  return deriveAchievements(rows);
}
