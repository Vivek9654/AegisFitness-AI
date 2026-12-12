import { analyzeExercise } from '../services/vision/visionAnalysisService.js';

export async function postVisionAnalysis(request, response) {
  response.json({ data: await analyzeExercise(request.auth.userId, request.validated.body) });
}
