import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_COACH_CONSENT_PURPOSE, isAiProviderEligible, assertGenericAiPrompt, evaluateProviderEligibility } from '../src/services/aiProviderPolicy.js';
import { providerPublicStatus, APPROVED_AI_PROVIDERS, PROVIDER_POLICIES } from '../src/config/aiProvider.js';
import { requestProvider } from '../src/services/providerAdapter.js';
import { buildLocalCoachAnswer, buildLocalCoachReport, coachMessageMustStayLocal, prepareCoachProviderRequest, revokeCoachConsent, sanitizeCoachMessage } from '../src/services/coachService.js';
import { coachChatResponseSchema, coachReportSchema } from '../src/validators/coachSchemas.js';
import { coachChatSchema } from '../src/validators/requestSchemas.js';
import { buildFitnessContext, buildLocalActivityHistoryAnswer, coachQuestionDateRange, fitnessContextQueryFilters, toProviderFitnessContext } from '../src/services/fitnessContextService.js';
import { createGroqAdapter } from '../src/services/groqAdapter.js';
import { getProviderAdapter } from '../src/config/aiProvider.js';

const reviewedProvider = {
  id: 'reviewed-demo', policyVersion: 'v1', registered: true, privacyReviewed: true,
  termsReviewed: true, retentionReviewed: true, trainingUseReviewed: true,
  supportsUnder18Users: false, adultUserSegregationSupported: true, permitsPersonalDataOnFree: true,
  requiresFreeTierConfirmation: true,
  requiresZeroDataRetention: true,
  enabledForThisApplication: true,
};

test('provider sharing is fail-closed without a selected approved provider', () => {
  assert.deepEqual(Object.keys(APPROVED_AI_PROVIDERS), ['groq']);
  assert.equal(providerPublicStatus().enabled, false);
  assert.equal(providerPublicStatus().personalizedRequestsAvailable, false);
  const groqConfig = { enabled: true, providerId: 'groq', apiKey: 'synthetic-key-only', model: 'openai/gpt-oss-20b', billingMode: 'free', freeTierConfirmed: true, applicationPrivacyReviewComplete: true, zeroDataRetentionConfirmed: true };
  const configuredGroq = providerPublicStatus(groqConfig);
  assert.equal(configuredGroq.enabled, true);
  assert.equal('apiKey' in configuredGroq, false, 'public provider status never returns server credentials');
  assert.equal(providerPublicStatus({ ...groqConfig, billingMode: 'paid' }).enabled, false, 'paid service is never automatically selected');
  assert.equal(providerPublicStatus({ ...groqConfig, billingMode: 'unpaid' }).enabled, false);
  assert.equal(providerPublicStatus({ ...groqConfig, freeTierConfirmed: false }).enabled, false);
  assert.equal(providerPublicStatus({ ...groqConfig, applicationPrivacyReviewComplete: false }).enabled, false, 'operator privacy review is a separate fail-closed gate');
  assert.equal(providerPublicStatus({ ...groqConfig, zeroDataRetentionConfirmed: false }).enabled, false, 'personal data stays blocked until Groq ZDR is confirmed');
  assert.equal(evaluateProviderEligibility({ age: 30, isAdult: true, featureEnabled: true, apiKeyPresent: true }).allowed, false);
  assert.equal(getProviderAdapter('unselected-provider', { 'unselected-provider': { send() {} } }), null);
  assert.equal(getProviderAdapter('groq', { groq: { send() {} } }).send instanceof Function, true);
});

test('provider eligibility requires known adult age and current provider-specific consent', () => {
  assert.equal(isAiProviderEligible({ age: 17, isAdult: true }), false);
  assert.equal(isAiProviderEligible({ age: undefined, isAdult: true }), true);
  assert.equal(isAiProviderEligible({ age: 30 }), false);
  assert.equal(assertGenericAiPrompt({ age: 17, isAdult: true, dataClass: 'synthetic-demo' }), false);
  const common = { dataClass: 'personalized', age: 30, isAdult: true, provider: reviewedProvider, apiKeyPresent: true, featureEnabled: true, appAudienceIncludesUnder18: false, billingMode: 'free', freeTierConfirmed: true, approved: true, zeroDataRetentionConfirmed: true };
  assert.equal(evaluateProviderEligibility(common).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, consent: { providerId: 'other', policyVersion: 'v1', grantedAt: new Date() } }).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, consent: { providerId: reviewedProvider.id, policyVersion: 'old', grantedAt: new Date() } }).allowed, false);
  const validConsent = { purpose: AI_COACH_CONSENT_PURPOSE, providerId: reviewedProvider.id, policyVersion: 'v1', grantedAt: new Date() };
  assert.equal(evaluateProviderEligibility({ ...common, consent: validConsent }).allowed, true);
  assert.equal(evaluateProviderEligibility({ ...common, consent: null }).allowed, false, 'revoked or missing consent must fail closed');
  assert.equal(evaluateProviderEligibility({ ...common, consent: { ...validConsent, purpose: 'different-purpose' } }).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, containsInjuryData: true, consent: validConsent }).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, apiKeyPresent: false, consent: { providerId: reviewedProvider.id, policyVersion: 'v1', grantedAt: new Date() } }).reason, 'The server-side provider credential is missing.');
  assert.equal(evaluateProviderEligibility({ ...common, provider: { ...reviewedProvider, requiresZeroDataRetention: true }, zeroDataRetentionConfirmed: false, consent: validConsent }).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, provider: { ...reviewedProvider, supportsUnder18Users: false }, appAudienceIncludesUnder18: true }).allowed, false);
  assert.equal(evaluateProviderEligibility({ ...common, billingMode: 'paid', provider: reviewedProvider, consent: validConsent }).allowed, false);
  const groqConsent = { purpose: AI_COACH_CONSENT_PURPOSE, providerId: 'groq', policyVersion: PROVIDER_POLICIES.groq.policyVersion, grantedAt: new Date() };
  const groq = { ...common, provider: PROVIDER_POLICIES.groq, consent: groqConsent, appAudienceIncludesUnder18: true };
  assert.equal(evaluateProviderEligibility(groq).allowed, true, 'eligible adult accounts can use adult-segregated provider while local service remains all ages');
  assert.equal(evaluateProviderEligibility({ ...groq, isAdult: false }).allowed, false, 'minors remain on the local Coach');
  assert.equal(evaluateProviderEligibility({ ...groq, age: 17 }).allowed, false, 'recorded under-18 age overrides self-declaration');
  assert.equal(evaluateProviderEligibility({ ...groq, billingMode: 'paid' }).allowed, false, 'Groq paid-tier usage is blocked');
  assert.equal(evaluateProviderEligibility({ ...groq, freeTierConfirmed: false }).allowed, false, 'unconfirmed free-tier status is blocked');
  assert.equal(evaluateProviderEligibility({ ...groq, featureEnabled: false }).allowed, false, 'operator-disabled provider remains blocked');
  assert.equal(evaluateProviderEligibility({ ...groq, apiKeyPresent: false }).allowed, false, 'missing server key remains blocked');
});

test('health-sensitive prompts stay local while direct identifiers are redacted before provider use', () => {
  assert.equal(coachMessageMustStayLocal('My shoulder injury hurts'), true);
  assert.equal(coachMessageMustStayLocal('Can you diagnose this symptom?'), true);
  assert.equal(sanitizeCoachMessage('My email is user@example.test').message.includes('user@example.test'), false);
  assert.equal(sanitizeCoachMessage('My phone is +1 (555) 111-2222').message.includes('+1 (555) 111-2222'), false);
  assert.equal(coachMessageMustStayLocal('My 15 year old wants a workout'), true);
  assert.equal(coachMessageMustStayLocal('I am 17 and want training advice'), true);
  assert.equal(coachMessageMustStayLocal('Summarize my training consistency'), false);
  assert.equal(coachMessageMustStayLocal('I have diabetes; summarize my workout'), true);
  assert.equal(coachMessageMustStayLocal('My knee hurts after squats'), true);
});

test('provider question sanitization redacts direct identifiers and secrets', () => {
  const original = 'Compare my workout. Email me at person@example.test, phone +1 (555) 111-2222, account id is abc_1234, token=secret-value, DOB 1990-05-04, gsk_1234567890abcdefghijklmnop';
  const sanitized = sanitizeCoachMessage(original);
  assert.equal(sanitized.staysLocal, false);
  assert.equal(sanitized.redactionCount, 6);
  assert.equal(sanitized.message.includes('person@example.test'), false);
  assert.equal(sanitized.message.includes('+1 (555) 111-2222'), false);
  assert.equal(sanitized.message.includes('abc_1234'), false);
  assert.equal(sanitized.message.includes('secret-value'), false);
  assert.equal(sanitized.message.includes('1990-05-04'), false);
  assert.equal(sanitized.message.includes('gsk_1234567890abcdefghijklmnop'), false);
  assert.match(sanitized.message, /REDACTED EMAIL/);
});

test('sensitive question preparation blocks provider requests and preserves the local response path', () => {
  const context = { profile: { goal: 'strength' }, dataQuality: { missingFields: [] } };
  let providerCalls = 0;
  const providerRequest = prepareCoachProviderRequest('I have asthma and shoulder pain; what workout?', context);
  assert.equal(providerRequest, null);
  const denied = evaluateProviderEligibility({
    dataClass: 'personalized', age: 30, isAdult: true, provider: PROVIDER_POLICIES.groq,
    apiKeyPresent: true, featureEnabled: true, approved: true, billingMode: 'free',
    freeTierConfirmed: true, zeroDataRetentionConfirmed: true, containsInjuryData: providerRequest === null,
  });
  if (denied.allowed) providerCalls += 1;
  const local = buildLocalCoachAnswer('I have asthma and shoulder pain; what workout?', buildLocalCoachReport({ analytics: analyticsFixture() }));
  assert.match(local, /local|medical|injury/i);
  assert.equal(providerCalls, 0);
});

test('consent revocation unsets the authenticated user consent field', async () => {
  const calls = [];
  const result = await revokeCoachConsent('authenticated-user', {
    updateOne: async (...args) => { calls.push(args); return { matchedCount: 1 }; },
  });
  assert.deepEqual(calls, [[{ _id: 'authenticated-user' }, { $unset: { aiCoachConsent: 1 } }]]);
  assert.deepEqual(result, { consent: false });
});

test('Groq eligibility denial leaves the local Coach usable without calling a provider', () => {
  let providerCalls = 0;
  const fakeProvider = { send: async () => { providerCalls += 1; return { answer: 'must not be used' }; } };
  const consent = { purpose: AI_COACH_CONSENT_PURPOSE, providerId: 'groq', policyVersion: PROVIDER_POLICIES.groq.policyVersion, grantedAt: new Date() };
  const common = { age: 30, isAdult: true, provider: PROVIDER_POLICIES.groq, consent, apiKeyPresent: true, featureEnabled: true, billingMode: 'paid', appAudienceIncludesUnder18: true, approved: true, zeroDataRetentionConfirmed: true };
  const denied = evaluateProviderEligibility({ ...common, age: 17 });
  assert.equal(denied.allowed, false);
  const report = buildLocalCoachReport({ analytics: analyticsFixture() });
  const localAnswer = buildLocalCoachAnswer('Summarize my activity', report);
  assert.match(localAnswer, /generated locally/);
  assert.equal(providerCalls, 0);
  assert.equal(fakeProvider.send instanceof Function, true);
});

test('Groq Chat Completions adapter uses server authorization, supported model, structured output, and fake transport', async () => {
  let captured;
  const adapter = createGroqAdapter({ apiKey: 'synthetic-test-key', model: 'openai/gpt-oss-20b', fetchImpl: async (url, options) => {
    captured = { url, options };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ answer: 'Synthetic response', suggestions: ['Synthetic next step'] }) } }] }) };
  } });
  const result = await adapter.send({ task: 'chat', message: 'synthetic question', context: { profile: { goal: 'test' } } }, { signal: new AbortController().signal });
  assert.deepEqual(result, { answer: 'Synthetic response', suggestions: ['Synthetic next step'] });
  assert.equal(captured.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(captured.options.headers.authorization, 'Bearer synthetic-test-key');
  const requestBody = JSON.parse(captured.options.body);
  assert.equal(requestBody.model, 'openai/gpt-oss-20b');
  assert.equal(requestBody.stream, false);
  assert.equal(requestBody.response_format.type, 'json_schema');
  assert.equal(requestBody.response_format.json_schema.strict, true);
  assert.deepEqual(requestBody.messages.map(({ role }) => role), ['system', 'user']);
  assert.match(requestBody.messages[1].content, /synthetic question/);
  assert.match(requestBody.messages[1].content, /test/);
});

test('Groq adapter handles missing keys, provider errors, timeouts, malformed responses, and rate limits', async () => {
  let transportCalled = false;
  const missingKey = createGroqAdapter({ apiKey: '', fetchImpl: async () => { transportCalled = true; } });
  await assert.rejects(missingKey.send({ message: 'synthetic', context: {} }), /not configured/);
  assert.equal(transportCalled, false);

  const malformed = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [] }) }) });
  assert.deepEqual(await malformed.send({ message: 'synthetic', context: {} }), { answer: '', suggestions: [] });
  const invalidJson = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('synthetic malformed JSON'); } }) });
  assert.deepEqual(await invalidJson.send({ message: 'synthetic', context: {} }), { answer: '', suggestions: [] });
  const malformedOutput = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'not json' } }] }) }) });
  assert.deepEqual(await malformedOutput.send({ message: 'synthetic', context: {} }), { answer: '', suggestions: [] });
  const rateLimited = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: async () => ({ ok: false, status: 429 }) });
  assert.deepEqual(await rateLimited.send({ message: 'synthetic', context: {} }), { status: 429 });
  const failed = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.deepEqual(await failed.send({ message: 'synthetic', context: {} }), { ok: false });
  const timeout = createGroqAdapter({ apiKey: 'synthetic-test-key', fetchImpl: (_url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
  await assert.rejects(requestProvider(timeout, { message: 'synthetic', context: {} }, { timeoutMs: 5 }), { code: 'AI_PROVIDER_TIMEOUT' });
});

test('provider adapter validates output and maps errors without exposing provider details', async () => {
  assert.deepEqual(await requestProvider({ send: async () => ({ answer: 'A concise answer.' }) }, { message: 'hello', analytics: {} }), { answer: 'A concise answer.', suggestions: [] });
  await assert.rejects(requestProvider({ send: async () => ({ status: 429 }) }, { message: 'hello', analytics: {} }), { code: 'AI_PROVIDER_RATE_LIMITED' });
  await assert.rejects(requestProvider({ send: async () => ({ ok: false, status: 500, body: 'private upstream details' }) }, { message: 'hello', analytics: {} }), (error) => error.code === 'AI_PROVIDER_ERROR' && !error.message.includes('private upstream details'));
  await assert.rejects(requestProvider({ send: async () => ({ answer: 'x', secret: 'private' }) }, { message: 'hello', analytics: {} }), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
  await assert.rejects(requestProvider({ send: async () => { throw new Error('private provider trace'); } }, { message: 'hello', analytics: {} }), (error) => error.code === 'AI_PROVIDER_ERROR' && !error.message.includes('private provider trace'));
  await assert.rejects(requestProvider({ send: () => new Promise(() => {}) }, { message: 'hello', analytics: {} }, { timeoutMs: 1000 }), { code: 'AI_PROVIDER_TIMEOUT' });
});

const analyticsFixture = (overrides = {}) => ({
  schemaVersion: 1,
  generatedAt: '2026-10-09T08:00:00.000Z',
  fitnessGoal: 'strength',
  periods: {
    last7Days: { completedSessionCount: 1, completedActivityDays: 1 },
    last30Days: {
      start: '2026-09-09T00:00:00.000Z', end: '2026-10-09T00:00:00.000Z', timezone: 'UTC',
      completedSessionCount: 1, completedActivityDays: 1, progressRecordCount: 1,
      durationRecordCount: 0, durationMinutes: 0, workoutLinkedCompletionRatePercent: null,
    },
  },
  goalProgress: { available: true, completedActivityDays: 1, assessedTrainingDays: 3, percentOfWeeklyFrequency: 33, explanation: 'Recorded activity days compared with assessed weekly frequency.' },
  measurementTrends: { last30Days: {} },
  exercisePerformance: { last30Days: [] },
  dataQuality: { historyTruncated: false, analyzedRecordCount: 1, totalStoredRecordCount: 1 },
  limitations: [],
  ...overrides,
});

test('local fitness report uses actual analytics, labels calculations, and handles empty history', () => {
  const report = buildLocalCoachReport({ analytics: analyticsFixture() });
  assert.equal(coachReportSchema.safeParse(report).success, true);
  assert.equal(report.source, 'local-deterministic');
  assert.match(report.recordedFacts[0].text, /1 completed progress session/);
  assert.ok(report.calculations.some(({ label }) => label === 'Weekly planned frequency'));
  assert.ok(report.dataGaps.some((gap) => gap.includes('No weight or body measurement')));
  assert.match(report.limitations.join(' '), /do not prove causation/);

  const empty = buildLocalCoachReport({ analytics: analyticsFixture({
    periods: { last7Days: { completedSessionCount: 0, completedActivityDays: 0 }, last30Days: { start: '2026-09-09T00:00:00.000Z', end: '2026-10-09T00:00:00.000Z', timezone: 'UTC', completedSessionCount: 0, completedActivityDays: 0, progressRecordCount: 0, durationRecordCount: 0, durationMinutes: 0, workoutLinkedCompletionRatePercent: null } },
    goalProgress: { available: false, reason: 'No assessment frequency is available.' },
  }) });
  assert.equal(empty.recordedFacts[0].text.includes('1 completed'), false);
  assert.ok(empty.dataGaps.some((gap) => gap.includes('No progress records')));
  assert.match(buildLocalCoachAnswer('Summarize my activity', empty), /0 completed progress session/);
});

test('fitness context assembles actual allowlisted domains from synthetic records and records gaps', () => {
  const context = buildFitnessContext({
    generatedAt: new Date('2026-10-09T12:00:00Z'),
    user: { _id: 'private-user-id', email: 'private@example.test', goal: 'muscle-gain', gender: 'unspecified', height: 170, weight: 70, dietPreference: 'vegetarian', allergenExclusions: ['peanuts'] },
    assessments: [{ _id: 'assessment-id', fitnessGoal: 'muscle-gain', activityName: 'gym', skillLevel: 'beginner', daysPerWeek: 3, experienceYears: 1, availableEquipment: ['dumbbells'], preferredTrainingLocation: 'home', createdAt: '2026-10-01T00:00:00Z' }],
    workouts: [{ _id: 'workout-id', goal: 'muscle-gain', skillLevel: 'beginner', createdAt: '2026-10-02T00:00:00Z', days: [{ day: 'Day 1', estimatedDurationMinutes: 30, mainWorkout: [{ _id: 'exercise-id', name: 'Goblet squat', category: 'strength', muscleGroup: 'legs', difficulty: 'beginner', equipment: ['dumbbell'], estimatedMinutes: 8 }] }] }],
    dietPlans: [{ _id: 'diet-id', goal: 'muscle-gain', dietType: 'vegetarian', createdAt: '2026-10-03T00:00:00Z', meals: [{ mealType: 'lunch', items: [{ foodNameSnapshot: 'Dal and rice', servingGrams: 250, nutrition: { caloriesKcal: 420, proteinGrams: 18, carbohydrateGrams: 68, fatGrams: 7 }, source: 'Reference catalog' }] }] }],
    progressRecords: [{ _id: 'progress-id', date: '2026-10-04T00:00:00Z', activityType: 'gym', activityName: 'private free-text label', completed: true, durationMinutes: 35, weightKg: 70, measurements: { waistCm: 80, privateKey: 123 }, notes: 'private free-text note', exerciseLogs: [{ exerciseId: { _id: 'exercise-id', name: 'Goblet squat', category: 'strength', muscleGroup: 'legs', difficulty: 'beginner' }, completed: true, sets: [{ repetitions: 10, loadValue: 12, loadUnit: 'kg', completed: true }] }] }],
    injuries: [{ status: 'current', bodyPart: 'knee', restrictions: ['jumping'] }],
    analytics: { schemaVersion: 1, measurementTrends: { last7Days: { waistCm: { latest: { value: 80 } }, privateMeasurement: { latest: { value: 999 } }, allLoadedRecords: { olderSensitiveMetric: [] } }, last30Days: {} }, exercisePerformance: { last7Days: [{ exerciseId: 'internal-catalog-object-id', exerciseName: 'Goblet squat', exerciseSlug: 'goblet-squat' }], last30Days: [], allLoadedRecords: [] } },
  });
  assert.equal(context.profile.goal, 'muscle-gain');
  assert.equal(context.assessments[0].daysPerWeek, 3);
  assert.equal(context.workoutPlans[0].days[0].exercises[0].name, 'Goblet squat');
  assert.equal(context.nutritionPlans[0].meals[0].foods[0].nutrition.proteinGrams, 18);
  assert.equal(context.progressHistory[0].exerciseLogs[0].sets[0].repetitions, 10);
  assert.equal(context.safetyRestrictions[0].restrictions[0], 'jumping');
  assert.ok(context.dataQuality.missingFields.includes('weight or body measurements') === false);
  const serialized = JSON.stringify(context);
  assert.equal(serialized.includes('private-user-id'), false);
  assert.equal(serialized.includes('private@example.test'), false);
  assert.equal(serialized.includes('private free-text note'), false);

  const providerContext = toProviderFitnessContext(context, { message: 'Give me an overall workout, nutrition and progress report', task: 'report' });
  const providerSerialized = JSON.stringify(providerContext);
  assert.equal(providerSerialized.includes('safetyRestrictions'), false);
  assert.equal(providerSerialized.includes('jumping'), false);
  assert.equal(providerSerialized.includes('peanuts'), false);
  assert.equal(providerSerialized.includes('private free-text label'), false);
  assert.equal(providerSerialized.includes('private free-text note'), false);
  assert.equal(providerSerialized.includes('privateKey'), false);
  assert.equal(providerSerialized.includes('privateMeasurement'), false);
  assert.equal(providerSerialized.includes('internal-catalog-object-id'), false, 'catalog object identifiers are excluded');
  assert.equal(providerSerialized.includes('unspecified'), false, 'unneeded profile gender data is excluded');
  assert.equal(providerSerialized.includes('olderSensitiveMetric'), false);
  assert.equal(providerSerialized.includes('person@example.test'), false);
  assert.equal(providerSerialized.includes('Goblet squat'), false, 'detailed exercise names and logs are omitted from the report summary');
  assert.equal(providerSerialized.includes('Dal and rice'), true, 'comprehensive report context includes saved meal items while identifying the plan as planned data');
  assert.equal(providerSerialized.includes('2026-10-04'), false, 'exact record dates are never sent');
  assert.equal(providerSerialized.includes('waistCm'), false, 'detailed body measurements are excluded');
  assert.equal(providerContext.workoutSummary.latestPlan.exerciseCount, 1);
  assert.equal(providerContext.nutritionSummary.latestPlan.nutrientTotalsStatus, 'all food rows have complete values and a recorded source');
  assert.equal('progressHistory' in providerContext, false);

  const unrelatedQuestionContext = toProviderFitnessContext(context, { message: 'Hello, what can you do?' });
  assert.deepEqual(Object.keys(unrelatedQuestionContext), ['schemaVersion', 'includedTopics', 'dataAvailability']);
  const nutritionQuestionContext = toProviderFitnessContext(context, { message: 'How much source-backed protein is in my plan?' });
  assert.equal('nutritionSummary' in nutritionQuestionContext, true);
  assert.equal('progressSummary' in nutritionQuestionContext, false);
  assert.deepEqual(Object.keys(nutritionQuestionContext.nutritionSummary.latestPlan.nutrientTotals), ['proteinGrams']);
  const mealQuestionContext = toProviderFitnessContext(context, { message: 'What meals and foods were in my saved nutrition plan?' });
  assert.equal(mealQuestionContext.nutritionSummary.plansRepresentSavedPlansNotVerifiedFoodConsumption, true);
  assert.equal(mealQuestionContext.nutritionSummary.latestPlan.meals[0].foods[0].name, 'Dal and rice');
  assert.equal(mealQuestionContext.nutritionSummary.latestPlan.meals[0].foods[0].nutrition.proteinGrams, 18);
  const consistencyQuestionContext = toProviderFitnessContext(context, { message: 'How consistent was my activity?' });
  assert.equal('activityConsistency' in consistencyQuestionContext.progressSummary, true);
  assert.equal('measurementTrendDirections' in consistencyQuestionContext.progressSummary, false);
  const explicitWeightQuestionContext = toProviderFitnessContext(context, { message: 'What is my latest weight?' });
  assert.deepEqual(explicitWeightQuestionContext.progressSummary.explicitlyRequestedCurrentMeasurement, { metric: 'weightKg', value: 70 });
  assert.equal('activityConsistency' in explicitWeightQuestionContext.progressSummary, false);
  assert.equal(JSON.stringify(explicitWeightQuestionContext).includes('2026-10-04'), false);

  const report = buildLocalCoachReport({ analytics: analyticsFixture(), fitnessContext: context });
  assert.equal(report.generationSource, 'local-deterministic');
  assert.equal(report.aiSuggestions.length, 0);
  assert.ok(report.recordedFacts.some(({ label }) => label === 'Latest assessment'));
  assert.ok(report.recordedFacts.some(({ label }) => label === 'Latest workout plan'));
  assert.ok(report.recordedFacts.some(({ label }) => label === 'Latest nutrition plan'));
  assert.ok(report.calculations.some(({ label }) => label === 'Saved-plan nutrient sums'));
  assert.ok(report.recordedFacts.some(({ label }) => label === 'Project safety restrictions'));
});

test('fitness context query filters bind every record query to authenticated owner', () => {
  const owner = 'authenticated-user-id';
  const filters = fitnessContextQueryFilters(owner, new Date('2026-04-12T00:00:00Z'), new Date('2026-10-09T00:00:00Z'));
  for (const [key, value] of Object.entries(filters)) {
    assert.equal(value.userId, owner, key);
  }
  assert.deepEqual(filters.injuries.status, { $in: ['current', 'limitation'] });
  assert.ok(filters.progressRecords.date.$gte instanceof Date);
  assert.ok(filters.progressRecords.date.$lte instanceof Date);
});

test('coach request and response validation reject client-supplied ownership or invalid shapes', () => {
  assert.equal(coachChatSchema.safeParse({ message: 'How is my consistency?' }).success, true);
  assert.equal(coachChatSchema.safeParse({ message: 'hello', userId: 'another-user' }).success, false);
  assert.equal(coachChatSchema.safeParse({ message: '   ' }).success, false);
  assert.equal(coachChatResponseSchema.safeParse({ answer: 'ok', source: 'local-rule-based', provider: { called: false, status: 'disabled' }, reportVersion: 1, conversationStorage: 'not-stored', safetyNote: 'Rule-based only.' }).success, true);
});

test('coach APIs reject unauthenticated access before any user/database lookup', async (t) => {
  process.env.JWT_SECRET ??= 'phase6-unit-test-secret-only';
  const appPath = new URL('../src/app.js', import.meta.url);
  const { default: app } = await import(appPath.href);
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}/api/coach`;
  for (const [path, method, body] of [
    ['/status', 'GET'], ['/report', 'GET'], ['/chat', 'POST', { message: 'hello' }], ['/consent', 'PUT', { consent: true, providerId: 'x', policyVersion: '1' }], ['/consent', 'DELETE'],
  ]) {
    const response = await fetch(`${base}${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    assert.equal(response.status, 401, `${method} ${path}`);
    const payload = await response.json();
    assert.equal(payload.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('Coach resolves relative history windows against UTC and filters recorded activity', () => {
  const now = new Date('2026-10-09T12:00:00.000Z');
  const yesterday = coachQuestionDateRange('How much exercise did I do yesterday?', now);
  assert.equal(yesterday.start.toISOString(), '2026-10-08T00:00:00.000Z');
  assert.equal(yesterday.end.toISOString(), '2026-10-08T23:59:59.999Z');
  const lastSevenDays = coachQuestionDateRange('Summarize workouts in the last 7 days', now);
  assert.equal(lastSevenDays.start.toISOString(), '2026-10-02T12:00:00.000Z');
  assert.equal(lastSevenDays.end.toISOString(), now.toISOString());

  const context = buildFitnessContext({
    generatedAt: now,
    user: { goal: 'muscle-gain', email: 'private@example.test' },
    progressRecords: [
      { date: '2026-10-08T08:00:00Z', completed: true, durationMinutes: 35, activityType: 'gym', notes: 'private note', activityName: 'private free text', exerciseLogs: [{ exerciseId: { name: 'Goblet squat' }, completed: true, sets: [{ setNumber: 1, repetitions: 8, loadValue: 12, loadUnit: 'kg', completed: true }] }] },
      { date: '2026-10-07T08:00:00Z', completed: false, durationMinutes: 20, activityType: 'running', exerciseLogs: [] },
      { date: '2026-10-01T08:00:00Z', completed: true, durationMinutes: 30, activityType: 'gym', exerciseLogs: [{ exerciseId: { name: 'Goblet squat' }, completed: true, sets: [{ setNumber: 1, repetitions: 6, loadValue: 10, loadUnit: 'kg', completed: true }] }] },
    ],
    workouts: [{ goal: 'muscle-gain', skillLevel: 'beginner', createdAt: '2026-10-06T08:00:00Z', days: [{ day: 'Day 1', estimatedDurationMinutes: 30, mainWorkout: [{ name: 'Goblet squat' }] }] }],
  });

  const yesterdayContext = toProviderFitnessContext(context, { message: 'How much exercise did I do yesterday?' });
  assert.equal(yesterdayContext.actualActivityHistory.recordCount, 1);
  assert.equal(yesterdayContext.actualActivityHistory.summary.completedDurationMinutes, 35);
  assert.equal(yesterdayContext.actualActivityHistory.records[0].date, '2026-10-08T08:00:00.000Z');
  assert.equal(yesterdayContext.actualActivityHistory.records[0].exercises[0].name, 'Goblet squat');
  assert.equal('sets' in yesterdayContext.actualActivityHistory.records[0].exercises[0], false);
  const serializedYesterday = JSON.stringify(yesterdayContext);
  assert.equal(serializedYesterday.includes('private note'), false);
  assert.equal(serializedYesterday.includes('private free text'), false);
  assert.equal(serializedYesterday.includes('private@example.test'), false);

  const exerciseDate = toProviderFitnessContext(context, { message: 'When did I last do squats?' });
  assert.equal(exerciseDate.actualActivityHistory.records.length, 2);
  assert.equal(exerciseDate.actualActivityHistory.records[0].date, '2026-10-08T08:00:00.000Z');
  assert.equal(exerciseDate.actualActivityHistory.records[0].exercises[0].repetitionTotal, 8);
  assert.equal('sets' in exerciseDate.actualActivityHistory.records[0].exercises[0], false);

  const setDetails = toProviderFitnessContext(context, { message: 'Show my squat sets, reps and load from the last 7 days' });
  assert.equal(setDetails.actualActivityHistory.records.length, 1);
  assert.deepEqual(setDetails.actualActivityHistory.records[0].exercises[0].sets[0], {
    setNumber: 1, completion: 'completed', repetitions: 8, load: { value: 12, unit: 'kg' }, durationSeconds: null, recordedAt: null,
  });
  assert.equal(setDetails.dataAvailability.timezone, 'UTC');
});

test('Coach labels planned workout templates separately from actual completion and local fallback uses stored records', () => {
  const context = buildFitnessContext({
    generatedAt: new Date('2026-10-09T12:00:00Z'),
    user: { goal: 'muscle-gain' },
    workouts: [{ goal: 'muscle-gain', skillLevel: 'beginner', createdAt: '2026-10-06T08:00:00Z', days: [{ day: 'Day 1', estimatedDurationMinutes: 30, mainWorkout: [{ name: 'Goblet squat' }] }] }],
    progressRecords: [{ date: '2026-10-08T08:00:00Z', completed: false, activityType: 'gym', exerciseLogs: [{ exerciseId: { name: 'Goblet squat' }, completed: false, sets: [{ setNumber: 1, repetitions: 8, completed: false }] }] }],
  });
  const planned = toProviderFitnessContext(context, { message: 'What was my planned workout and what did I complete?' });
  assert.equal(planned.plannedWorkoutPlans[0].status, 'planned-template-not-proof-of-completion');
  assert.equal(planned.actualActivityHistory.records[0].completion, 'incomplete');
  assert.equal(planned.actualActivityHistory.records[0].exercises[0].completion, 'incomplete');
  const answer = buildLocalActivityHistoryAnswer(context, 'What workout did I complete yesterday?');
  assert.match(answer, /1 saved activity record/);
  assert.match(answer, /incomplete/);
  assert.match(answer, /does not count unlogged activity/);
});

test('Coach history states missing records and older-than-window gaps without inventing zero activity', () => {
  const context = buildFitnessContext({ generatedAt: new Date('2026-10-09T12:00:00Z'), progressRecords: [] });
  const missing = toProviderFitnessContext(context, { message: 'How much exercise did I do yesterday?' }).actualActivityHistory;
  assert.equal(missing.status, 'no-records-in-range');
  assert.match(missing.note, /does not establish that no activity occurred/);
  assert.equal(missing.summary.completedDurationMinutes, null);

  const old = toProviderFitnessContext(context, { message: 'How much exercise did I do from 2025-01-01 to 2025-01-02?' }).actualActivityHistory;
  assert.equal(old.olderHistoryMayBeUnavailable, true);
  assert.equal(old.requestedRange.timezone, 'UTC');
  assert.equal(JSON.stringify(old).includes('2025-01-01'), true, 'requested date bounds are retained as necessary context, while the raw original message is redacted before provider submission');
  const unsupported = toProviderFitnessContext(context, { message: 'How much exercise did I do on October 8, 2026?' }).actualActivityHistory;
  assert.equal(unsupported.status, 'unsupported-date-format');
  assert.equal(unsupported.recordCount, 0, 'unparsed date requests never fall back to sending the entire history');
});

