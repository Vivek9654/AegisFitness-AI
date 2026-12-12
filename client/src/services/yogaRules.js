const VISIBILITY_THRESHOLD = 0.45;

/** Merge one-person landmark detections locally; frames without a clear single pose are skipped. */
export function aggregateYogaPose(frames) {
  if (!Array.isArray(frames)) return null;
  const rows = frames.filter((frame) => frame?.poses?.length === 1 && frame.poses[0]?.length >= 33).map((frame) => frame.poses[0]);
  if (!rows.length) return null;
  const landmarks = Array.from({ length: 33 }, (_, index) => {
    const visible = rows.map((pose) => pose[index]).filter((point) => point && Number(point.visibility ?? point.presence ?? 0) >= VISIBILITY_THRESHOLD);
    if (!visible.length) return { x: 0, y: 0, z: 0, visibility: 0 };
    return {
      x: visible.reduce((sum, point) => sum + point.x, 0) / visible.length,
      y: visible.reduce((sum, point) => sum + point.y, 0) / visible.length,
      z: visible.reduce((sum, point) => sum + (Number(point.z) || 0), 0) / visible.length,
      visibility: visible.length / rows.length,
    };
  });
  return landmarks.filter((point) => point.visibility >= VISIBILITY_THRESHOLD).length >= 8 ? landmarks : null;
}

function usable(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number(point.visibility ?? 0) >= VISIBILITY_THRESHOLD;
}

function angleAt(a, b, c) {
  if (![a, b, c].every(usable)) return null;
  const first = [a.x - b.x, a.y - b.y];
  const second = [c.x - b.x, c.y - b.y];
  const denominator = Math.hypot(...first) * Math.hypot(...second);
  if (!denominator) return null;
  const cosine = Math.max(-1, Math.min(1, (first[0] * second[0] + first[1] * second[1]) / denominator));
  return Math.acos(cosine) * 180 / Math.PI;
}

function averagePoint(points) {
  if (!points.every(usable)) return null;
  return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length, visibility: 1 };
}

/** Deterministic visual guide cues for a small project pose set; not technique, diagnosis, or safety validation. */
export function analyzeYogaLandmarks(landmarks, poseKey) {
  if (!Array.isArray(landmarks) || landmarks.length < 33 || !landmarks.filter(usable).length || !['downward-facing-dog', 'warrior-ii', 'tree-pose', 'cobra-pose', 'childs-pose'].includes(poseKey)) {
    return { status: 'insufficient-landmarks', label: 'Pose not clear', feedback: ['Not enough visible landmarks for these guide cues. Keep the relevant joints in frame and try again.'], ruleSummary: 'This guide requires visible shoulder, hip, knee, and ankle landmarks.' };
  }
  const p = landmarks;
  const jointsByPose = {
    'downward-facing-dog': [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
    'warrior-ii': [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
    'tree-pose': [11, 12, 23, 24, 25, 26, 27, 28],
    'cobra-pose': [11, 12, 13, 14, 15, 16, 23, 24],
    'childs-pose': [11, 12, 23, 24, 25, 26, 27, 28],
  };
  if (!jointsByPose[poseKey].every((index) => usable(p[index]))) return { status: 'insufficient-landmarks', label: 'Pose not clear', feedback: ['Some landmarks needed by this pose guide were not visible. Reframe the camera or record the session without an analysis result.'], ruleSummary: `The ${poseKey.replaceAll('-', ' ')} guide checks visible joint angles and relative landmark positions.` };
  const leftArm = angleAt(p[11], p[13], p[15]);
  const rightArm = angleAt(p[12], p[14], p[16]);
  const leftLeg = angleAt(p[23], p[25], p[27]);
  const rightLeg = angleAt(p[24], p[26], p[28]);
  const shoulders = averagePoint([p[11], p[12]]);
  const hips = averagePoint([p[23], p[24]]);
  const requiredAngles = poseKey === 'downward-facing-dog' || poseKey === 'warrior-ii' ? [leftArm, rightArm, leftLeg, rightLeg]
    : poseKey === 'tree-pose' || poseKey === 'childs-pose' ? [leftLeg, rightLeg]
      : [leftArm, rightArm];
  if (requiredAngles.some((angle) => angle == null)) return { status: 'insufficient-landmarks', label: 'Pose not clear', feedback: ['The visible landmarks did not provide enough geometry for this pose guide. Adjust the camera view and try again.'], ruleSummary: `The ${poseKey.replaceAll('-', ' ')} guide requires readable joint angles in the current camera view.` };
  const rules = {
    'downward-facing-dog': [
      [leftArm != null && rightArm != null && leftArm >= 135 && rightArm >= 135, 'Both visible elbows appear extended in this view.', 'The arm-angle guide did not detect both elbows as extended.'],
      [leftLeg != null && rightLeg != null && leftLeg >= 125 && rightLeg >= 125, 'Both visible legs appear mostly extended in this view.', 'The leg-angle guide did not detect both legs as mostly extended.'],
      [shoulders && hips && hips.y < shoulders.y, 'Hips appear higher in the image than shoulders.', 'Hips were not visibly higher than shoulders in this camera view.'],
    ],
    'warrior-ii': [
      [leftArm != null && rightArm != null && leftArm >= 130 && rightArm >= 130, 'Both visible arms appear extended in this view.', 'The arm-angle guide did not detect both arms as extended.'],
      [(leftLeg != null && leftLeg >= 145 && rightLeg != null && rightLeg >= 65 && rightLeg <= 135) || (rightLeg != null && rightLeg >= 145 && leftLeg != null && leftLeg >= 65 && leftLeg <= 135), 'One visible leg appears straighter than the other.', 'The leg-angle guide did not detect one straighter leg and one bent leg.'],
    ],
    'tree-pose': [
      [(leftLeg != null && leftLeg >= 150) || (rightLeg != null && rightLeg >= 150), 'A mostly straight supporting leg is visible.', 'The leg-angle guide did not detect a mostly straight supporting leg.'],
      [(leftLeg != null && leftLeg >= 150 && rightLeg != null && rightLeg < 135) || (rightLeg != null && rightLeg >= 150 && leftLeg != null && leftLeg < 135), 'The other visible knee appears bent relative to the supporting leg.', 'The knee-angle guide did not detect one bent leg alongside the supporting leg.'],
      [shoulders && hips && Math.abs(shoulders.x - hips.x) < 0.16, 'Shoulder and hip centers appear vertically aligned in this view.', 'Shoulder and hip centers were not vertically aligned in this view.'],
    ],
    'cobra-pose': [
      [leftArm != null && rightArm != null && leftArm >= 95 && rightArm >= 95, 'Visible elbows are not strongly folded in this view.', 'The arm-angle guide detected strongly folded elbows in this view.'],
      [shoulders && hips && Math.abs(shoulders.y - hips.y) < 0.34, 'Shoulder and hip levels are within the guide range.', 'Shoulder and hip levels fell outside this guide range in the current view.'],
    ],
    'childs-pose': [
      [(leftLeg != null && leftLeg < 125) || (rightLeg != null && rightLeg < 125), 'A visible knee is bent in this view.', 'The leg-angle guide did not detect a bent knee in this view.'],
      [shoulders && hips && Math.abs(shoulders.y - hips.y) < 0.32, 'Upper-body landmarks are close in height in this view.', 'Upper-body landmark heights fell outside this guide range in the current view.'],
    ],
  }[poseKey];
  const feedback = rules.map(([matched, positive, missed]) => matched ? positive : missed);
  const missedCount = rules.filter(([matched]) => !matched).length;
  return {
    status: missedCount ? 'needs-adjustment' : 'good-alignment',
    label: missedCount ? 'NEEDS ADJUSTMENT' : 'GOOD ALIGNMENT',
    feedback,
    ruleSummary: `Rule-based visual comparison for ${poseKey.replaceAll('-', ' ')} using averaged visible landmarks from up to seven frames. Camera position and occlusion affect results; this does not validate technique or safety.`,
  };
}
