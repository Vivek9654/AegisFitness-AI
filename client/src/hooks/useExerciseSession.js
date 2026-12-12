import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import { buildExerciseSessionProgressPayload, cancelSession, elapsedSeconds, finishSession, pauseSession, resumeSession, startSession } from '../services/exerciseSession.js';

function tokenSubject(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub ?? 'unknown'; }
  catch { return 'unknown'; }
}

export function useExerciseSession(token, onSaved) {
  const storageKey = useMemo(() => `aegisfit.exercise-session.${tokenSubject(token)}`, [token]);
  const [session, setSession] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (saved?.status === 'saving') saved.status = 'pending-save';
      setSession(saved);
    } catch { setSession(null); }
    const sync = (event) => { if (event.key === storageKey) { try { setSession(event.newValue ? JSON.parse(event.newValue) : null); } catch { setSession(null); } } };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);

  useEffect(() => {
    if (!session || session.status !== 'active') return undefined;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [session?.status]);

  useEffect(() => {
    if (session && ['active', 'paused', 'saving', 'pending-save'].includes(session.status)) {
      const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
      window.addEventListener('beforeunload', warn);
      return () => window.removeEventListener('beforeunload', warn);
    }
    return undefined;
  }, [session?.status]);

  const persist = useCallback((next) => {
    setSession(next);
    if (next) localStorage.setItem(storageKey, JSON.stringify(next));
    else localStorage.removeItem(storageKey);
  }, [storageKey]);

  const start = useCallback(async (exercise, workoutId = null) => {
    if (session && ['active', 'paused', 'saving', 'pending-save'].includes(session.status)) return false;
    const create = async () => {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (stored && ['active', 'paused', 'saving', 'pending-save'].includes(stored.status)) return false;
      persist(startSession(exercise, workoutId));
      return true;
    };
    if (navigator.locks?.request) return navigator.locks.request(storageKey, create);
    return create();
  }, [persist, session, storageKey]);

  const pause = useCallback(() => { if (session?.status === 'active') persist(pauseSession(session)); }, [persist, session]);
  const resume = useCallback(() => { if (session?.status === 'paused') persist(resumeSession(session)); }, [persist, session]);
  const cancel = useCallback(() => {
    if (!session) return;
    const seconds = elapsedSeconds(session);
    if (seconds > 0 && !window.confirm('Discard this exercise session? It will not be saved as completed.')) return;
    persist(cancelSession(session));
  }, [persist, session]);
  const submit = useCallback(async (finished) => {
    persist({ ...finished, status: 'saving' });
    try {
      const record = await api.createProgress(token, buildExerciseSessionProgressPayload(finished));
      persist({ ...finished, status: 'saved', progressId: record.id });
      window.dispatchEvent(new CustomEvent('aegisfit:progress-saved', { detail: { id: record.id } }));
      onSaved?.(record);
      return true;
    } catch {
      persist({ ...finished, status: 'pending-save' });
      return false;
    }
  }, [onSaved, persist, token]);
  const finish = useCallback(() => {
    if (!session || session.status !== 'active' && session.status !== 'paused') return;
    const completed = finishSession(session);
    if (completed.durationSeconds < 1) return;
    void submit(completed);
  }, [session, submit]);
  const retry = useCallback(() => { if (session?.status === 'pending-save') void submit(session); }, [session, submit]);
  const clear = useCallback(() => { if (session?.status === 'saved' || session?.status === 'cancelled') persist(null); }, [persist, session]);

  return { session, elapsed: elapsedSeconds(session, now), start, pause, resume, finish, cancel, retry, clear };
}
