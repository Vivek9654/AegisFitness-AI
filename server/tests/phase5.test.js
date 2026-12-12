import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import app from '../src/app.js';
import { buildSafeRankingPipeline, rankSafeCandidates, selectEligibleCandidates } from '../src/services/workoutRecommendationService.js';
import { exerciseKeySchema, exerciseListQuerySchema, workoutGenerateSchema, workoutListQuerySchema } from '../src/validators/requestSchemas.js';

const exercises = JSON.parse(await readFile(fileURLToPath(new URL('../data/exercises.json', import.meta.url)), 'utf8'));
const makeAssessment = (overrides = {}) => ({
  activityName: 'badminton', activityCategory: 'racket-sport', fitnessGoal: 'muscle-gain',
  skillLevel: 'intermediate', daysPerWeek: 3, hoursPerSession: 1,
  availableEquipment: ['resistance band'], ...overrides,
});

test('catalog query and exercise-key request validation cover supported filters', () => {
  assert.equal(exerciseListQuerySchema.safeParse({ category: 'core', activity: 'yoga', goal: 'general-fitness', limit: '20' }).success, true);
  assert.equal(exerciseListQuerySchema.safeParse({ category: 'not-real' }).success, false);
  assert.equal(exerciseKeySchema.safeParse({ exerciseKey: 'bodyweight-squat' }).success, true);
  assert.equal(exerciseKeySchema.safeParse({ exerciseKey: 'bad slug' }).success, false);
  assert.equal(workoutGenerateSchema.safeParse({}).success, true);
  assert.equal(workoutGenerateSchema.safeParse({ exerciseIds: ['invalid'] }).success, false);
  assert.equal(workoutListQuerySchema.safeParse({ limit: '101' }).success, false);
});

test('activity and goal eligibility select compatible seeded exercises', () => {
  const eligible = selectEligibleCandidates(exercises, makeAssessment());
  const slugs = new Set(eligible.map(({ slug }) => slug));
  assert.ok(slugs.has('bodyweight-squat'));
  assert.ok(slugs.has('resistance-band-row'));
  assert.ok(!slugs.has('stationary-cycling'));
  assert.ok(!slugs.has('yoga-cat-cow'));
});

test('skill, equipment, and session duration are hard eligibility constraints', () => {
  const input = makeAssessment({ skillLevel: 'beginner', availableEquipment: [], hoursPerSession: 0.25 });
  const eligible = selectEligibleCandidates(exercises, input);
  const slugs = eligible.map(({ slug }) => slug);
  assert.ok(slugs.includes('bodyweight-squat'));
  assert.ok(!slugs.includes('resistance-band-row'));
  assert.ok(!slugs.includes('dumbbell-row'));
  assert.ok(!slugs.includes('brisk-walk'));
  assert.ok(eligible.every(({ estimatedMinutes }) => estimatedMinutes <= 9));
});

test('ranking prioritizes exact goal/activity and has stable tie ordering', () => {
  const ranked = rankSafeCandidates(selectEligibleCandidates(exercises, makeAssessment()), makeAssessment());
  assert.ok(ranked.length > 0);
  assert.ok(ranked[0].reasons.length >= 4);
  assert.deepEqual([...ranked].map(({ exercise }) => exercise.slug), [...ranked].map(({ exercise }) => exercise.slug).sort((a, b) => {
    const left = ranked.find((entry) => entry.exercise.slug === a).score;
    const right = ranked.find((entry) => entry.exercise.slug === b).score;
    return right - left || a.localeCompare(b);
  }));
});

test('injury filtering excludes conflicts before unsafe candidates can reach ranking', () => {
  const injury = { ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] };
  const rules = [{ key: injury.ruleKey, exclusionTags: ['avoid-knee-flexion'] }];
  let rankedInput;
  const result = buildSafeRankingPipeline(exercises, [injury], rules, makeAssessment(), (safe) => {
    rankedInput = safe;
    return rankSafeCandidates(safe, makeAssessment());
  });
  assert.ok(result.eligible.some(({ slug }) => slug === 'bodyweight-squat'));
  assert.ok(result.safety.excluded.some(({ exercise }) => exercise.slug === 'bodyweight-squat'));
  assert.ok(!rankedInput.some(({ slug }) => slug === 'bodyweight-squat'));
  assert.ok(result.ranked.every(({ exercise }) => !exercise.contraindications.includes('avoid-knee-flexion')));
});

test('catalog endpoints require authentication', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/api/exercises', '/api/exercises/bodyweight-squat']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 401);
  }
  const generation = await fetch(`${base}/api/workouts/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(generation.status, 401);
});
