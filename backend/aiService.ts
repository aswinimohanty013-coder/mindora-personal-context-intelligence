import { GoogleGenAI, Type } from '@google/genai';
import { queryContextualAI } from '../frontend/lib/contextEngine.ts';
import type {
  ContextualQueryResult,
  IntentionRecord,
  MemoryRecord,
} from '../frontend/types/mindora.ts';

export interface GroundedAiResponse extends ContextualQueryResult {
  provider: 'gemini-2.5-flash' | 'local-context-engine';
}

function getConfiguredGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

export function isGeminiConfigured(): boolean {
  return getConfiguredGeminiKey() !== null;
}

export async function runGroundedContextQuery(
  question: string,
  memories: MemoryRecord[],
  intentions: IntentionRecord[]
): Promise<GroundedAiResponse> {
  // Always compute deterministic retrieval baseline first so citations stay grounded
  const baseline = queryContextualAI(question, memories, intentions);
  const apiKey = getConfiguredGeminiKey();

  if (!apiKey || memories.length === 0) {
    return {
      ...baseline,
      provider: 'local-context-engine',
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const memoryById = new Map(memories.map((m) => [m.id, m]));
    const contextRecords = baseline.citations.length > 0 ? baseline.citations : memories.slice(0, 5);

    const prompt = [
      'You are Mindora Contextual AI. Answer strictly using the user records below.',
      'Never invent facts or citations that do not appear in the records.',
      'Separate directly observed facts (rememberedFacts) from synthesis (inferredObservation) and give one grounded next step.',
      '',
      `Question: ${question}`,
      '',
      'Saved Memories:',
      ...contextRecords.map(
        (m) =>
          `- [${m.id}] (${m.createdAt}, ${m.category}) ${m.content} | Entities: ${m.entities
            .map((e) => e.label)
            .join(', ')}`
      ),
      '',
      'Declared Intentions:',
      ...intentions.slice(0, 8).map(
        (i) =>
          `- [${i.id}] (${i.status}, ${i.targetWindow}) ${i.title} | Actual: ${i.whatActuallyHappened} | Changed: ${i.whatChanged}`
      ),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rememberedFacts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Factual excerpts strictly from the provided memory records.',
            },
            inferredObservation: {
              type: Type.STRING,
              description: 'Thoughtful synthesis explaining patterns or contradictions.',
            },
            suggestedNextStep: {
              type: Type.STRING,
              description: 'One practical, grounded next step.',
            },
            citedIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Exact memory IDs cited from the provided Saved Memories.',
            },
            confidenceNote: {
              type: Type.STRING,
              description: 'Short note stating grounding confidence.',
            },
          },
          required: [
            'rememberedFacts',
            'inferredObservation',
            'suggestedNextStep',
            'citedIds',
            'confidenceNote',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      rememberedFacts?: unknown;
      inferredObservation?: unknown;
      suggestedNextStep?: unknown;
      citedIds?: unknown;
      confidenceNote?: unknown;
    };

    const citedIds = Array.isArray(parsed.citedIds)
      ? parsed.citedIds.filter(
          (id): id is string => typeof id === 'string' && memoryById.has(id)
        )
      : [];

    const verifiedCitations =
      citedIds.length > 0
        ? citedIds.map((id) => memoryById.get(id)!).slice(0, 4)
        : baseline.citations;

    const rememberedFacts = Array.isArray(parsed.rememberedFacts)
      ? parsed.rememberedFacts.filter((f): f is string => typeof f === 'string').slice(0, 5)
      : baseline.rememberedFacts;

    const inferredObservation =
      typeof parsed.inferredObservation === 'string' && parsed.inferredObservation.trim()
        ? parsed.inferredObservation.trim()
        : baseline.inferredObservation;

    const suggestedNextStep =
      typeof parsed.suggestedNextStep === 'string' && parsed.suggestedNextStep.trim()
        ? parsed.suggestedNextStep.trim()
        : baseline.suggestedNextStep;

    const confidenceNote =
      typeof parsed.confidenceNote === 'string' && parsed.confidenceNote.trim()
        ? parsed.confidenceNote.trim()
        : `Gemini synthesis grounded in ${verifiedCitations.length} record(s).`;

    return {
      question: question.trim(),
      rememberedFacts: rememberedFacts.length > 0 ? rememberedFacts : baseline.rememberedFacts,
      inferredObservation,
      suggestedNextStep,
      citations: verifiedCitations,
      confidenceNote,
      provider: 'gemini-2.5-flash',
    };
  } catch {
    return {
      ...baseline,
      provider: 'local-context-engine',
    };
  }
}
