export function calculatePaceMinutesPerKm(distanceKm, durationMinutes) {
  const distance = Number(distanceKm);
  const duration = Number(durationMinutes);
  if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(duration) || duration <= 0) return null;
  return Number((duration / distance).toFixed(2));
}

export function formatPace(minutesPerKm) {
  if (!Number.isFinite(minutesPerKm) || minutesPerKm <= 0) return '—';
  const totalSeconds = Math.round(minutesPerKm * 60);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')} /km`;
}

export function getProgressType(entry) {
  return entry?.activityType ?? (entry?.workoutId ? 'gym' : 'other');
}

export function runningMetrics(entries) {
  const runs = entries.filter((entry) => getProgressType(entry) === 'running' && entry.completed);
  const distanceKm = runs.reduce((sum, entry) => sum + (Number(entry.distanceKm) || 0), 0);
  const durationMinutes = runs.reduce((sum, entry) => sum + (Number(entry.durationMinutes) || 0), 0);
  return {
    sessions: runs.length,
    distanceKm: Number(distanceKm.toFixed(2)),
    durationMinutes,
    paceMinutesPerKm: calculatePaceMinutesPerKm(distanceKm, durationMinutes),
  };
}
