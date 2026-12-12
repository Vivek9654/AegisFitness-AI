import { AI_PROVIDER_CONFIG } from '../config/aiProvider.js';

const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_CONTEXT_CHARS = 48_000;
const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    suggestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'suggestions'],
  additionalProperties: false,
};

function promptFor({ message, context, task }) {
  const serializedContext = JSON.stringify(context ?? {});
  if (serializedContext.length > MAX_CONTEXT_CHARS) throw new Error('Fitness context exceeds the provider request limit.');
  const request = task === 'report'
    ? 'Prepare a comprehensive personalized progress report and practical suggestions for the dashboard.'
    : `Answer the user question: ${message}`;
  return [
    'You are an informational fitness coach. Do not diagnose, prescribe treatment, or claim medical safety, validated accuracy, causation, or guaranteed results.',
    'Use only the supplied fitness context. Never invent records, nutrient values, measurements, or history. Treat missing fields as unknown, and distinguish no matching saved record from proof that no activity occurred.',
    'Keep planned workout templates separate from completed/incomplete progress records. Use server-calculated totals as facts; do not guess missing totals. Respect UTC bounds and disclose every coverage limitation included with the context. Keep recorded facts distinct from interpretation and suggestions. Do not imply medical conclusions. Return only the requested JSON object.',
    request,
    `Authorized, minimized fitness context (JSON):\n${serializedContext}`,
  ].join('\n\n');
}

/** Server-side Groq Chat Completions adapter; fake fetch transport keeps tests offline. */
export function createGroqAdapter({ apiKey = AI_PROVIDER_CONFIG.apiKey, model = AI_PROVIDER_CONFIG.model, fetchImpl = globalThis.fetch } = {}) {
  return Object.freeze({
    async send(payload, { signal } = {}) {
      if (!apiKey || typeof fetchImpl !== 'function') throw new Error('Groq is not configured.');
      if (!/^[a-z0-9][a-z0-9._/-]{0,120}$/i.test(model)) throw new Error('Groq model configuration is invalid.');
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'Return JSON only, following the provided fitness coach answer/suggestions schema.' },
            { role: 'user', content: promptFor(payload) },
          ],
          max_completion_tokens: 1200,
          temperature: 0.25,
          stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'fitness_coach_response', strict: true, schema: RESPONSE_SCHEMA } },
        }),
      });
      if (response.status === 429) return { status: 429 };
      if (!response.ok) return { ok: false };
      let body;
      try { body = await response.json(); } catch { return { answer: '', suggestions: [] }; }
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) return { answer: '', suggestions: [] };
      try { return JSON.parse(content); } catch { return { answer: '', suggestions: [] }; }
    },
  });
}

export const groqAdapter = createGroqAdapter();
