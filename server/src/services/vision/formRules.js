export function evaluateForm(exercise, metrics, finalState, validFrameCount) {
  const issues = [];
  const feedback = [];
  if (!validFrameCount) return { status: 'check-unavailable', issues, feedback: ['No reliable pose frames were available for form checks.'] };
  if (validFrameCount < 2) feedback.push('Send a sequence of frames through one repetition for movement and form checks.');

  if (exercise === 'squat') {
    if (validFrameCount >= 2 && metrics.minPrimary > 100) {
      issues.push({ code: 'squat-depth-not-reached', message: 'The measured knee angle did not reach the configured squat-depth threshold.' });
      feedback.push('Try a comfortable, deeper squat while keeping the full hip, knee, and ankle visible.');
    }
    if (['descending', 'bottom', 'ascending', 'awaiting-start-position'].includes(finalState)) {
      issues.push({ code: 'incomplete-squat-cycle', message: 'The frame sequence ended before returning to the standing start position.' });
      feedback.push('Continue the movement back to standing to complete the repetition.');
    }
  } else if (exercise === 'push-up') {
    if (metrics.minPrimary > 90 && validFrameCount >= 2) {
      issues.push({ code: 'push-up-depth-not-reached', message: 'The measured elbow angle did not reach the configured bottom-position threshold.' });
      feedback.push('Lower through a larger comfortable range while keeping shoulders, elbows, wrists, hips, and ankles visible.');
    }
    if (metrics.minBodyLine < 150) {
      issues.push({ code: 'body-line-deviation', message: 'The 2D shoulder-hip-ankle angle moved outside the configured body-line range.' });
      feedback.push('Keep shoulder, hip, and ankle more aligned in a side view; this 2D check is sensitive to camera placement.');
    }
    if (['descending', 'bottom', 'ascending', 'awaiting-start-position'].includes(finalState)) {
      issues.push({ code: 'incomplete-push-up-cycle', message: 'The frame sequence ended before returning to the up position.' });
      feedback.push('Continue the movement back to the up position to complete the repetition.');
    }
  } else {
    if (metrics.minPrimary > 55 && validFrameCount >= 2) {
      issues.push({ code: 'curl-contraction-not-reached', message: 'The measured elbow angle did not reach the configured contracted-position threshold.' });
      feedback.push('Curl through a larger comfortable range while keeping shoulder, elbow, and wrist visible.');
    }
    if (metrics.maxPrimary < 150 && validFrameCount >= 2) {
      issues.push({ code: 'curl-extension-incomplete', message: 'The measured elbow angle did not return to the configured extended-position threshold.' });
      feedback.push('Return toward the extended start position to complete the repetition.');
    }
    if (['curling', 'contracted', 'returning', 'awaiting-start-position'].includes(finalState)) {
      issues.push({ code: 'incomplete-curl-cycle', message: 'The frame sequence ended before returning to the extended start position.' });
      feedback.push('Continue the return phase before starting another repetition.');
    }
  }
  if (!feedback.length) feedback.push('The configured project checks did not flag a measured form issue. This is not a medical or clinical safety assessment.');
  return { status: issues.length ? 'review-needed' : 'project-checks-passed', issues, feedback };
}
