import { PoseLandmarker } from '@mediapipe/tasks-vision';

const BASE_URL = import.meta.env.BASE_URL;
const WASM_ROOT = `${BASE_URL}mediapipe/wasm`;
const MODEL_URL = `${BASE_URL}models/pose_landmarker_lite.task`;

/**
 * Browser-side frame provider. Video stays local; callers send only normalized pose landmarks
 * to the authenticated analysis API. Detection and analysis can be replaced independently.
 */
export async function createPoseDetectionProvider({ modelAssetPath = MODEL_URL, wasmRoot = WASM_ROOT } = {}) {
  const fileset = {
    wasmLoaderPath: `${wasmRoot}/vision_wasm_nosimd_internal.js`,
    wasmBinaryPath: `${wasmRoot}/vision_wasm_nosimd_internal.wasm`,
  };
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath },
    runningMode: 'VIDEO',
    numPoses: 2,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let lastTimestampMs = -1;

  return {
    detectFrame(videoFrame, timestampMs) {
      if (!Number.isFinite(timestampMs) || timestampMs <= lastTimestampMs) throw new TypeError('Frame timestamps must increase.');
      const imageWidth = videoFrame.videoWidth ?? videoFrame.displayWidth ?? videoFrame.width;
      const imageHeight = videoFrame.videoHeight ?? videoFrame.displayHeight ?? videoFrame.height;
      if (!imageWidth || !imageHeight) throw new TypeError('Video frame dimensions are unavailable.');
      const result = landmarker.detectForVideo(videoFrame, timestampMs);
      lastTimestampMs = timestampMs;
      return {
        timestampMs,
        imageWidth,
        imageHeight,
        poses: (result.landmarks ?? []).map((pose) => pose.map(({ x, y, z, visibility, presence }) => ({
          x, y, ...(Number.isFinite(z) ? { z } : {}),
          ...(Number.isFinite(visibility) ? { visibility } : {}),
          ...(Number.isFinite(presence) ? { presence } : {}),
        }))),
      };
    },
    close() { landmarker.close(); },
  };
}

export function buildVisionAnalysisRequest(exercise, frames) {
  if (!['squat', 'push-up', 'bicep-curl'].includes(exercise)) throw new TypeError('Choose squat, push-up, or bicep-curl.');
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > 120) throw new TypeError('Provide between 1 and 120 consecutive detected frames.');
  return { exercise, frames };
}
