import { getUserProfile, setUserAgeSelection, updateUserProfile } from '../services/profileService.js';

export async function getProfile(request, response) {
  const profile = await getUserProfile(request.auth.userId);
  response.json({ data: profile });
}

export async function updateProfile(request, response) {
  const profile = await updateUserProfile(request.auth.userId, request.validated.body);
  response.json({ data: profile });
}

export async function setAgeSelection(request, response) {
  const profile = await setUserAgeSelection(request.auth.userId, request.validated.body.isAdult);
  response.json({ data: profile });
}
