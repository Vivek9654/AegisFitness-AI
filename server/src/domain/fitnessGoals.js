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

const aliases = Object.freeze({
  'general-fitness': 'general-fitness',
  'general fitness': 'general-fitness',
  'weight-management': 'weight-management',
  'weight management': 'weight-management',
  'weight-loss': 'weight-management',
  'weight loss': 'weight-management',
  'muscle-gain': 'muscle-gain',
  'muscle gain': 'muscle-gain',
  performance: 'athletic-performance',
  'athletic-performance': 'athletic-performance',
  'athletic performance': 'athletic-performance',
  'improve-endurance': 'endurance-cardio',
  'improve endurance': 'endurance-cardio',
  'endurance-cardio': 'endurance-cardio',
  'endurance and cardio': 'endurance-cardio',
  'mobility-flexibility': 'mobility-flexibility',
  'mobility and flexibility': 'mobility-flexibility',
  strength: 'strength',
  'weight-gain': 'weight-gain',
  'weight gain': 'weight-gain',
  'balance-coordination': 'balance-coordination',
  'balance and coordination': 'balance-coordination',
  'consistency-habit-building': 'consistency-habit-building',
  'consistency and habit building': 'consistency-habit-building',
});

const keyFor = (value) => String(value ?? '').trim().toLowerCase().replaceAll('_', '-');

/** Return the canonical goal ID, or null for unknown historical/custom values. */
export function normalizeFitnessGoal(value) {
  return aliases[keyFor(value)] ?? null;
}

export function isFitnessGoal(value) {
  return normalizeFitnessGoal(value) !== null;
}

export function getFitnessGoalLabel(value) {
  const id = normalizeFitnessGoal(value);
  return FITNESS_GOALS.find((goal) => goal.id === id)?.label ?? null;
}

export const FITNESS_GOAL_INPUTS = Object.freeze([...new Set([
  ...FITNESS_GOALS.map(({ id }) => id),
  'Weight Loss',
  'Improve Endurance',
  'Muscle Gain',
  'General Fitness',
  'performance',
])]);

/** Project catalog tags available today; these mappings do not imply validated outcomes. */
export const EXERCISE_GOAL_TERMS = Object.freeze({
  'general-fitness': ['general fitness'],
  'weight-management': ['weight management', 'general fitness'],
  'muscle-gain': ['strength', 'muscle gain'],
  strength: ['strength'],
  'endurance-cardio': ['general fitness', 'weight management', 'performance'],
  'mobility-flexibility': ['mobility', 'general fitness'],
  'athletic-performance': ['performance', 'strength', 'general fitness'],
  'weight-gain': ['strength', 'muscle gain', 'general fitness'],
  'balance-coordination': ['balance', 'mobility', 'general fitness'],
  'consistency-habit-building': ['general fitness'],
});
