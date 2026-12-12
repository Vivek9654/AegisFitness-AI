import User from '../models/User.js';
import { AI_PROVIDER_CONFIG, APPROVED_AI_PROVIDERS, PROVIDER_POLICIES, getProviderAdapter, providerPublicStatus } from '../config/aiProvider.js';
import { AppError } from '../middleware/errorHandler.js';
import { AI_COACH_CONSENT_PURPOSE, evaluateProviderEligibility, isAiProviderEligible } from './aiProviderPolicy.js';
import { requestProvider } from './providerAdapter.js';
import { buildLocalActivityHistoryAnswer, getFitnessContext, toProviderFitnessContext } from './fitnessContextService.js';
import { groqAdapter } from './groqAdapter.js';
import { coachChatResponseSchema, coachReportSchema } from '../validators/coachSchemas.js';

const textList = (items) => items.filter(Boolean);
const RESTRICTED_COACH_MESSAGE = /\b(?:injur\w*|pain|ache|headache|migraine\w*|hurt\w*|sore|swell\w*|dizz\w*|nausea|diagnos\w*|treat\w*|medical|medication|prescrib\w*|symptom\w*|disease|condition|rehab|surgery|doctor|therapy|allerg\w*|asthma|diabet\w*|cancer|epilepsy|pregnan\w*|disorder|anorexia|bulimia|arthritis|hypertension|blood pressure|heart condition|mental health|depression|anxiety|prescription|dosage)\b/i;
const MINOR_OR_AGE_MESSAGE = /\b(?:minor|child(?:ren)?|teen(?:ager)?|under[- ]?18)\b|\b(?:i am|i'm|my (?:child|son|daughter) is)\s+(?:[0-9]|1[0-7])\b|\b(?:[0-9]|1[0-7])\s*(?:year|yr)[ -]?old\b/i;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi;
const MONGO_ID = /\b[0-9a-f]{24}\b/gi;
const NUMERIC_DATE = /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/g;
const NAMED_DATE = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi;
const ACCOUNT_ID = /\b(?:account|user|member|customer|profile|record)\s*(?:id|number|#)\s*(?:(?:is)\s+|[:=#-]\s*)[a-z0-9_-]{3,}\b/gi;
const DATE_OF_BIRTH = /\b(?:date of birth|birth date|dob)\s*(?:(?:is)\s+|[:=#-]\s*)?\d{1,4}[-/. ](?:\d{1,2}|[a-z]{3,9})[-/. ,]+\d{2,4}\b/gi;
const SECRET_ASSIGNMENT = /\b(?:api[ _-]?key|access[ _-]?token|refresh[ _-]?token|token|password|secret|authorization)\s*(?:is\s+|[:=]\s*)[^\s,;]+/gi;
const BARE_API_CREDENTIAL = /\b(?:gsk_[a-z0-9_-]{16,}|sk-[a-z0-9_-]{16,})\b/gi;
const BEARER_CREDENTIAL = /\bbearer\s+[a-z0-9._~+/-]{16,}/gi;
const PHONE = /(?:\+?\d[\d(). -]{7,}\d)/g;
const AGE_STATEMENT = /\b(?:i am|i'm|age is)\s+\d{1,3}(?:\s+years?\s+old)?\b/gi;

/** Redact obvious direct identifiers before any otherwise eligible provider request. */
export function sanitizeCoachMessage(message) {
  const original = String(message ?? '');
  const staysLocal = RESTRICTED_COACH_MESSAGE.test(original) || MINOR_OR_AGE_MESSAGE.test(original);
  let redactionCount = 0;
  let sanitizedMessage = original
    .replace(EMAIL, () => { redactionCount += 1; return '[REDACTED EMAIL]'; })
    .replace(UUID, () => { redactionCount += 1; return '[REDACTED IDENTIFIER]'; })
    .replace(MONGO_ID, () => { redactionCount += 1; return '[REDACTED IDENTIFIER]'; })
    .replace(DATE_OF_BIRTH, () => { redactionCount += 1; return '[REDACTED DATE]'; })
    .replace(NUMERIC_DATE, () => { redactionCount += 1; return '[REDACTED DATE]'; })
    .replace(NAMED_DATE, () => { redactionCount += 1; return '[REDACTED DATE]'; })
    .replace(ACCOUNT_ID, () => { redactionCount += 1; return '[REDACTED ACCOUNT IDENTIFIER]'; })
    .replace(SECRET_ASSIGNMENT, () => { redactionCount += 1; return '[REDACTED SECRET]'; })
    .replace(BARE_API_CREDENTIAL, () => { redactionCount += 1; return '[REDACTED CREDENTIAL]'; })
    .replace(BEARER_CREDENTIAL, () => { redactionCount += 1; return '[REDACTED CREDENTIAL]'; });
  sanitizedMessage = sanitizedMessage.replace(PHONE, (match) => {
    if ((match.match(/\d/g) ?? []).length < 10) return match;
    redactionCount += 1;
    return '[REDACTED PHONE]';
  });
  sanitizedMessage = sanitizedMessage.replace(AGE_STATEMENT, () => { redactionCount += 1; return '[REDACTED AGE]'; });
  return { message: sanitizedMessage, staysLocal, redactionCount };
}

export function coachMessageMustStayLocal(message) {
  return sanitizeCoachMessage(message).staysLocal;
}

/** Pure request preparation keeps personal context scoped to the user's question. */
export function prepareCoachProviderRequest(message, fitnessContext, task = 'chat') {
  const sanitized = sanitizeCoachMessage(message);
  if (sanitized.staysLocal) return null;
  return {
    message: sanitized.message,
    context: toProviderFitnessContext(fitnessContext, { message: sanitized.message, originalMessage: message, task }),
    redactionCount: sanitized.redactionCount,
  };
}

export function buildLocalCoachReport({ analytics, dailyBriefing = null, fitnessContext = null } = {}) {
  if (!analytics || analytics.schemaVersion !== 1) throw new AppError('Structured progress analytics are unavailable.', 503, 'COACH_ANALYTICS_UNAVAILABLE');
  const period = analytics.periods?.last30Days;
  const weekly = analytics.periods?.last7Days;
  const facts = [];
  const calculations = [];
  const suggestions = [];
  const dataGaps = [];
  const assessments = fitnessContext?.assessments?.length ?? 0;
  const workoutPlans = fitnessContext?.workoutPlans?.length ?? 0;
  const nutritionPlans = fitnessContext?.nutritionPlans?.length ?? 0;
  const progressRecords = fitnessContext?.progressHistory?.length ?? 0;
  const activeRestrictions = fitnessContext?.safetyRestrictions?.length ?? 0;
  if (period) {
    facts.push({ label: 'Last 30 days', text: `${period.completedSessionCount} completed progress session(s) and ${period.completedActivityDays} completed activity day(s) recorded.`, source: 'stored progress records' });
    if (period.durationRecordCount) calculations.push({ label: 'Recorded session duration', value: `${period.durationMinutes} minutes`, method: 'Sum of saved session duration, using exercise-set duration only when session duration is absent.' });
    else dataGaps.push('No duration values were recorded in the last 30 days.');
    calculations.push({ label: 'Workout-linked record completion', value: period.workoutLinkedCompletionRatePercent == null ? 'Unavailable' : `${period.workoutLinkedCompletionRatePercent}%`, method: 'Completed progress records linked to a saved workout divided by workout-linked completed or incomplete records.' });
  }
  if (weekly) facts.push({ label: 'Last 7 days', text: `${weekly.completedSessionCount} completed progress session(s) across ${weekly.completedActivityDays} activity day(s).`, source: 'stored progress records' });
  if (analytics.goalProgress?.available) {
    calculations.push({ label: 'Weekly planned frequency', value: `${analytics.goalProgress.completedActivityDays}/${analytics.goalProgress.assessedTrainingDays} activity days`, method: analytics.goalProgress.explanation });
    if (analytics.goalProgress.percentOfWeeklyFrequency < 100) suggestions.push({ label: 'Suggestion', text: 'Keep recording completed sessions so the weekly frequency comparison reflects your logged activity.' });
  } else dataGaps.push(analytics.goalProgress?.reason ?? 'Assessment frequency is unavailable.');
  const measurements = analytics.measurementTrends?.last30Days ?? {};
  for (const [metric, trend] of Object.entries(measurements)) {
    if (trend.sufficientForChange) calculations.push({ label: `${metric} recorded change`, value: `${trend.change > 0 ? '+' : ''}${trend.change}`, method: `Latest saved value ${trend.latest.value} compared with previous saved value ${trend.previous.value}.` });
    else dataGaps.push(`${metric} has only one comparable value in the last 30 days.`);
  }
  if (!Object.keys(measurements).length) dataGaps.push('No weight or body measurement values are recorded in the last 30 days.');
  const exerciseTrends = analytics.exercisePerformance?.last30Days ?? [];
  if (!exerciseTrends.length) dataGaps.push('No completed exercise-level sets are available for comparison in the last 30 days.');
  for (const trend of exerciseTrends) {
    const name = trend.exerciseName ?? trend.exerciseSlug ?? 'Catalog exercise';
    if (trend.repetitionTrend?.sufficientForTrend) calculations.push({ label: `${name} repetitions`, value: `${trend.repetitionTrend.previous.value} → ${trend.repetitionTrend.latest.value}`, method: 'Sum of recorded repetitions from comparable completed exercise sessions.' });
    else dataGaps.push(`${name} needs another comparable completed repetition record before a trend can be calculated.`);
    if (trend.averageLoadTrend?.sufficientForTrend) calculations.push({ label: `${name} average load`, value: `${trend.averageLoadTrend.previous.value} → ${trend.averageLoadTrend.latest.value} ${trend.averageLoadTrend.unit}`, method: 'Average of recorded completed set loads within the same unit.' });
  }
  for (const item of dailyBriefing?.recommendations ?? []) suggestions.push({ label: 'Suggestion', text: item });
  if (!period?.progressRecordCount) dataGaps.push('No progress records fall within the report period.');
  for (const missing of fitnessContext?.dataQuality?.missingFields ?? []) dataGaps.push(`Missing ${missing} in available saved records.`);
  if (fitnessContext?.dataQuality?.progressHistoryTruncated) dataGaps.push('The detailed progress context reached its history limit; some older records are omitted.');
  if (fitnessContext?.profile?.goal) facts.push({ label: 'Saved fitness goal', text: fitnessContext.profile.goal, source: 'saved profile or latest assessment' });
  if (fitnessContext?.profile?.currentProfileWeightKg != null) facts.push({ label: 'Profile weight', text: `${fitnessContext.profile.currentProfileWeightKg} kg`, source: 'saved user profile' });
  const latestAssessment = fitnessContext?.assessments?.[0];
  if (latestAssessment) facts.push({ label: 'Latest assessment', text: `${latestAssessment.activity ?? 'activity not recorded'} · ${latestAssessment.skillLevel ?? 'skill level unavailable'} · ${latestAssessment.daysPerWeek ?? 'training frequency unavailable'} day(s)/week · equipment: ${latestAssessment.equipment.join(', ') || 'not recorded'}.`, source: 'saved assessment' });
  const latestWorkout = fitnessContext?.workoutPlans?.[0];
  if (latestWorkout) {
    const exerciseNames = latestWorkout.days.flatMap((day) => day.exercises.map(({ name }) => name).filter(Boolean));
    facts.push({ label: 'Latest workout plan', text: `${latestWorkout.goal ?? 'goal not recorded'} · ${latestWorkout.days.length} day(s) · ${exerciseNames.length} catalog exercise(s): ${exerciseNames.slice(0, 12).join(', ') || 'exercise names unavailable'}.`, source: 'saved workout plan and exercise catalog' });
  }
  const latestNutrition = fitnessContext?.nutritionPlans?.[0];
  if (latestNutrition) {
    const foods = latestNutrition.meals.flatMap((meal) => meal.foods);
    const namedFoods = foods.map(({ name }) => name).filter(Boolean);
    facts.push({ label: 'Latest nutrition plan', text: `${latestNutrition.goal ?? 'goal not recorded'} · ${latestNutrition.meals.length} meal(s) · ${namedFoods.length} saved food item(s): ${namedFoods.slice(0, 12).join(', ') || 'food names unavailable'}.`, source: 'saved nutrition plan' });
    const required = ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'];
    const sourcedFoods = foods.filter(({ dataStatus }) => dataStatus === 'complete-values-with-source');
    if (foods.length && sourcedFoods.length === foods.length) {
      const totals = Object.fromEntries(required.map((key) => [key, Number(foods.reduce((sum, food) => sum + food.nutrition[key], 0).toFixed(1))]));
      calculations.push({ label: 'Saved-plan nutrient sums', value: `${totals.caloriesKcal} kcal; protein ${totals.proteinGrams} g; carbohydrates ${totals.carbohydrateGrams} g; fat ${totals.fatGrams} g`, method: 'Sum of the latest saved plan item values. Every included food item has complete stored nutrient values and a recorded source; these are plan totals, not daily requirements.' });
    } else if (foods.length) dataGaps.push('The latest nutrition plan contains items without complete sourced nutrient values; no full-plan nutrient sum is reported.');
  }
  if (fitnessContext?.progressHistory?.length) {
    const latestProgress = fitnessContext.progressHistory[0];
    facts.push({ label: 'Detailed progress history', text: `${progressRecords} record(s) from ${fitnessContext.dateRange.start ?? 'undated'} through ${fitnessContext.dateRange.end ?? 'undated'}; latest entry ${latestProgress.date ?? 'has no valid date'}${latestProgress.completed === true ? ' marked complete' : latestProgress.completed === false ? ' marked incomplete' : ''}.`, source: 'saved progress and activity records' });
  }
  if (activeRestrictions) {
    const restrictionSummary = fitnessContext.safetyRestrictions.map(({ bodyPart, restrictions }) => `${bodyPart ?? 'unspecified area'}: ${(restrictions ?? []).join(', ') || 'no movement mapping recorded'}`).join('; ');
    facts.push({ label: 'Project safety restrictions', text: `${activeRestrictions} current project-defined restriction record(s): ${restrictionSummary}. These are user-selected software filters, not diagnoses or medical safety determinations.`, source: 'user-selected safety records' });
  }
  if (fitnessContext) facts.push({ label: 'Fitness context', text: `${assessments} assessment(s), ${workoutPlans} workout plan(s), ${nutritionPlans} nutrition plan(s), and ${progressRecords} progress record(s) included.`, source: 'authenticated saved records' });
  const report = {
    schemaVersion: 1,
    source: 'local-deterministic',
    generationSource: 'local-deterministic',
    generatedAt: analytics.generatedAt,
    fitnessGoal: analytics.fitnessGoal ?? null,
    dateRange: period ? { start: period.start, end: period.end, timezone: period.timezone } : null,
    recordedFacts: facts,
    calculations,
    suggestions: [...new Map(suggestions.map((item) => [item.text, item])).values()],
    aiAnalysis: null,
    aiSuggestions: [],
    fitnessContextSummary: {
      assessments, workoutPlans, nutritionPlans, progressRecords, activeRestrictions,
      dateRange: fitnessContext?.dateRange ? { start: fitnessContext.dateRange.start, end: fitnessContext.dateRange.end } : { start: null, end: null },
      missingFields: fitnessContext?.dataQuality?.missingFields ?? [],
    },
    dataGaps: [...new Set(dataGaps)],
    limitations: [
    'This report uses only allowlisted profile, assessment, workout, nutrition, progress, and Phase 5 analytics fields from this authenticated user’s saved records.',
      'A frequency comparison is not overall fitness-goal attainment. No personal outcome targets are stored.',
      'Trends show recorded changes only and do not prove causation, medical improvement, or future results.',
      ...(analytics.dataQuality?.historyTruncated ? [`This summary analyzed ${analytics.dataQuality.analyzedRecordCount} of ${analytics.dataQuality.totalStoredRecordCount} stored progress records.`] : []),
      ...(analytics.limitations ?? []),
    ],
  };
  return parseResponse(coachReportSchema, report, 'COACH_REPORT_INVALID');
}

export function buildLocalCoachAnswer(message, report, context = null) {
  const lower = message.toLowerCase();
  if (RESTRICTED_COACH_MESSAGE.test(message)) {
    return 'I can summarize records and project-defined safety rules, but I cannot diagnose or provide medical treatment. For a medical concern, consult a qualified health professional. No injury details were sent to an AI provider.';
  }
  const lowerContext = context;
  const nutritionPlan = lowerContext?.nutritionPlans?.[0];
  const workout = lowerContext?.workoutPlans?.[0];
  const logs = lowerContext?.progressHistory ?? [];
  const activityHistoryAnswer = lowerContext && buildLocalActivityHistoryAnswer(lowerContext, message);
  if (activityHistoryAnswer) return activityHistoryAnswer;
  if (/diet|food|nutrition|protein|calorie|meal/.test(lower)) {
    if (!nutritionPlan) return 'There is no saved nutrition plan in your current fitness context. Save a plan to make this summary useful.';
    const foods = nutritionPlan.meals.flatMap((meal) => meal.foods.map(({ name }) => name).filter(Boolean));
    return `Your latest saved nutrition plan is for ${nutritionPlan.goal ?? 'an unspecified goal'} and contains ${foods.length} food item(s): ${foods.slice(0, 6).join(', ') || 'no named foods'}. Nutrient data is included only where the saved plan provides values and a source. This is a local summary, not nutrition treatment.`;
  }
  if (/workout|exercise|training|strength|lift/.test(lower)) {
    if (!workout) return 'There is no saved workout plan in your current fitness context. Generate a plan to make this summary useful.';
    const exercises = workout.days.flatMap((day) => day.exercises.map(({ name }) => name).filter(Boolean));
    return `Your latest saved workout plan has ${workout.days.length} day(s) for ${workout.goal ?? 'an unspecified goal'} and includes ${exercises.slice(0, 8).join(', ') || 'no catalog exercise names'}. I found ${logs.length} recent progress record(s). This is a local summary of saved records, not medical advice.`;
  }
  if (/goal|assessment|preference|equipment/.test(lower)) {
    const assessment = lowerContext?.assessments?.[0];
    if (!assessment) return 'No assessment or training preferences are saved yet. Complete an assessment to personalize this summary.';
    return `Your latest assessment records the ${assessment.goal ?? 'unspecified'} goal, ${assessment.skillLevel ?? 'unknown'} skill level, ${assessment.daysPerWeek ?? 'unknown'} planned days each week, and ${assessment.equipment.join(', ') || 'no available equipment'}.`;
  }
  const factual = report.recordedFacts.map(({ text }) => text);
  const calculations = report.calculations.slice(0, 2).map(({ label, value }) => `${label}: ${value}.`);
  const gaps = report.dataGaps.slice(0, 2);
  const answers = textList([...factual.slice(0, 2), ...calculations]);
  if (!answers.length) answers.push('There is not enough recorded progress data for a summary yet.');
  if (gaps.length) answers.push(`Data gaps: ${gaps.join(' ')}`);
  if (report.suggestions.length) answers.push(`Suggestion: ${report.suggestions[0].text}`);
  return `${answers.join(' ')} This response is generated locally from saved records using deterministic rules; no AI provider was called.`;
}

function parseResponse(schema, value, code) {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('The coach response could not be validated.', 500, code);
  return result.data;
}

async function getAuthorizedContext(userId) {
  const [fitnessContext, user] = await Promise.all([
    getFitnessContext(userId),
    User.findById(userId).select('age isAdult aiCoachConsent').lean(),
  ]);
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  const report = buildLocalCoachReport({ analytics: fitnessContext.analytics, dailyBriefing: fitnessContext.dailyBriefing, fitnessContext });
  return { fitnessContext, user, report };
}

export async function getCoachStatus(userId) {
  const user = await User.findById(userId).select('age isAdult aiCoachConsent').lean();
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  const provider = providerPublicStatus();
  const userEligible = isAiProviderEligible({ age: user.age, isAdult: user.isAdult });
  const currentConsent = Boolean(user.aiCoachConsent?.grantedAt
    && user.aiCoachConsent?.purpose === AI_COACH_CONSENT_PURPOSE
    && user.aiCoachConsent?.providerId === provider.providerId
    && user.aiCoachConsent?.policyVersion === provider.policyVersion);
  return {
    provider,
    personalizedDataSharingAvailable: Boolean(provider.enabled && userEligible),
    userEligibleForFutureProvider: userEligible && provider.enabled,
    userEligibleForExternalProvider: userEligible,
    requiresExplicitConsent: true,
    localPersonalizedCoachingAvailable: true,
    applicationAudienceIncludesUnder18: true,
    currentConsent,
    storedConsent: Boolean(user.aiCoachConsent?.grantedAt || user.aiCoachConsent?.providerId || user.aiCoachConsent?.purpose),
    consentPurpose: AI_COACH_CONSENT_PURPOSE,
    conversationStorage: 'not-stored',
  };
}

export async function getPersonalFitnessReport(userId) {
  const { fitnessContext, user, report } = await getAuthorizedContext(userId);
  const eligibility = providerEligibility(user, fitnessContext.safetyRestrictions.length > 0);
  if (eligibility.allowed) {
    try {
      const message = 'Generate a comprehensive personalized fitness report. Keep recorded facts distinct from your own interpretation and actionable suggestions.';
      const response = await requestProvider(getConfiguredAdapter(), {
        task: 'report', message,
        context: toProviderFitnessContext(fitnessContext, { message, task: 'report' }),
      }, { timeoutMs: AI_PROVIDER_CONFIG.timeoutMs });
      const providerReport = parseResponse(coachReportSchema, {
        ...report,
        generationSource: `${AI_PROVIDER_CONFIG.providerId}-assisted`,
        aiAnalysis: response.answer,
        aiSuggestions: response.suggestions.map((text) => ({ label: 'AI suggestion', text })),
      }, 'COACH_REPORT_INVALID');
      return { report: providerReport, provider: providerPublicStatus(), generation: `${AI_PROVIDER_CONFIG.providerId}-assisted` };
    } catch {
      // Report remains available from locally computed facts and calculations when provider processing fails.
    }
  }
  return { report: parseResponse(coachReportSchema, report, 'COACH_REPORT_INVALID'), provider: providerPublicStatus(), generation: 'local-deterministic' };
}

export async function chatWithCoach(userId, message) {
  const { fitnessContext, user, report } = await getAuthorizedContext(userId);
  const providerRequest = prepareCoachProviderRequest(message, fitnessContext);
  const eligibility = providerEligibility(user, fitnessContext.safetyRestrictions.length > 0 || providerRequest === null);
  if (eligibility.allowed) {
    try {
      const response = await requestProvider(getConfiguredAdapter(), { message: providerRequest.message, task: 'chat', context: providerRequest.context }, { timeoutMs: AI_PROVIDER_CONFIG.timeoutMs });
      return parseResponse(coachChatResponseSchema, { answer: response.answer, source: 'provider-generated', provider: { called: true, status: 'success' }, reportVersion: report.schemaVersion, conversationStorage: 'not-stored', safetyNote: 'AI-generated text can be inaccurate and is not medical advice.' }, 'COACH_RESPONSE_INVALID');
    } catch (error) {
      return parseResponse(coachChatResponseSchema, { answer: buildLocalCoachAnswer(message, report, fitnessContext), source: 'local-rule-based', provider: { called: true, status: error.code ?? 'AI_PROVIDER_ERROR', fallback: true }, reportVersion: report.schemaVersion, conversationStorage: 'not-stored', safetyNote: 'The provider did not complete the request; a local deterministic response is shown.' }, 'COACH_RESPONSE_INVALID');
    }
  }
  return parseResponse(coachChatResponseSchema, {
    answer: buildLocalCoachAnswer(message, report, fitnessContext),
    source: 'local-rule-based',
    provider: { called: false, status: 'disabled', reason: eligibility.reason },
    reportVersion: report.schemaVersion,
    conversationStorage: 'not-stored',
    safetyNote: 'Rule-based guidance only; this is not medical advice.',
  }, 'COACH_RESPONSE_INVALID');
}

function getConfiguredAdapter() {
  return getProviderAdapter(AI_PROVIDER_CONFIG.providerId, { groq: groqAdapter });
}

function providerEligibility(user, containsInjuryData = false) {
  const provider = PROVIDER_POLICIES[AI_PROVIDER_CONFIG.providerId];
  return evaluateProviderEligibility({
    dataClass: 'personalized', age: user.age, isAdult: user.isAdult, provider, consent: user.aiCoachConsent,
    apiKeyPresent: Boolean(AI_PROVIDER_CONFIG.apiKey), featureEnabled: AI_PROVIDER_CONFIG.enabled,
    billingMode: AI_PROVIDER_CONFIG.billingMode,
    appAudienceIncludesUnder18: true,
    freeTierConfirmed: AI_PROVIDER_CONFIG.freeTierConfirmed,
    zeroDataRetentionConfirmed: AI_PROVIDER_CONFIG.zeroDataRetentionConfirmed,
    approved: Boolean(APPROVED_AI_PROVIDERS[AI_PROVIDER_CONFIG.providerId]
      && (!provider?.requiresApplicationPrivacyReview || AI_PROVIDER_CONFIG.applicationPrivacyReviewComplete)),
    containsInjuryData,
  });
}

export async function setCoachConsent(userId, { providerId, policyVersion }) {
  const provider = PROVIDER_POLICIES[providerId];
  const status = providerPublicStatus();
  if (!provider || !APPROVED_AI_PROVIDERS[providerId] || provider.enabledForThisApplication !== true
    || !AI_PROVIDER_CONFIG.enabled || !AI_PROVIDER_CONFIG.apiKey || status.enabled !== true
    || AI_PROVIDER_CONFIG.providerId !== providerId || provider.policyVersion !== policyVersion) {
    throw new AppError('No approved personalized AI provider is available for consent.', 409, 'AI_PROVIDER_NOT_APPROVED');
  }
  const user = await User.findById(userId).select('age isAdult aiCoachConsent');
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  if (!isAiProviderEligible({ age: user.age, isAdult: user.isAdult })) throw new AppError('Personalized AI provider access requires a self-declared adult account and no conflicting recorded age.', 403, 'AI_PROVIDER_AGE_RESTRICTED');
  user.aiCoachConsent = { purpose: AI_COACH_CONSENT_PURPOSE, providerId, policyVersion, grantedAt: new Date() };
  await user.save();
  return { consent: true, providerId, policyVersion, grantedAt: user.aiCoachConsent.grantedAt };
}

export async function revokeCoachConsent(userId, userModel = User) {
  const result = await userModel.updateOne({ _id: userId }, { $unset: { aiCoachConsent: 1 } });
  if (result.matchedCount !== 1) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  return { consent: false };
}
