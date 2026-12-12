/** AI providers are optional; personalized data requires explicit consent and eligibility. */
export const AI_COACH_CONSENT_PURPOSE = 'personalized-fitness-coaching';
export function isAiProviderEligible({ age, isAdult } = {}) {
  if (isAdult !== true) return false;
  return age === undefined || age === null || (Number.isInteger(age) && age >= 18);
}

/** Fail closed unless the caller explicitly marks the request as generic/synthetic. */
export function assertGenericAiPrompt({ age, isAdult, dataClass } = {}) {
  if (!isAiProviderEligible({ age, isAdult })) return false;
  return dataClass === 'generic' || dataClass === 'synthetic-demo';
}

/**
 * Fail-closed boundary for server-side provider calls. Injury data is never eligible.
 */
export function evaluateProviderEligibility({
  dataClass = 'personalized', age, isAdult, provider = null, consent = null,
  apiKeyPresent = false, featureEnabled = false, containsInjuryData = false,
  billingMode = 'unpaid', appAudienceIncludesUnder18 = true, approved = false,
  zeroDataRetentionConfirmed = false, freeTierConfirmed = false,
} = {}) {
  if (containsInjuryData || dataClass === 'injury-sensitive') return { allowed: false, reason: 'Injury information is excluded from provider sharing.' };
  if (!approved) return { allowed: false, reason: 'The provider has not been explicitly approved for this application.' };
  if (provider?.enabledForThisApplication === false) return { allowed: false, reason: provider.blockedReason ?? 'This provider is not permitted for this application audience.' };
  if (provider?.requiresFreeTierConfirmation === true && billingMode !== 'free') return { allowed: false, reason: 'Only the provider free tier is enabled; paid-tier requests are blocked.' };
  if (provider?.requiresFreeTierConfirmation === true && freeTierConfirmed !== true) return { allowed: false, reason: 'The operator has not confirmed that the provider account is on the free tier.' };
  if (provider?.requiresZeroDataRetention === true && zeroDataRetentionConfirmed !== true) return { allowed: false, reason: 'Personal data sharing requires confirmation that the provider account uses its ZDR-enabled API.' };
  if (appAudienceIncludesUnder18 && provider?.supportsUnder18Users !== true && provider?.adultUserSegregationSupported !== true) return { allowed: false, reason: 'This provider does not permit applications likely to be accessed by under-18s.' };
  if (dataClass === 'generic' || dataClass === 'synthetic-demo') {
    if (!assertGenericAiPrompt({ age, isAdult, dataClass })) return { allowed: false, reason: 'Provider requests require a self-declared adult account under the current policy.' };
    if (!featureEnabled || !provider?.registered || !provider?.privacyReviewed) return { allowed: false, reason: 'No privacy-reviewed provider is enabled.' };
    if (!apiKeyPresent) return { allowed: false, reason: 'The server-side provider credential is missing.' };
    return { allowed: true, reason: 'Generic/synthetic request is eligible under the configured provider policy.' };
  }
  if (dataClass !== 'personalized') return { allowed: false, reason: 'This request data class is not permitted.' };
  if (!isAiProviderEligible({ age, isAdult })) return { allowed: false, reason: 'Provider personalization requires a self-declared adult account and no conflicting recorded age.' };
  if (billingMode === 'free' && provider?.permitsPersonalDataOnFree !== true) return { allowed: false, reason: 'This provider’s free tier has not been approved for personal fitness data.' };
  if (billingMode === 'unpaid' && provider?.permitsPersonalDataOnUnpaid !== true) return { allowed: false, reason: 'This provider’s unpaid service does not permit personal fitness data.' };
  if (billingMode === 'paid' && provider?.permitsPersonalDataOnPaid !== true) return { allowed: false, reason: 'This provider’s paid service has not been approved for personal fitness data.' };
  if (provider?.requiresPaidBilling === true && billingMode !== 'paid') return { allowed: false, reason: 'This provider requires paid API billing for personalized requests.' };
  if (!provider?.registered || !provider?.privacyReviewed || !provider?.termsReviewed || !provider?.retentionReviewed || !provider?.trainingUseReviewed) {
    return { allowed: false, reason: 'Provider privacy, retention, and training terms have not been reviewed and approved.' };
  }
  if (!featureEnabled) return { allowed: false, reason: 'Personalized provider access is disabled.' };
  if (!apiKeyPresent) return { allowed: false, reason: 'The server-side provider credential is missing.' };
  if (!consent?.grantedAt || consent.purpose !== AI_COACH_CONSENT_PURPOSE
    || consent.providerId !== provider.id || consent.policyVersion !== provider.policyVersion) {
    return { allowed: false, reason: 'Current, provider-specific user consent is required.' };
  }
  return { allowed: true, reason: 'Self-declared adult status, current consent, and provider policy gates are satisfied.' };
}
