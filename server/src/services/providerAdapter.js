import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';

export const providerRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  context: z.record(z.string().max(80), z.unknown()).optional(),
  analytics: z.record(z.string().max(80), z.unknown()).optional(),
  task: z.enum(['chat', 'report']).default('chat'),
}).strict();

export const providerResponseSchema = z.object({
  answer: z.string().trim().min(1).max(5000),
  suggestions: z.array(z.string().trim().min(1).max(1000)).max(10).default([]),
}).strict();

/** Provider adapters supply a server-side `send(payload, { signal })` implementation. */
export async function requestProvider(adapter, input, { timeoutMs = 8000 } = {}) {
  if (!adapter || typeof adapter.send !== 'function') throw new AppError('AI provider is unavailable.', 503, 'AI_PROVIDER_UNAVAILABLE');
  const payload = providerRequestSchema.parse(input);
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new AppError('AI provider request timed out.', 504, 'AI_PROVIDER_TIMEOUT'));
      }, timeoutMs);
    });
    const raw = await Promise.race([adapter.send(payload, { signal: controller.signal }), timeout]);
    if (raw?.status === 429 || raw?.statusCode === 429) throw new AppError('AI provider is temporarily rate limited.', 503, 'AI_PROVIDER_RATE_LIMITED');
    if (raw?.ok === false) throw new AppError('AI provider returned an unsuccessful response.', 503, 'AI_PROVIDER_ERROR');
    const content = raw?.data ?? raw;
    const parsed = providerResponseSchema.safeParse(content);
    if (!parsed.success) throw new AppError('AI provider returned an invalid response.', 502, 'AI_PROVIDER_INVALID_RESPONSE');
    return parsed.data;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (controller.signal.aborted || error?.name === 'AbortError') throw new AppError('AI provider request timed out.', 504, 'AI_PROVIDER_TIMEOUT');
    throw new AppError('AI provider could not complete the request.', 503, 'AI_PROVIDER_ERROR');
  } finally {
    clearTimeout(timer);
  }
}
