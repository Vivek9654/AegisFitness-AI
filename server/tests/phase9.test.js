import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import app from '../src/app.js';
import { buildSafeRankingPipeline, rankAdaptiveCandidates, rankSafeCandidates } from '../src/services/workoutRecommendationService.js';
import { recommendationGenerateSchema, recommendationListQuerySchema, recommendationParamsSchema } from '../src/validators/requestSchemas.js';

const [exercises, rules] = await Promise.all([
  readFile(fileURLToPath(new URL('../data/exercises.json', import.meta.url)), 'utf8').then(JSON.parse),
  readFile(fileURLToPath(new URL('../data/injuryRules.json', import.meta.url)), 'utf8').then(JSON.parse),
]);
const assessment = { activityName: 'gym', activityCategory: 'fitness', fitnessGoal: 'muscle-gain', skillLevel: 'beginner', daysPerWeek: 3, hoursPerSession: 2, availableEquipment: [] };

test('recommendation request schemas validate inputs and Mongo IDs', () => {
  assert.equal(recommendationGenerateSchema.safeParse({}).success, true);
  assert.equal(recommendationGenerateSchema.safeParse({ unsupported: true }).success, false);
  assert.equal(recommendationGenerateSchema.safeParse({ goal: 'nonsense' }).success, false);
  assert.equal(recommendationListQuerySchema.safeParse({ type: 'workout', limit: '20' }).success, true);
  assert.equal(recommendationListQuerySchema.safeParse({ type: 'other' }).success, false);
  assert.equal(recommendationParamsSchema.safeParse({ recommendationId: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(recommendationParamsSchema.safeParse({ recommendationId: 'bad' }).success, false);
});

test('adaptive workout ranking is deterministic and penalizes actual recent reuse', () => {
  const first = rankSafeCandidates(exercises, assessment);
  const history = { hasHistory: true, exerciseUsage: { [String(first[0].exercise._id ?? first[0].exercise.slug)]: 2 }, completedExerciseUsage: {} };
  const rankedA = rankAdaptiveCandidates(first.map(({ exercise }) => exercise), assessment, history);
  const rankedB = rankAdaptiveCandidates(first.map(({ exercise }) => exercise), assessment, history);
  assert.deepEqual(rankedA.map(({ exercise }) => exercise.slug), rankedB.map(({ exercise }) => exercise.slug));
  const reused = rankedA.find(({ exercise }) => exercise.slug === first[0].exercise.slug);
  assert.equal(reused.historyPenalty, 16);
  assert.ok(reused.reasons.some((reason) => reason.includes('Recent-use adjustment')));
  assert.ok(rankedA.find(({ exercise }) => exercise.slug !== first[0].exercise.slug).noveltyBonus > 0);
});

test('empty history falls back to the Phase 5 ranking', () => {
  const candidates = exercises.filter(({ slug }) => ['bodyweight-squat', 'glute-bridge', 'dead-bug'].includes(slug));
  assert.deepEqual(rankAdaptiveCandidates(candidates, assessment, { hasHistory: false }).map(({ exercise, score }) => [exercise.slug, score]), rankSafeCandidates(candidates, assessment).map(({ exercise, score }) => [exercise.slug, score]));
});

test('injury hard filtering completes before the adaptive ranker receives candidates', () => {
  const active = [{ bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] }];
  let rankedInput;
  const output = buildSafeRankingPipeline(exercises, active, rules, assessment, (safe, input) => {
    rankedInput = safe;
    return rankAdaptiveCandidates(safe, input, { hasHistory: true, exerciseUsage: {}, completedExerciseUsage: {} });
  });
  assert.ok(output.safety.excluded.some(({ exercise }) => exercise.slug === 'bodyweight-squat'));
  assert.ok(!rankedInput.some(({ slug }) => slug === 'bodyweight-squat'));
  assert.ok(output.ranked.every(({ exercise }) => !exercise.contraindications.includes('avoid-knee-flexion')));
});

test('recommendation endpoints require authentication', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, method, body] of [['/api/recommendations/workout', 'POST', {}], ['/api/recommendations/diet', 'POST', {}], ['/api/recommendations', 'GET'], ['/api/recommendations/507f1f77bcf86cd799439011', 'GET']]) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});
