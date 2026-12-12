function normalizeTags(values = []) {
  return new Set(values.map((value) => String(value).trim().toLowerCase()).filter(Boolean));
}

/** Remove contraindicated exercises before a caller ranks the remaining candidates. */
export function filterExercisesByInjury(exercises, injuries, rules) {
  const rulesByKey = new Map(rules.map((rule) => [rule.key, rule]));
  const restrictedTags = new Set();
  const sourcesByTag = new Map();

  function addSource(tag, source) {
    const normalized = String(tag).trim().toLowerCase();
    if (!normalized) return;
    restrictedTags.add(normalized);
    const sources = sourcesByTag.get(normalized) ?? [];
    sources.push(source);
    sourcesByTag.set(normalized, sources);
  }

  for (const injury of injuries) {
    for (const tag of injury.restrictions ?? []) {
      addSource(tag, { bodyPart: injury.bodyPart, reason: `Conflicts with the user-selected ${injury.bodyPart} restriction (${String(tag).toLowerCase()}).` });
    }
    const rule = injury.ruleKey ? rulesByKey.get(injury.ruleKey) : undefined;
    for (const tag of rule?.exclusionTags ?? []) {
      addSource(tag, {
        ruleKey: rule.key,
        displayName: rule.displayName,
        bodyPart: rule.bodyPart,
        safetyNote: rule.safetyNote,
        alternativeExerciseSlugs: rule.alternativeExerciseSlugs ?? [],
        reason: `Excluded by the project-defined ${(rule.displayName ?? rule.key).toLowerCase()} rule (${String(tag).toLowerCase()}).`,
      });
    }
  }

  const safe = [];
  const excluded = [];
  for (const exercise of exercises) {
    const conflicts = [...normalizeTags(exercise.contraindications)].filter((tag) => restrictedTags.has(tag));
    if (conflicts.length) {
      const sources = conflicts.flatMap((tag) => sourcesByTag.get(tag) ?? []);
      const rulesForExercise = [...new Map(sources.filter((source) => source.ruleKey).map((source) => [source.ruleKey, source])).values()];
      excluded.push({
        exercise,
        conflicts,
        reasons: [...new Set(sources.map((source) => source.reason))],
        matchedRules: rulesForExercise,
      });
    }
    else safe.push(exercise);
  }

  return { safe, excluded, restrictedTags: [...restrictedTags] };
}
