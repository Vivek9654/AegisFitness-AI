import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { api, formatApiError } from '../services/api.js';
import { analyzeVideoFrames } from '../services/visionApi.js';
import { Button, Card, Field, Loading, Notice, PageHeader, SelectInput, StatusTag } from '../components/ui.jsx';

const options = [['squat', 'Squat'], ['push-up', 'Push-up'], ['bicep-curl', 'Bicep curl']];
const titleCase = (value) => value ? value.replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—';

export function VisionPage() {
  const { token } = useAuth(); const videoRef = useRef(null); const canvasRef = useRef(null); const streamRef = useRef(null); const framesRef = useRef([]); const timerRef = useRef(null);
  const [exercise, setExercise] = useState('squat'); const [streaming, setStreaming] = useState(false); const [capturing, setCapturing] = useState(false); const [processing, setProcessing] = useState(false); const [framesCount, setFramesCount] = useState(0); const [result, setResult] = useState(null); const [error, setError] = useState(''); const [restrictions, setRestrictions] = useState([]); const [notice, setNotice] = useState('');
  const stopCamera = useCallback(() => { if (timerRef.current) window.clearInterval(timerRef.current); timerRef.current = null; if (streamRef.current) streamRef.current.getTracks().forEach((track) => track.stop()); streamRef.current = null; setStreaming(false); setCapturing(false); }, []);
  useEffect(() => { api.injuries(token).then(setRestrictions).catch(() => setRestrictions([])); return stopCamera; }, [token, stopCamera]);
  useEffect(() => { if (videoRef.current && streamRef.current) { videoRef.current.srcObject = streamRef.current; videoRef.current.play().catch(() => setError('Camera stream could not start playback.')); } }, [streaming]);

  async function requestCamera() {
    setError(''); setNotice('');
    if (!navigator.mediaDevices?.getUserMedia) { setError('Camera access is unavailable in this browser or page context. Use a secure localhost or HTTPS page and a supported browser.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      streamRef.current = stream; setStreaming(true); setNotice('Camera is ready. Video remains in this browser; only pose landmarks are sent for the analysis request.');
    } catch (issue) {
      const denied = issue.name === 'NotAllowedError' || issue.name === 'SecurityError';
      setError(denied ? 'Camera permission was denied. Allow camera access in browser settings, then try again.' : issue.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera could not be started. Check that it is connected and not in use by another app.');
    }
  }

  function takeSnapshot() {
    const video = videoRef.current; const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const context = canvas.getContext('2d', { willReadFrequently: false }); context.drawImage(video, 0, 0, canvas.width, canvas.height);
    framesRef.current.push({ source: canvas.cloneNode ? cloneCanvas(canvas) : canvas, timestampMs: performance.now() });
    setFramesCount(framesRef.current.length);
    if (framesRef.current.length >= 120) stopCapture();
  }

  function cloneCanvas(source) { const copy = document.createElement('canvas'); copy.width = source.width; copy.height = source.height; copy.getContext('2d').drawImage(source, 0, 0); return copy; }
  function startCapture() { if (!streaming || !videoRef.current?.videoWidth) { setError('Wait for the camera picture to appear before starting capture.'); return; } setError(''); setResult(null); framesRef.current = []; setFramesCount(0); setCapturing(true); takeSnapshot(); timerRef.current = window.setInterval(takeSnapshot, 220); }
  async function stopCapture() {
    if (timerRef.current) window.clearInterval(timerRef.current); timerRef.current = null; setCapturing(false);
    const frames = framesRef.current; if (!frames.length) { setError('No camera frames were captured. Start a new capture after the video appears.'); return; }
    setProcessing(true); setError(''); setNotice('Detecting poses locally, then sending only landmark coordinates to the project API…');
    try { setResult(await analyzeVideoFrames({ exercise, frames, token })); setNotice('Analysis complete. Review the pose quality, feedback, and limitations below.'); }
    catch (issue) { setError(formatApiError(issue)); setNotice(''); }
    finally { setProcessing(false); }
  }

  const currentRestrictions = restrictions.filter(({ status }) => status === 'current' || status === 'limitation');
  return <div className="page-stack"><PageHeader eyebrow="Movement feedback prototype" title="Camera form analysis" description="Analyze a short camera sequence for selected movements. Results depend on framing and detected pose landmarks; they are not a medical or validated assessment."/><Notice tone="error">{error}</Notice><Notice>{notice}</Notice>
    <Card className="vision-banner"><div><p className="eyebrow">Supported movements</p><h2>Squat · Push-up · Bicep curl</h2><p>Pose landmarks are calculated in your browser. The API receives the landmarks for rule-based repetition and form checks, not the raw camera video.</p></div><StatusTag tone="warning">Prototype</StatusTag></Card>
    {currentRestrictions.length > 0 && <Notice tone="warning">Your account has active project restrictions for {currentRestrictions.map(({ bodyPart }) => bodyPart).join(', ')}. The backend will check its project-defined movement mapping before analysis. Follow your own professional guidance for real-world activity.</Notice>}
    <div className="vision-layout"><Card className="camera-card"><div className="panel-heading"><div><p className="eyebrow">Camera setup</p><h2>Capture a short sequence</h2></div><StatusTag tone={streaming ? 'accent' : 'neutral'}>{streaming ? 'Camera on' : 'Camera off'}</StatusTag></div><Field label="Select an exercise"><SelectInput value={exercise} onChange={(event) => setExercise(event.target.value)} disabled={capturing || processing}>{options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</SelectInput></Field><div className={`camera-stage ${streaming ? 'camera-stage-live' : ''}`}>{streaming ? <video ref={videoRef} autoPlay playsInline muted aria-label="Camera preview"/> : <div className="camera-placeholder"><span aria-hidden="true">◎</span><strong>Camera preview</strong><small>Your camera stays in this browser.</small></div>}<canvas ref={canvasRef} className="capture-canvas" aria-hidden="true"/></div><div className="camera-controls">{!streaming ? <Button onClick={requestCamera}>Request camera access</Button> : <><Button variant={capturing ? 'danger' : 'primary'} disabled={processing} onClick={capturing ? stopCapture : startCapture}>{capturing ? 'Stop capture & analyze' : 'Start analysis'}</Button><Button variant="secondary" disabled={capturing || processing} onClick={stopCamera}>Stop camera</Button></>}{processing && <span className="inline-loading"><span className="spinner"/> Analyzing…</span>}</div>{capturing && <p className="capture-status" role="status">Capturing locally · {framesCount} frames · press stop to analyze</p>}{!streaming && <p className="field-hint">Camera permission is used only after you choose Request camera access.</p>}</Card>
      <Card className="vision-output"><div className="panel-heading"><div><p className="eyebrow">Latest result</p><h2>Analysis summary</h2></div>{result && <StatusTag tone={result.analysisStatus === 'analyzed' ? 'accent' : 'warning'}>{titleCase(result.analysisStatus)}</StatusTag>}</div>{!result ? processing ? <Loading label="Processing captured frames…"/> : <div className="vision-empty"><div className="rep-counter">—</div><h3>Waiting for an analysis</h3><p>Start the camera, capture a sequence, and stop to view feedback.</p></div> : <><div className="vision-metrics"><div><span>Repetitions</span><strong>{result.repetitionCount ?? 0}</strong></div><div><span>Movement state</span><strong>{titleCase(result.currentMovementState)}</strong></div><div><span>Pose tracking</span><strong>{titleCase(result.poseDetection?.status)}</strong></div><div><span>Frames accepted</span><strong>{result.poseDetection?.validFrameCount ?? 0} / {result.poseDetection?.framesProcessed ?? 0}</strong></div></div><div className="feedback-block"><h3>Form feedback</h3>{result.form?.feedback?.length ? <ul>{result.form.feedback.map((line, index) => <li key={index}>{line}</li>)}</ul> : <p>No form feedback was returned.</p>}{result.form?.issues?.length > 0 && <ul>{result.form.issues.map((line, index) => <li key={`issue-${index}`}>{line}</li>)}</ul>}</div>{result.poseDetection?.invalidReasons?.length > 0 && <div className="feedback-block"><h3>Tracking notes</h3><ul>{result.poseDetection.invalidReasons.map(({ message, count }) => <li key={message}>{message} ({count} frame{count === 1 ? '' : 's'})</li>)}</ul></div>}{result.safetyWarnings?.length > 0 && <div className="feedback-block"><h3>Safety warnings</h3>{result.safetyWarnings.map((warning, index) => <Notice key={index} tone="warning">{warning.message ?? warning.reason}</Notice>)}</div>}<div className="feedback-block"><h3>Limitations</h3><ul>{result.limitations?.map((item, index) => <li key={index}>{item}</li>)}</ul></div></>}</Card></div>
    <Card className="safety-note"><p className="eyebrow">Scope of this prototype</p><h3>Use feedback as a project demonstration</h3><p>Only squat, push-up, and bicep curl are supported. Landmark-based checks can miss movement details, lose tracking, or vary with camera angle, lighting, clothing, and occlusion. The output does not establish proper form or medical safety. Stop if you feel discomfort.</p></Card>
  </div>;
}
