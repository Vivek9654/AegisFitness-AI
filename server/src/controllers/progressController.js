import { createProgress, deleteProgress, getProgress, listProgress, updateProgress } from '../services/progressService.js';

export async function postProgress(request, response) { response.status(201).json({ data: await createProgress(request.auth.userId, request.validated.body) }); }
export async function getProgressHistory(request, response) { response.json({ data: await listProgress(request.auth.userId, request.validated.query) }); }
export async function getProgressRecord(request, response) { response.json({ data: await getProgress(request.auth.userId, request.validated.params.progressId) }); }
export async function putProgress(request, response) { response.json({ data: await updateProgress(request.auth.userId, request.validated.params.progressId, request.validated.body) }); }
export async function removeProgress(request, response) { response.json({ data: await deleteProgress(request.auth.userId, request.validated.params.progressId) }); }
