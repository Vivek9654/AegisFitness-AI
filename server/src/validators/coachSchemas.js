import { z } from 'zod';

const textItem = z.object({ label: z.string().min(1).max(120), text: z.string().min(1).max(1000), source: z.string().min(1).max(120) }).strict();
const calculation = z.object({ label: z.string().min(1).max(120), value: z.string().min(1).max(200), method: z.string().min(1).max(500) }).strict();
const suggestion = z.object({ label: z.literal('Suggestion'), text: z.string().min(1).max(1000) }).strict();

export const coachReportSchema = z.object({
  schemaVersion: z.literal(1),
  source: z.literal('local-deterministic'),
  generationSource: z.enum(['local-deterministic', 'groq-assisted']),
  generatedAt: z.string().datetime(),
  fitnessGoal: z.string().nullable(),
  dateRange: z.object({ start: z.string().datetime(), end: z.string().datetime(), timezone: z.literal('UTC') }).strict().nullable(),
  recordedFacts: z.array(textItem).max(100),
  calculations: z.array(calculation).max(200),
  suggestions: z.array(suggestion).max(100),
  aiAnalysis: z.string().max(5000).nullable(),
  aiSuggestions: z.array(z.object({ label: z.literal('AI suggestion'), text: z.string().min(1).max(1000) }).strict()).max(10),
  fitnessContextSummary: z.object({
    assessments: z.number().int().min(0), workoutPlans: z.number().int().min(0), nutritionPlans: z.number().int().min(0),
    progressRecords: z.number().int().min(0), activeRestrictions: z.number().int().min(0),
    dateRange: z.object({ start: z.string().datetime().nullable(), end: z.string().datetime().nullable() }).strict(),
    missingFields: z.array(z.string().min(1).max(100)).max(30),
  }).strict(),
  dataGaps: z.array(z.string().min(1).max(500)).max(100),
  limitations: z.array(z.string().min(1).max(500)).max(100),
}).strict();

export const coachChatResponseSchema = z.object({
  answer: z.string().trim().min(1).max(5000),
  source: z.enum(['local-rule-based', 'provider-generated']),
  provider: z.object({ called: z.boolean(), status: z.string().min(1).max(80), reason: z.string().max(500).optional(), fallback: z.boolean().optional() }).strict(),
  reportVersion: z.literal(1),
  conversationStorage: z.literal('not-stored'),
  safetyNote: z.string().min(1).max(500),
}).strict();

