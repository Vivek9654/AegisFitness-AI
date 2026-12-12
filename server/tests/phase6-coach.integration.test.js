import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { connectPhase6TestDatabase, disconnectPhase6TestDatabase } from './helpers/phase6TestDatabase.js';
import { AI_COACH_CONSENT_PURPOSE, evaluateProviderEligibility } from '../src/services/aiProviderPolicy.js';
import { getFitnessContext } from '../src/services/fitnessContextService.js';

const enabled = process.env.RUN_PHASE6_DB_INTEGRATION === '1';
const testConsent = (overrides = {}) => ({
  purpose: AI_COACH_CONSENT_PURPOSE,
  providerId: 'synthetic-test',
  policyVersion: 'policy-1',
  grantedAt: new Date(),
  ...overrides,
});

function request(port, path, { method = 'GET', token, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port, path, method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
        catch { reject(new Error('Coach test API returned invalid JSON.')); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Coach consent persistence, revocation, ownership, and provider isolation use the guarded test database', { skip: !enabled && 'Run with pnpm test:phase6:integration after configuring MONGODB_TEST_URI.' }, async (t) => {
  await connectPhase6TestDatabase();

  // Make the provider boundary observably non-networking in this process. The app uses
  // node:http in this suite, so every fetch invocation would be a provider attempt.
  const originalFetch = globalThis.fetch;
  let providerTransportCalls = 0;
  globalThis.fetch = async () => {
    providerTransportCalls += 1;
    return { ok: true, status: 200, json: async () => ({ candidates: [] }) };
  };

  process.env.JWT_SECRET = 'aegisfit-phase6-test-secret-long-enough';
  process.env.AI_PROVIDER_ENABLED = 'false';
  const [{ default: app }, User, Activity, Workout, DietPlan, Progress] = await Promise.all([
    import('../src/app.js'),
    import('../src/models/User.js'), import('../src/models/Activity.js'),
    import('../src/models/Workout.js'), import('../src/models/DietPlan.js'), import('../src/models/Progress.js'),
  ]).then(([appModule, ...models]) => [appModule, ...models.map((module) => module.default)]);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  const createdUserIds = [];
  const syntheticEmails = [];
  const closeServer = () => new Promise((resolve) => server.close(resolve));

  t.after(async () => {
    try {
      await closeServer();
      const usersBySyntheticEmail = syntheticEmails.length
        ? await User.find({ email: { $in: syntheticEmails } }).select('_id').lean()
        : [];
      for (const user of usersBySyntheticEmail) createdUserIds.push(user._id);
      const uniqueCreatedUserIds = [...new Map(createdUserIds.map((id) => [String(id), id])).values()];
      if (uniqueCreatedUserIds.length) {
        const filter = { userId: { $in: uniqueCreatedUserIds } };
        await Promise.all([
          Activity.deleteMany(filter), Workout.deleteMany(filter), DietPlan.deleteMany(filter),
          Progress.deleteMany(filter), User.deleteMany({ _id: { $in: uniqueCreatedUserIds } }),
        ]);
      }
    } finally {
      globalThis.fetch = originalFetch;
      await disconnectPhase6TestDatabase();
    }
  });

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (suffix) => {
    const email = `phase6-${suffix}-${stamp}@example.test`;
    syntheticEmails.push(email);
    const result = await request(port, '/api/auth/register', {
      method: 'POST',
      body: { name: `Synthetic ${suffix}`, email, password: 'synthetic-phase6-integration-password', isAdult: true },
    });
    assert.equal(result.status, 201);
    createdUserIds.push(new mongoose.Types.ObjectId(result.body.data.user.id));
    return result.body.data;
  };
  const userA = await register('owner-a');
  const userB = await register('owner-b');
  const idA = new mongoose.Types.ObjectId(userA.user.id);
  const idB = new mongoose.Types.ObjectId(userB.user.id);
  const valid = testConsent();
  const policy = { id: 'synthetic-test', policyVersion: 'policy-1', registered: true, privacyReviewed: true, termsReviewed: true, retentionReviewed: true, trainingUseReviewed: true, supportsUnder18Users: true, permitsPersonalDataOnPaid: true, enabledForThisApplication: true };
  const eligibility = (consent) => evaluateProviderEligibility({
    dataClass: 'personalized', age: 30, isAdult: true, provider: policy, consent, apiKeyPresent: true,
    featureEnabled: true, billingMode: 'paid', appAudienceIncludesUnder18: true, approved: true,
  }).allowed;

  // Save and reload a synthetic purpose-bound consent record to verify the persisted
  // schema contract. Live grant stays blocked because no external provider is approved.
  await User.updateOne({ _id: idB }, { $set: { aiCoachConsent: testConsent() } });
  const consentReload = await User.findById(idB).select('+aiCoachConsent').lean();
  assert.equal(consentReload.aiCoachConsent.purpose, AI_COACH_CONSENT_PURPOSE);
  assert.equal(consentReload.aiCoachConsent.providerId, 'synthetic-test');
  assert.ok(consentReload.aiCoachConsent.grantedAt instanceof Date);
  assert.equal(eligibility(consentReload.aiCoachConsent), true, 'reloaded persisted consent matches the synthetic test policy');

  await User.updateOne({ _id: idB }, { $unset: { aiCoachConsent: 1 } });
  assert.equal(eligibility((await User.findById(idB).select('+aiCoachConsent').lean()).aiCoachConsent), false, 'database-reloaded missing/revoked consent is ineligible');
  await User.updateOne({ _id: idB }, { $set: { aiCoachConsent: testConsent({ policyVersion: 'stale-policy' }) } });
  assert.equal(eligibility((await User.findById(idB).select('+aiCoachConsent').lean()).aiCoachConsent), false, 'database-reloaded stale consent is ineligible');
  await User.updateOne({ _id: idB }, { $set: { aiCoachConsent: testConsent({ purpose: 'different-purpose' }) } });
  assert.equal(eligibility((await User.findById(idB).select('+aiCoachConsent').lean()).aiCoachConsent), false, 'database-reloaded wrong-purpose consent is ineligible');
  await User.updateOne({ _id: idB }, { $set: { aiCoachConsent: testConsent({ grantedAt: undefined }) } });
  assert.equal(eligibility((await User.findById(idB).select('+aiCoachConsent').lean()).aiCoachConsent), false, 'database-reloaded consent without a grant date is ineligible');
  await User.updateOne({ _id: idB }, { $set: { aiCoachConsent: testConsent() } });

  const grantResponse = await request(port, '/api/coach/consent', {
    method: 'PUT', token: userA.token,
    body: { consent: true, providerId: 'groq', policyVersion: 'groq-free-api-zdr-adult-only-2026-10-v1' },
  });
  assert.equal(grantResponse.status, 409, 'provider-specific consent must remain unavailable while external processing is disabled');
  assert.equal((await User.findById(idA).select('+aiCoachConsent').lean()).aiCoachConsent, undefined);

  assert.equal(eligibility(valid), true);
  assert.equal(eligibility(null), false, 'missing or revoked consent is ineligible');

  // Give both users deliberately distinct saved records. Every model row is synthetic
  // and explicitly user-scoped; no request-supplied identity is used for creation.
  const insertOwnerRecords = async (ownerId, activityName, workoutGoal, dietGoal) => {
    const assessment = await Activity.create({
      userId: ownerId, activityName, activityCategory: activityName === 'swimming' ? 'aquatic' : 'team-sport',
      fitnessGoal: 'general-fitness', classificationExplanation: 'Synthetic integration fixture.',
      daysPerWeek: 3, hoursPerSession: 1, experienceYears: 1, previousInjury: false,
      skillLevel: 'beginner', availableEquipment: [], preferredTrainingLocation: 'home',
    });
    await Workout.create({
      userId: ownerId, activityId: assessment._id, skillLevel: 'beginner', goal: workoutGoal,
      days: [{ day: 'Synthetic day', warmUp: 'Synthetic warm-up.', mainWorkout: [], selectionReasons: [], coolDown: 'Synthetic cool-down.', estimatedDurationMinutes: 20 }],
      safetyNotes: [], recommendationSnapshot: { source: 'synthetic-test-fixture' },
    });
    await DietPlan.create({
      userId: ownerId, goal: dietGoal, dietType: 'vegetarian', allergenExclusions: [],
      meals: [{ mealType: 'lunch', foods: [], items: [] }], inputSnapshot: { source: 'synthetic-test-fixture' },
    });
    await Progress.create({ userId: ownerId, activityType: 'other', activityName: `${activityName}-private-fixture`, completed: true, date: new Date() });
  };
  await insertOwnerRecords(idA, 'cricket', 'owner-a-workout-marker', 'owner-a-diet-marker');
  await insertOwnerRecords(idB, 'swimming', 'owner-b-workout-marker', 'owner-b-diet-marker');

  const reportA = await request(port, `/api/coach/report?userId=${idB}`, { token: userA.token });
  assert.equal(reportA.status, 200);
  const reportTextA = JSON.stringify(reportA.body);
  assert.match(reportTextA, /owner-a-workout-marker/);
  assert.doesNotMatch(reportTextA, /owner-b-workout-marker|owner-b-diet-marker|swimming-private-fixture/);
  const reportB = await request(port, '/api/coach/report', { token: userB.token });
  assert.equal(reportB.status, 200);
  assert.match(JSON.stringify(reportB.body), /owner-b-workout-marker/);
  const contextA = await getFitnessContext(idA);
  assert.equal(contextA.assessments[0].activity, 'cricket');
  assert.equal(contextA.workoutPlans[0].goal, 'owner-a-workout-marker');
  assert.equal(contextA.nutritionPlans[0].goal, 'owner-a-diet-marker');
  assert.equal(contextA.progressHistory.some(({ activityName }) => activityName === 'swimming-private-fixture'), false);

  const bodyIdOverride = await request(port, '/api/coach/chat', {
    method: 'POST', token: userA.token, body: { message: 'Summarize my activity', userId: String(idB) },
  });
  assert.equal(bodyIdOverride.status, 400, 'strict validation rejects client-supplied ownership');
  const chatA = await request(port, '/api/coach/chat', { method: 'POST', token: userA.token, body: { message: 'Summarize my activity' } });
  assert.equal(chatA.status, 200);
  assert.equal(chatA.body.data.provider.called, false);
  assert.equal(chatA.body.data.source, 'local-rule-based');
  assert.doesNotMatch(JSON.stringify(chatA.body), /owner-b-workout-marker|owner-b-diet-marker/);

  const revokeOverride = await request(port, '/api/coach/consent?userId=' + idB, { method: 'DELETE', token: userA.token });
  assert.equal(revokeOverride.status, 200);
  assert.equal((await User.findById(idB).select('+aiCoachConsent').lean()).aiCoachConsent.purpose, AI_COACH_CONSENT_PURPOSE,
    'A cannot revoke B consent by supplying B ID');
  const chatWithStoredConsent = await request(port, '/api/coach/chat', { method: 'POST', token: userB.token, body: { message: 'Summarize my activity' } });
  assert.equal(chatWithStoredConsent.status, 200);
  assert.equal(chatWithStoredConsent.body.data.provider.called, false, 'valid-looking consent cannot bypass disabled provider policy');
  assert.equal(chatWithStoredConsent.body.data.source, 'local-rule-based');
  assert.equal(providerTransportCalls, 0);

  const revokeResponse = await request(port, '/api/coach/consent', { method: 'DELETE', token: userB.token });
  assert.equal(revokeResponse.status, 200);
  const revokedReload = await User.findById(idB).select('+aiCoachConsent').lean();
  assert.equal(revokedReload.aiCoachConsent, undefined);
  assert.equal(eligibility(revokedReload.aiCoachConsent), false);
  assert.equal((await User.findById(idA).select('+aiCoachConsent').lean()).aiCoachConsent, undefined);

  const status = await request(port, '/api/coach/status', { token: userA.token });
  assert.equal(status.status, 200);
  assert.equal(status.body.data.provider.enabled, false);
  assert.equal(providerTransportCalls, 0, 'fake provider transport must not be invoked when the policy denies access');
});

