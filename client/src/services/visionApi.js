import { request } from './api.js';

/** Detect frames locally, then send only landmark coordinates to the authenticated API. */
export async function analyzeVideoFrames({ exercise, frames, token, providerOptions } = {}) {
  if (!token) throw new TypeError('A valid authentication token is required.');
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > 120) throw new TypeError('Provide between 1 and 120 frames.');
  const { buildVisionAnalysisRequest, createPoseDetectionProvider } = await import('./poseDetectionProvider.js');
  const provider = await createPoseDetectionProvider(providerOptions);
  try {
    const detectedFrames = frames.map(({ source, timestampMs }) => provider.detectFrame(source, timestampMs));
    const input = buildVisionAnalysisRequest(exercise, detectedFrames);
    return request('/api/vision/analyze', { method: 'POST', token, body: input });
  } finally {
    provider.close();
  }
}
