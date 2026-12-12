import { useEffect, useMemo, useState } from 'react';
import { api, formatApiError } from '../services/api.js';
import { Button, Card, EmptyState, Field, Loading, Notice, SelectInput, TextInput } from './ui.jsx';

export function ExerciseSessionLogger({ token, onSaved }) {
  const [workouts, setWorkouts] = useState([]);
  const [workoutId, setWorkoutId] = useState('');
  const [exerciseId, setExerciseId] = useState('');
  const [setCount, setSetCount] = useState('3');
  const [repetitions, setRepetitions] = useState('');
  const [loadValue, setLoadValue] = useState('');
  const [loadUnit, setLoadUnit] = useState('kg');
  const [durationSeconds, setDurationSeconds] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let alive = true;
    api.workouts(token).then((items) => { if (alive) setWorkouts(items); })
      .catch((issue) => { if (alive) setError(formatApiError(issue)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [token]);

  const selectedWorkout = workouts.find((workout) => workout._id === workoutId);
  const exercises = useMemo(() => [...new Map((selectedWorkout?.days ?? []).flatMap((day) => day.mainWorkout ?? []).filter(Boolean).map((exercise) => [String(exercise._id), exercise])).values()], [selectedWorkout]);

  async function submit(event) {
    event.preventDefault();
    const exercise = exercises.find((item) => String(item._id) === exerciseId);
    if (!selectedWorkout || !exercise) return setError('Choose an exercise from one of your saved workout plans.');
    if (repetitions === '' && durationSeconds === '') return setError('Enter recorded repetitions or duration.');
    if (loadValue !== '' && Number(loadValue) < 0) return setError('Load cannot be negative.');
    setBusy(true); setError(''); setSuccess('');
    const count = Number(setCount);
    const set = (setNumber) => ({
      setNumber,
      ...(repetitions !== '' ? { repetitions: Number(repetitions) } : {}),
      ...(durationSeconds !== '' ? { durationSeconds: Number(durationSeconds) } : {}),
      ...(loadValue !== '' ? { loadValue: Number(loadValue), loadUnit } : {}),
      completed: true,
      recordedAt: new Date().toISOString(),
    });
    try {
      const saved = await api.createProgress(token, {
        workoutId,
        activityType: 'gym',
        activityName: exercise.name,
        completed: true,
        date: new Date().toISOString(),
        exerciseLogs: [{ exerciseId, completed: true, recordedAt: new Date().toISOString(), sets: Array.from({ length: count }, (_, index) => set(index + 1)) }],
      });
      onSaved?.(saved);
      setSuccess(`${exercise.name} session saved. Your recorded sets are linked to the workout.`);
      setRepetitions(''); setLoadValue(''); setDurationSeconds('');
    } catch (issue) { setError(formatApiError(issue)); }
    finally { setBusy(false); }
  }

  return <Card className="exercise-session-logger"><div className="panel-heading"><div><p className="eyebrow">Workout performance</p><h2>Log an exercise</h2></div></div><p className="subtle">Only exercises included in your saved workout can be logged here. Enter the values you actually completed.</p><Notice tone="error">{error}</Notice><Notice tone="success">{success}</Notice>{loading ? <Loading/> : workouts.length ? <form className="form-grid" onSubmit={submit}><Field label="Saved workout"><SelectInput required value={workoutId} onChange={(event) => { setWorkoutId(event.target.value); setExerciseId(''); }}><option value="">Choose a workout</option>{workouts.map((workout) => <option value={workout._id} key={workout._id}>{workout.goal} · {new Date(workout.createdAt).toLocaleDateString()}</option>)}</SelectInput></Field><Field label="Exercise"><SelectInput required disabled={!exercises.length} value={exerciseId} onChange={(event) => setExerciseId(event.target.value)}><option value="">Choose an exercise</option>{exercises.map((exercise) => <option key={exercise._id} value={exercise._id}>{exercise.name}</option>)}</SelectInput></Field><Field label="Sets (same entered values for each set)"><TextInput type="number" min="1" max="30" required value={setCount} onChange={(event) => setSetCount(event.target.value)}/></Field><Field label="Repetitions per set"><TextInput type="number" min="0" max="100000" value={repetitions} onChange={(event) => setRepetitions(event.target.value)} placeholder="If applicable"/></Field><Field label="Load (optional)"><TextInput type="number" min="0" max="1000" step="0.1" value={loadValue} onChange={(event) => setLoadValue(event.target.value)} placeholder="Recorded load"/></Field><Field label="Load unit"><SelectInput value={loadUnit} onChange={(event) => setLoadUnit(event.target.value)}><option value="kg">kg</option><option value="lb">lb</option></SelectInput></Field><Field label="Duration per set (seconds)"><TextInput type="number" min="0" max="86400" value={durationSeconds} onChange={(event) => setDurationSeconds(event.target.value)} placeholder="If applicable"/></Field><Button type="submit" disabled={busy || !workoutId || !exerciseId}>{busy ? 'Saving record…' : 'Save exercise record'}</Button></form> : <EmptyState title="No saved workouts to log">Generate a workout first. Exercise logs must be associated with one of its exercises.</EmptyState>}</Card>;
}
