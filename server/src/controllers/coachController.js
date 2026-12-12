import { chatWithCoach, getCoachStatus, getPersonalFitnessReport, revokeCoachConsent, setCoachConsent } from '../services/coachService.js';

export async function postCoachChat(request, response) {
  response.json({ data: await chatWithCoach(request.auth.userId, request.validated.body.message) });
}

export async function getCoachReport(_request, response) {
  response.json({ data: await getPersonalFitnessReport(_request.auth.userId) });
}

export async function getCoachProviderStatus(request, response) {
  response.json({ data: await getCoachStatus(request.auth.userId) });
}

export async function putCoachConsent(request, response) {
  response.json({ data: await setCoachConsent(request.auth.userId, request.validated.body) });
}

export async function deleteCoachConsent(request, response) {
  response.json({ data: await revokeCoachConsent(request.auth.userId) });
}
