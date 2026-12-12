import { createInjury, deleteInjury, listInjuries, updateInjury } from '../services/injuryManagementService.js';
import InjuryRule from '../models/InjuryRule.js';

export async function getInjuryRules(_request, response) {
  response.json({ data: await InjuryRule.find({}).select('key displayName bodyPart exclusionTags alternativeExerciseSlugs safetyNote').sort({ displayName: 1 }).lean() });
}

export async function postInjury(request, response) {
  response.status(201).json({ data: await createInjury(request.auth.userId, request.validated.body) });
}

export async function getInjuries(request, response) {
  response.json({ data: await listInjuries(request.auth.userId) });
}

export async function putInjury(request, response) {
  response.json({ data: await updateInjury(request.auth.userId, request.validated.params.id, request.validated.body) });
}

export async function removeInjury(request, response) {
  await deleteInjury(request.auth.userId, request.validated.params.id);
  response.json({ data: { message: 'Injury record deleted.' } });
}
