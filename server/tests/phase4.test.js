import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildSafeRankingPipeline, buildSafetyExclusionDecisions, rankSafeCandidates } from '../src/services/workoutRecommendationService.js';
import { buildWeeklySelections, calculateExerciseProgression, buildProgressionSuggestions } from '../src/services/workoutProgression.js';
import { progressCreateSchema, progressUpdateSchema } from '../src/validators/requestSchemas.js';
import { filterExercisesByInjury } from '../src/services/injurySafetyFilter.js';
import { assertWorkoutExerciseOwnership } from '../src/services/progressService.js';

const [catalog, rules] = await Promise.all([
  readFile(fileURLToPath(new URL('../data/exercises.json', import.meta.url)), 'utf8').then(JSON.parse),
  readFile(fileURLToPath(new URL('../data/injuryRules.json', import.meta.url)), 'utf8').then(JSON.parse),
]);
const assessment = { activityName: 'gym', activityCategory: 'fitness', fitnessGoal: 'muscle-gain', skillLevel: 'beginner', daysPerWeek: 3, hoursPerSession: 1, availableEquipment: [] };

test('weekly planner rotates suitable safe choices where alternatives fit', () => {
  const candidates = ['a', 'b', 'c', 'd'].map((slug, index) => ({ exercise: { slug, estimatedMinutes: 6, _id: slug }, score: 100 - index }));
  const days = buildWeeklySelections(candidates, 3, 20);
  assert.deepEqual(days.map(({ selected }) => selected.map(({ exercise }) => exercise.slug)), [['a', 'b', 'c'], ['d', 'a', 'b'], ['c', 'd', 'a']]);
  assert.ok(days.flatMap(({ selected }) => selected).every(({ exercise }) => candidates.some(({ exercise: candidate }) => candidate === exercise)));
});

test('exercise-level log validation requires workout ownership context and coherent set values', () => {
  const base = { completed: true, workoutId: '507f1f77bcf86cd799439011', exerciseLogs: [{ exerciseId: '507f1f77bcf86cd799439012', completed: true, sets: [{ setNumber: 1, repetitions: 8, completed: true }] }] };
  assert.equal(progressCreateSchema.safeParse(base).success, true);
  assert.equal(progressCreateSchema.safeParse({ ...base, workoutId: undefined }).success, false);
  assert.equal(progressCreateSchema.safeParse({ ...base, exerciseLogs: [{ ...base.exerciseLogs[0], sets: [{ setNumber: 1, completed: true }] }] }).success, false);
  assert.equal(progressCreateSchema.safeParse({ ...base, exerciseLogs: [{ ...base.exerciseLogs[0], sets: [{ setNumber: 1, repetitions: 8, loadValue: 20, completed: true }] }] }).success, false);
  assert.equal(progressUpdateSchema.safeParse({ exerciseLogs: base.exerciseLogs }).success, true);
});

test('exercise logs must refer to exercises in the selected owned workout', () => {
  assert.doesNotThrow(() => assertWorkoutExerciseOwnership({ days: [{ mainWorkout: ['exercise-a'] }] }, [{ exerciseId: 'exercise-a' }]));
  assert.throws(() => assertWorkoutExerciseOwnership({ days: [{ mainWorkout: ['exercise-a'] }] }, [{ exerciseId: 'exercise-b' }]), { code: 'EXERCISE_NOT_IN_WORKOUT', statusCode: 422 });
});

test('progression stays unavailable with empty or insufficient exercise history', () => {
  assert.equal(calculateExerciseProgression([]).available, false);
  assert.match(calculateExerciseProgression([{ completed: true, sets: [{ completed: true, repetitions: 8 }] }]).reason, /three completed/);
});

test('progression suggestion uses only three comparable, recorded completed sessions', () => {
  const logs = [1, 2, 3].map((day) => ({ date: `2026-10-0${day}T00:00:00.000Z`, exerciseLogs: [{ exerciseId: 'safe-id', completed: true, sets: [{ setNumber: 1, repetitions: 10, loadValue: 5, loadUnit: 'kg', completed: true }, { setNumber: 2, repetitions: 10, loadValue: 5, loadUnit: 'kg', completed: true }] }] }));
  const [suggestion] = buildProgressionSuggestions([{ _id: 'safe-id', name: 'Safe movement' }], logs);
  assert.equal(suggestion.available, true);
  assert.equal(suggestion.addedRepetitionsPerSet, 1);
  assert.equal(suggestion.loadValue, 5);
  assert.equal(calculateExerciseProgression([...logs.slice(0, 2).map(({ exerciseLogs }) => exerciseLogs[0]), { ...logs[2].exerciseLogs[0], sets: [{ setNumber: 1, repetitions: 10, loadValue: 7, loadUnit: 'kg', completed: true }] }]).available, false);
});

test('supported alternatives must be catalog-mapped and pass injury, activity, goal, skill and equipment filters', () => {
  const activeInjuries = [{ bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] }];
  const result = buildSafeRankingPipeline(catalog, activeInjuries, rules, { ...assessment, activityName: 'badminton', activityCategory: 'racket-sport', fitnessGoal: 'muscle-gain', skillLevel: 'intermediate', hoursPerSession: 1, availableEquipment: ['resistance band'] });
  const unsafe = result.safety.excluded.find(({ exercise }) => exercise.slug === 'bodyweight-squat');
  const [decision] = buildSafetyExclusionDecisions([unsafe], result.safety.safe);
  assert.ok(decision.safeAlternatives.some(({ slug }) => slug === 'resistance-band-row'));
  assert.ok(!decision.safeAlternatives.some(({ slug }) => slug === 'wall-push-up'));
});

test('hard injury filtering precedes ranking, weekly selection, substitutions and progression', () => {
  const injury = [{ bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] }];
  let rankInput;
  const output = buildSafeRankingPipeline(catalog, injury, rules, { ...assessment, activityName: 'badminton', activityCategory: 'racket-sport', fitnessGoal: 'muscle-gain', skillLevel: 'intermediate', hoursPerSession: 1, availableEquipment: ['resistance band'] }, (safe) => { rankInput = safe; return rankSafeCandidates(safe, { ...assessment, activityName: 'badminton', activityCategory: 'racket-sport', fitnessGoal: 'muscle-gain', skillLevel: 'intermediate', hoursPerSession: 1, availableEquipment: ['resistance band'] }); });
  assert.ok(output.safety.excluded.some(({ exercise }) => exercise.slug === 'bodyweight-squat'));
  assert.ok(!rankInput.some(({ slug }) => slug === 'bodyweight-squat'));
  const weekly = buildWeeklySelections(output.ranked, 3, 54);
  assert.ok(weekly.flatMap(({ selected }) => selected).every(({ exercise }) => output.safety.safe.includes(exercise)));
  const suggestions = buildProgressionSuggestions(output.safety.safe, [{ exerciseLogs: [{ exerciseId: catalog.find(({ slug }) => slug === 'bodyweight-squat')._id, completed: true, sets: [{ setNumber: 1, repetitions: 20, completed: true }] }] }]);
  assert.ok(!suggestions.some(({ exerciseName }) => exerciseName === 'Bodyweight Squat'));
});
