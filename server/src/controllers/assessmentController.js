import { getAssessment, listAssessments, submitAssessment } from '../services/assessmentService.js';

export async function createAssessment(request, response) {
  const assessment = await submitAssessment(request.auth.userId, request.validated.body);
  response.status(201).json({ data: assessment });
}

export async function getAssessments(request, response) {
  const assessments = await listAssessments(request.auth.userId, request.validated.query.limit);
  response.json({ data: assessments });
}

export async function getAssessmentById(request, response) {
  const assessment = await getAssessment(request.auth.userId, request.validated.params.assessmentId);
  response.json({ data: assessment });
}
