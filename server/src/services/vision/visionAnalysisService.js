import Exercise from '../../models/Exercise.js';
import Injury from '../../models/Injury.js';
import InjuryRule from '../../models/InjuryRule.js';
import { AppError } from '../../middleware/errorHandler.js';
import { filterExercisesByInjury } from '../injurySafetyFilter.js';
import { evaluateForm } from './formRules.js';
import { measureExercise } from './poseGeometry.js';
import { RepCounter } from './repCounter.js';

const supportedExercises = Object.freeze({
  squat: { name: 'Squat', safetyCatalogSlugs: ['bodyweight-squat'] },
  'push-up': { name: 'Push-up', safetyCatalogSlugs: ['wall-push-up', 'incline-push-up'] },
  'bicep-curl': { name: 'Bicep curl', safetyCatalogSlugs: [] },
});

export async function resolveExerciseSafety(userId, exerciseKey) {
  const activeInjuries = await Injury.find({ userId, status: { $in: ['current', 'limitation'] } }).lean();
  if (!activeInjuries.length) return { status: 'no-active-project-restriction', warnings: [] };
  const config = supportedExercises[exerciseKey];
  const mappedExercises = config.safetyCatalogSlugs.length ? await Exercise.find({ slug: { $in: config.safetyCatalogSlugs } }).lean() : [];
  if (!mappedExercises.length) {
    return {
      status: 'restriction-mapping-unavailable',
      warnings: activeInjuries.map((injury) => ({
        code: 'exercise-restriction-mapping-unavailable', bodyPart: injury.bodyPart, ruleKey: injury.ruleKey,
        message: `No project restriction mapping is configured for ${config.name} against the active ${injury.bodyPart} restriction. Analysis is blocked; follow the restriction guidance in your account.`,
      })),
    };
  }
  const rules = await InjuryRule.find({}).lean();
  const decisions = filterExercisesByInjury(mappedExercises, activeInjuries, rules);
  if (decisions.excluded.length) {
    const conflicts = decisions.excluded.flatMap(({ reasons, conflicts, exercise }) => reasons.map((reason) => ({
      code: 'project-injury-restriction', exercise: exercise.name, conflicts, reason,
    })));
    return {
      status: 'blocked-by-project-restriction',
      warnings: [...new Map(conflicts.map((item) => [item.reason, item])).values()],
    };
  }
  return {
    status: 'project-rule-mapping-found',
    warnings: [{ code: 'project-restriction-limit', message: 'Only project-defined movement mappings were checked. A missing conflict does not establish medical safety.' }],
  };
}

export function analyzePoseFrames(exercise, frames) {
  const counter = new RepCounter(exercise);
  const invalidReasons = new Map();
  const values = { primary: [], bodyLine: [], hipPosition: [] };
  let validFrameCount = 0;
  let noPoseFrameCount = 0;
  let ambiguousFrameCount = 0;
  let unreliableFrameCount = 0;
  let currentAngles = null;
  const smoothingWindow = [];

  const rejectFrame = (reason, type) => {
    invalidReasons.set(reason, (invalidReasons.get(reason) ?? 0) + 1);
    if (type === 'no-pose') noPoseFrameCount += 1;
    else if (type === 'ambiguous') ambiguousFrameCount += 1;
    else unreliableFrameCount += 1;
    smoothingWindow.length = 0;
    counter.loseTracking();
  };

  for (const frame of frames) {
    if (!frame.poses.length) { rejectFrame('No person was detected in this frame.', 'no-pose'); continue; }
    if (frame.poses.length > 1) { rejectFrame('More than one pose was detected; select a frame with one clearly visible person.', 'ambiguous'); continue; }
    const measurement = measureExercise(exercise, frame.poses[0], { imageWidth: frame.imageWidth, imageHeight: frame.imageHeight });
    if (measurement.status !== 'valid') { rejectFrame(measurement.feedback, 'unreliable'); continue; }
    validFrameCount += 1;
    currentAngles = measurement.angles;
    smoothingWindow.push(measurement.primaryAngle);
    if (smoothingWindow.length > 2) smoothingWindow.shift();
    const smoothedPrimaryAngle = Number((smoothingWindow.reduce((sum, angle) => sum + angle, 0) / smoothingWindow.length).toFixed(2));
    values.primary.push(smoothedPrimaryAngle);
    if (measurement.angles.bodyLineDegrees !== undefined) values.bodyLine.push(measurement.angles.bodyLineDegrees);
    if (measurement.angles.hipPositionDegrees !== undefined) values.hipPosition.push(measurement.angles.hipPositionDegrees);
    counter.update(smoothedPrimaryAngle);
  }

  const state = counter.snapshot();
  const metrics = {
    minPrimary: values.primary.length ? Math.min(...values.primary) : null,
    maxPrimary: values.primary.length ? Math.max(...values.primary) : null,
    minBodyLine: values.bodyLine.length ? Math.min(...values.bodyLine) : null,
    minHipPosition: values.hipPosition.length ? Math.min(...values.hipPosition) : null,
  };
  const form = evaluateForm(exercise, metrics, state.state, validFrameCount);
  const poseStatus = validFrameCount === 0
    ? ambiguousFrameCount ? 'ambiguous-pose' : noPoseFrameCount ? 'person-not-detected' : 'required-landmarks-unreliable'
    : invalidReasons.size ? 'partially-tracked' : 'detected';
  return {
    exercise: { key: exercise, name: supportedExercises[exercise].name },
    analysisStatus: validFrameCount ? 'analyzed' : 'insufficient-pose-data',
    poseDetection: {
      provider: 'Client-side MediaPipe Pose Landmarker Lite output (not server-attested)',
      status: poseStatus,
      framesProcessed: frames.length,
      validFrameCount,
      invalidFrameCount: frames.length - validFrameCount,
      noPoseFrameCount,
      ambiguousFrameCount,
      unreliableFrameCount,
      invalidReasons: [...invalidReasons].map(([message, count]) => ({ message, count })),
    },
    repetitionCount: state.repetitions,
    currentMovementState: state.state,
    form: {
      status: form.status,
      issues: form.issues,
      feedback: form.feedback,
      measuredValues: {
        ...(metrics.minPrimary !== null ? { minimumPrimaryAngleDegrees: metrics.minPrimary, maximumPrimaryAngleDegrees: metrics.maxPrimary } : {}),
        ...(metrics.minBodyLine !== null ? { minimumBodyLineAngleDegrees: metrics.minBodyLine } : {}),
        ...(currentAngles ? { latestJointAngles: currentAngles } : {}),
      },
    },
    safetyWarnings: [],
    limitations: [
      'Rule-based prototype for squat, push-up, and bicep curl only; it does not identify arbitrary exercises.',
      'The API validates client-provided landmarks but cannot verify that they came from the pose model.',
      'Repetition thresholds and 2D angle checks are configurable project rules, not validated performance or medical guidance.',
      'Camera view, framing, landmark quality, clothing, and occlusion can affect estimates. Stop if movement causes discomfort and follow applicable project restrictions.',
    ],
  };
}

export async function analyzeExercise(userId, input) {
  const exercise = input.exercise.trim().toLowerCase().replaceAll(' ', '-');
  if (!supportedExercises[exercise]) throw new AppError('Supported exercises are squat, push-up, and bicep-curl.', 422, 'UNSUPPORTED_VISION_EXERCISE');
  const safety = await resolveExerciseSafety(userId, exercise);
  if (safety.status === 'blocked-by-project-restriction' || safety.status === 'restriction-mapping-unavailable') {
    return {
      exercise: { key: exercise, name: supportedExercises[exercise].name },
      analysisStatus: safety.status === 'restriction-mapping-unavailable' ? 'blocked-restriction-mapping-unavailable' : 'blocked-by-project-restriction',
      poseDetection: { provider: 'Client-side MediaPipe Pose Landmarker Lite output (not server-attested)', status: 'not-run-for-safety', framesProcessed: input.frames.length, validFrameCount: 0 },
      repetitionCount: 0,
      currentMovementState: 'blocked',
      form: { status: 'not-run-for-safety', issues: [], feedback: ['This analysis was not run because the selected movement conflicts with an active project-defined injury restriction. Follow the restriction guidance in your account.'] },
      safetyWarnings: safety.warnings,
      limitations: ['This is a project-defined restriction mapping, not a medical assessment. No alternative is suggested.'],
    };
  }
  const result = analyzePoseFrames(exercise, input.frames);
  result.safetyWarnings = safety.warnings;
  result.safetyStatus = safety.status;
  return result;
}

export const supportedVisionExercises = Object.freeze(Object.keys(supportedExercises));
