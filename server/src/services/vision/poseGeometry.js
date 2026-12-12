export const LANDMARKS = Object.freeze({
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
});

export const MIN_LANDMARK_VISIBILITY = 0.5;

export function calculateJointAngle(a, vertex, c, { imageWidth = 1, imageHeight = 1 } = {}) {
  if (!a || !vertex || !c) return null;
  const point = ({ x, y }) => [x * imageWidth, y * imageHeight];
  const [ax, ay] = point(a); const [vx, vy] = point(vertex); const [cx, cy] = point(c);
  const first = [ax - vx, ay - vy]; const second = [cx - vx, cy - vy];
  const firstLength = Math.hypot(...first); const secondLength = Math.hypot(...second);
  if (firstLength < 1e-6 || secondLength < 1e-6) return null;
  const cosine = Math.max(-1, Math.min(1, (first[0] * second[0] + first[1] * second[1]) / (firstLength * secondLength)));
  return Number((Math.acos(cosine) * 180 / Math.PI).toFixed(2));
}

const exerciseLandmarks = {
  squat: ['Shoulder', 'Hip', 'Knee', 'Ankle'],
  'push-up': ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Ankle'],
  'bicep-curl': ['Shoulder', 'Elbow', 'Wrist'],
};

function sideIndices(side, keys) {
  return keys.map((key) => LANDMARKS[`${side}${key}`]);
}

function isReliable(landmark) {
  return landmark && Number.isFinite(landmark.x) && Number.isFinite(landmark.y)
    && Number.isFinite(landmark.visibility) && landmark.visibility >= MIN_LANDMARK_VISIBILITY
    && (landmark.presence === undefined || landmark.presence >= MIN_LANDMARK_VISIBILITY);
}

export function selectReliableSide(exercise, landmarks) {
  const required = exerciseLandmarks[exercise];
  if (!required || !Array.isArray(landmarks)) return { status: 'unsupported', feedback: 'Exercise landmark requirements are not configured.' };
  const sides = ['left', 'right'].map((side) => {
    const indices = sideIndices(side, required);
    const selected = indices.map((index) => landmarks[index]);
    const reliable = selected.every(isReliable);
    return { side, indices, reliable, confidence: selected.length ? Math.min(...selected.map((point) => point?.visibility ?? 0)) : 0 };
  }).sort((a, b) => Number(b.reliable) - Number(a.reliable) || b.confidence - a.confidence || a.side.localeCompare(b.side));
  const best = sides[0];
  if (!best.reliable) return { status: 'unreliable-landmarks', feedback: 'Move into a clear side view and keep the required joints visible in frame.' };
  return { status: 'valid', side: best.side, indices: best.indices, confidence: best.confidence };
}

export function measureExercise(exercise, landmarks, dimensions) {
  const selection = selectReliableSide(exercise, landmarks);
  if (selection.status !== 'valid') return selection;
  const get = (name) => landmarks[LANDMARKS[`${selection.side}${name}`]];
  let primaryAngle;
  const angles = {};
  if (exercise === 'squat') {
    primaryAngle = calculateJointAngle(get('Hip'), get('Knee'), get('Ankle'), dimensions);
    angles.kneeFlexionDegrees = primaryAngle;
    angles.hipPositionDegrees = calculateJointAngle(get('Shoulder'), get('Hip'), get('Knee'), dimensions);
  } else if (exercise === 'push-up') {
    primaryAngle = calculateJointAngle(get('Shoulder'), get('Elbow'), get('Wrist'), dimensions);
    angles.elbowFlexionDegrees = primaryAngle;
    angles.bodyLineDegrees = calculateJointAngle(get('Shoulder'), get('Hip'), get('Ankle'), dimensions);
  } else {
    primaryAngle = calculateJointAngle(get('Shoulder'), get('Elbow'), get('Wrist'), dimensions);
    angles.elbowFlexionDegrees = primaryAngle;
  }
  if (Object.values(angles).some((angle) => angle === null)) return { status: 'degenerate-geometry', feedback: 'The selected camera angle does not provide enough separation to measure these joints.' };
  return { status: 'valid', side: selection.side, confidence: selection.confidence, primaryAngle, angles };
}
