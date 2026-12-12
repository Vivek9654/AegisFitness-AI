export const FITNESS_GOALS = Object.freeze([
  { id: 'general-fitness', label: 'General fitness' },
  { id: 'weight-management', label: 'Weight management' },
  { id: 'muscle-gain', label: 'Muscle gain' },
  { id: 'strength', label: 'Strength' },
  { id: 'endurance-cardio', label: 'Endurance and cardio' },
  { id: 'mobility-flexibility', label: 'Mobility and flexibility' },
  { id: 'athletic-performance', label: 'Athletic performance' },
  { id: 'weight-gain', label: 'Weight gain' },
  { id: 'balance-coordination', label: 'Balance and coordination' },
  { id: 'consistency-habit-building', label: 'Consistency and habit building' },
]);

export const normalizeFitnessGoal = (value) => {
  const normalized = String(value ?? '').trim().toLowerCase().replaceAll('_', '-');
  return ({
    'weight-loss': 'weight-management',
    'improve-endurance': 'endurance-cardio',
    performance: 'athletic-performance',
  })[normalized] ?? (FITNESS_GOALS.some(({ id }) => id === normalized) ? normalized : null);
};
