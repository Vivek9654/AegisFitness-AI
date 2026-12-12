const env = process.env;
const selectedProvider = env.AI_PROVIDER_ID?.trim().toLowerCase() || 'groq';

export const AI_PROVIDER_CONFIG = Object.freeze({
  enabled: env.AI_PROVIDER_ENABLED === 'true',
  providerId: selectedProvider,
  apiKey: selectedProvider === 'groq' ? (env.GROQ_API_KEY || '') : '',
  model: env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
  billingMode: env.AI_PROVIDER_BILLING_MODE?.trim().toLowerCase() || 'free',
  freeTierConfirmed: env.GROQ_FREE_TIER_CONFIRMED === 'true',
  applicationPrivacyReviewComplete: env.GROQ_PRIVACY_REVIEW_COMPLETE === 'true',
  zeroDataRetentionConfirmed: env.GROQ_ZERO_DATA_RETENTION_CONFIRMED === 'true',
  timeoutMs: Number.isInteger(Number(env.AI_PROVIDER_TIMEOUT_MS))
    ? Math.min(15000, Math.max(1000, Number(env.AI_PROVIDER_TIMEOUT_MS)))
    : 8000,
});

/**
 * Groq is the only external provider. Personal fitness context remains blocked
 * until the operator confirms the free account tier, privacy review, and ZDR.
 * Users below 18 continue to receive local coaching only.
 */
export const PROVIDER_POLICIES = Object.freeze({
  groq: Object.freeze({
    id: 'groq',
    policyVersion: 'groq-free-api-zdr-adult-only-2026-10-v2',
    registered: true,
    termsReviewed: true,
    privacyReviewed: true,
    retentionReviewed: true,
    trainingUseReviewed: true,
    supportsUnder18Users: false,
    adultUserSegregationSupported: true,
    permitsPersonalDataOnFree: true,
    permitsPersonalDataOnUnpaid: false,
    permitsPersonalDataOnPaid: false,
    requiresFreeTierConfirmation: true,
    requiresApplicationPrivacyReview: true,
    requiresZeroDataRetention: true,
    enabledForThisApplication: true,
    blockedReason: 'Groq personal-data requests require the free tier, operator confirmation of that tier, an application privacy review, and confirmation that Groq ZDR is enabled. Requests are limited to eligible adults; local coaching remains available to all supported ages.',
    userDisclosure: 'If you opt in, Groq processes your submitted question and only question-relevant information from your saved fitness goals, training profile, workout plans, source-backed nutrition summaries, and progress/activity records. Broad questions receive aggregate summaries. Questions about a particular day, date range, completed activity, or named exercise may include matching UTC record timestamps and catalog exercise names; set counts, repetitions, loads, and durations are included only when needed to answer the question. Nutrition-specific questions and comprehensive reports may include saved food names and source-backed serving/nutrient values; saved plans are not proof of food consumption. A latest weight or body-fat value is included only if your question explicitly asks for it. Obvious email addresses, phone numbers, account identifiers, dates of birth, credentials, and age statements in questions are redacted; questions mentioning injury or medical topics stay with the local Coach. Account identifiers, photos, injury restrictions, allergy exclusions, and saved personal notes are excluded. Groq processes the submitted information to provide the response. ZDR can prevent certain logs, but does not prevent processing or eliminate every privacy risk. Free-tier usage is quota-limited and may be unavailable after a limit is reached.',
  }),
});

export const APPROVED_AI_PROVIDERS = Object.freeze({ groq: true });

export function providerPublicStatus(config = AI_PROVIDER_CONFIG) {
  const policy = PROVIDER_POLICIES[config.providerId];
  const billingEligible = policy?.requiresFreeTierConfirmation !== true || config.billingMode === 'free';
  const freeTierEligible = policy?.requiresFreeTierConfirmation !== true || config.freeTierConfirmed === true;
  const privacyReviewEligible = policy?.requiresApplicationPrivacyReview !== true || config.applicationPrivacyReviewComplete === true;
  const zeroRetentionEligible = policy?.requiresZeroDataRetention !== true || config.zeroDataRetentionConfirmed === true;
  const configured = Boolean(config.enabled && config.apiKey && policy && policy.enabledForThisApplication
    && APPROVED_AI_PROVIDERS[policy.id] && billingEligible && freeTierEligible && privacyReviewEligible && zeroRetentionEligible);
  return {
    enabled: configured,
    providerId: policy ? policy.id : null,
    personalizedRequestsAvailable: configured,
    reason: configured ? 'Groq is configured for the confirmed free tier. Each request still requires valid adult eligibility, current consent, and safety checks.'
      : !policy ? 'No provider has been selected. Local deterministic coaching is available.'
        : !config.enabled ? 'External coaching is disabled. Local deterministic coaching is available.'
          : !config.apiKey ? 'The server-side provider key is not configured. Local deterministic coaching is available.'
            : !billingEligible ? 'Only free-tier Groq usage is permitted by this configuration. Local deterministic coaching is available.'
              : !freeTierEligible ? 'The operator has not confirmed a free-tier Groq account. Local deterministic coaching is available.'
                : !privacyReviewEligible ? 'The application privacy review has not been explicitly completed. Local deterministic coaching is available.'
                  : !zeroRetentionEligible ? 'Personal data sharing is disabled until Groq ZDR is confirmed in account settings. Local deterministic coaching is available.'
                    : policy.blockedReason,
    billingMode: policy ? config.billingMode : null,
    policyVersion: policy?.policyVersion ?? null,
    disclosure: policy?.userDisclosure ?? null,
  };
}

export function getProviderAdapter(providerId, adapters = {}) {
  if (!PROVIDER_POLICIES[providerId] || !APPROVED_AI_PROVIDERS[providerId]) return null;
  return adapters[providerId] ?? null;
}
