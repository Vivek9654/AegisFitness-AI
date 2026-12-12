import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import app from '../src/app.js';
import { filterExercisesByInjury } from '../src/services/injurySafetyFilter.js';
import { buildSafeRankingPipeline, buildSafetyExclusionDecisions } from '../src/services/workoutRecommendationService.js';
import { injuryCreateSchema, injuryIdParamsSchema } from '../src/validators/requestSchemas.js';

const readData = (name) => readFile(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8').then(JSON.parse);
const [exercises, rules] = await Promise.all([readData('exercises.json'), readData('injuryRules.json')]);
const assessment = {
  activityName: 'badminton', activityCategory: 'racket-sport', fitnessGoal: 'muscle-gain', skillLevel: 'intermediate',
  daysPerWeek: 3, hoursPerSession: 1, availableEquipment: ['resistance band'],
};

test('injury request schemas validate CRUD data and Mongo IDs', () => {
  const valid = { bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', status: 'current' };
  assert.equal(injuryCreateSchema.safeParse(valid).success, true);
  assert.equal(injuryCreateSchema.safeParse({ bodyPart: 'knee', status: 'current' }).success, false);
  assert.equal(injuryCreateSchema.safeParse({ ...valid, status: 'healed' }).success, false);
  assert.equal(injuryCreateSchema.safeParse({ ...valid, ruleKey: 'unknown/key' }).success, false);
  assert.equal(injuryIdParamsSchema.safeParse({ id: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(injuryIdParamsSchema.safeParse({ id: 'not-an-id' }).success, false);
});

test('multiple injury restrictions remove every conflict and retain non-conflicting exercises', () => {
  const injuries = [
    { bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] },
    { bodyPart: 'wrist', ruleKey: 'user-selected-wrist-extension-restriction', restrictions: [] },
    { bodyPart: 'shoulder', ruleKey: 'user-selected-overhead-restriction', restrictions: [] },
  ];
  const result = filterExercisesByInjury(exercises, injuries, rules);
  const unsafeSlugs = result.excluded.map(({ exercise }) => exercise.slug);
  assert.ok(unsafeSlugs.includes('bodyweight-squat'));
  assert.ok(unsafeSlugs.includes('wall-push-up'));
  assert.ok(unsafeSlugs.includes('overhead-press'));
  assert.ok(result.safe.some(({ slug }) => slug === 'resistance-band-row'));
  assert.ok(result.excluded.every(({ reasons }) => reasons.length > 0));
});

test('active injury hard filters run before the ranking function receives candidates', () => {
  const active = [{ bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] }];
  let rankInputs;
  const output = buildSafeRankingPipeline(exercises, active, rules, assessment, (safe) => {
    rankInputs = safe;
    return safe.map((exercise) => ({ exercise, score: 1 }));
  });
  assert.ok(output.eligible.some(({ slug }) => slug === 'bodyweight-squat'));
  assert.ok(output.safety.excluded.some(({ exercise }) => exercise.slug === 'bodyweight-squat'));
  assert.ok(!rankInputs.some(({ slug }) => slug === 'bodyweight-squat'));
  assert.ok(output.ranked.every(({ exercise }) => !exercise.contraindications.includes('avoid-knee-flexion')));
});

test('only mapped alternatives that pass the same injury filter are presented', () => {
  const relevant = exercises.filter(({ slug }) => ['bodyweight-squat', 'resistance-band-row', 'wall-push-up'].includes(slug));
  const injuries = [
    { bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] },
    { bodyPart: 'wrist', ruleKey: 'user-selected-wrist-extension-restriction', restrictions: [] },
  ];
  const decisions = filterExercisesByInjury(relevant, injuries, rules);
  const excluded = decisions.excluded.find(({ exercise }) => exercise.slug === 'bodyweight-squat');
  const [decision] = buildSafetyExclusionDecisions([excluded], decisions.safe);
  assert.ok(decision.reasons.some((reason) => reason.includes('knee')));
  assert.ok(decision.safeAlternatives.some(({ slug }) => slug === 'resistance-band-row'));
  assert.ok(!decision.safeAlternatives.some(({ slug }) => slug === 'wall-push-up'));
});

test('no supported safe alternative is reported clearly', () => {
  const [decision] = buildSafetyExclusionDecisions([{
    exercise: { slug: 'bodyweight-squat', name: 'Bodyweight Squat' }, conflicts: ['avoid-knee-flexion'], reasons: ['Knee restriction applies.'],
    matchedRules: [{ alternativeExerciseSlugs: ['missing-reference-exercise'] }],
  }], []);
  assert.equal(decision.alternativeAvailable, false);
  assert.match(decision.alternativeMessage, /No supported alternative/);
  assert.deepEqual(decision.safeAlternatives, []);
});

test('injury endpoints require authentication', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, method] of [['/api/injuries', 'GET'], ['/api/injuries', 'POST'], ['/api/injuries/507f1f77bcf86cd799439011', 'PUT'], ['/api/injuries/507f1f77bcf86cd799439011', 'DELETE']]) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(method === 'POST' || method === 'PUT' ? { body: '{}' } : {}) });
    assert.equal(response.status, 401);
  }
});
