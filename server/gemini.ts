import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  BloodReportAnalysisData,
  PrescriptionAnalysisData,
  TranslationData,
} from '../src/types/index.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI document processing.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = (err as Error)?.message || '';
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

function buildFileContentBlock(buffer: Buffer, mimeType: string) {
  const base64 = buffer.toString('base64');
  if (mimeType === 'application/pdf') {
    return {
      type: 'document' as const,
      mime_type: 'application/pdf' as const,
      data: base64,
    };
  }
  return {
    type: 'image' as const,
    mime_type: mimeType as 'image/jpeg' | 'image/png',
    data: base64,
  };
}

export async function analyzePrescriptionDocument(
  buffer: Buffer,
  mimeType: string,
  documentTitle: string,
  documentId?: string,
): Promise<PrescriptionAnalysisData> {
  const ai = getGeminiClient();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a careful medical document OCR and handwriting transcription specialist for MediVault AI. ' +
        'Your #1 safety rule: NEVER guess, invent, or hallucinate unreadable medicine names, strengths, dosages, or instructions. ' +
        'If any word, medicine name, or dosage in handwritten or printed text is blurry, cut off, or ambiguous, write "[UNREADABLE - VERIFY WITH PHARMACIST]" or mark the exact uncertain span, set uncertain=true, provide an honest confidence score (0-100), and explain why in uncertaintyNote. ' +
        'Do not provide medical diagnoses or alter prescribed dosages.',
      input: [
        buildFileContentBlock(buffer, mimeType),
        {
          type: 'text',
          text:
            'Carefully transcribe this prescription document (handwritten or printed). Extract every legible medication entry with medicineName, dosage, frequency, duration, instructions, confidence (0-100 integer), uncertain (boolean), and uncertaintyNote. ' +
            'Also provide rawExtractedText preserving line structure, doctorName, clinicName, prescriptionDate if visible, overallConfidence (0-100), and generalWarnings for any blurry or illegible regions.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            doctorName: { type: 'string' },
            clinicName: { type: 'string' },
            prescriptionDate: { type: 'string' },
            rawExtractedText: { type: 'string' },
            overallConfidence: { type: 'number' },
            generalWarnings: {
              type: 'array',
              items: { type: 'string' },
            },
            medicines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  medicineName: { type: 'string' },
                  dosage: { type: 'string' },
                  frequency: { type: 'string' },
                  duration: { type: 'string' },
                  instructions: { type: 'string' },
                  confidence: { type: 'number' },
                  uncertain: { type: 'boolean' },
                  uncertaintyNote: { type: 'string' },
                },
                required: [
                  'medicineName',
                  'dosage',
                  'frequency',
                  'duration',
                  'instructions',
                  'confidence',
                  'uncertain',
                ],
              },
            },
          },
          required: ['rawExtractedText', 'overallConfidence', 'medicines', 'generalWarnings'],
        },
      },
    }),
  );

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('The AI service returned an empty prescription response. Please try again with a clearer image.');
  }

  const parsed = JSON.parse(rawJson) as {
    doctorName?: string;
    clinicName?: string;
    prescriptionDate?: string;
    rawExtractedText: string;
    overallConfidence: number;
    generalWarnings?: string[];
    medicines?: Array<{
      medicineName: string;
      dosage: string;
      frequency: string;
      duration: string;
      instructions: string;
      confidence: number;
      uncertain: boolean;
      uncertaintyNote?: string;
    }>;
  };

  return {
    documentId,
    documentTitle,
    doctorName: parsed.doctorName || '',
    clinicName: parsed.clinicName || '',
    prescriptionDate: parsed.prescriptionDate || '',
    rawExtractedText: parsed.rawExtractedText || '',
    overallConfidence: Math.max(0, Math.min(100, Math.round(parsed.overallConfidence ?? 0))),
    medicines: (parsed.medicines ?? []).map((m) => ({
      id: crypto.randomUUID(),
      medicineName: m.medicineName || '[UNREADABLE]',
      dosage: m.dosage || 'Not specified',
      frequency: m.frequency || 'Not specified',
      duration: m.duration || 'Not specified',
      instructions: m.instructions || 'Verify with prescribing clinician',
      confidence: Math.max(0, Math.min(100, Math.round(m.confidence ?? 0))),
      uncertain: Boolean(m.uncertain) || (m.confidence ?? 0) < 75,
      uncertaintyNote: m.uncertaintyNote || '',
    })),
    generalWarnings: parsed.generalWarnings ?? [],
    disclaimer:
      'AI-assisted transcription only. Always verify every medication name, dosage, and instruction against the original prescription with a licensed pharmacist or physician.',
  };
}

export async function analyzeBloodReportDocument(
  buffer: Buffer,
  mimeType: string,
  documentTitle: string,
  documentId?: string,
): Promise<BloodReportAnalysisData> {
  const ai = getGeminiClient();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a patient-education laboratory report extraction assistant for MediVault AI. ' +
        'Extract laboratory test names, measured values, units, reference ranges, and report dates accurately from the provided document. ' +
        'Compare each value strictly against the reference range printed on the report (if present) and classify status as Normal, High, Low, Borderline, or Uncertain. ' +
        'Provide clear, calm, simple-language explanations of what each biomarker measures. ' +
        'CRITICAL SAFETY RULE: NEVER diagnose any disease or prescribe treatment. If any text is illegible, mark status as Uncertain and never fabricate test values.',
      input: [
        buildFileContentBlock(buffer, mimeType),
        {
          type: 'text',
          text:
            'Extract all laboratory tests from this report into structured rows (testName, value, unit, referenceRange, status, simpleExplanation). ' +
            'Also return reportDate, labName, outOfRangeSummary (list of values outside the printed reference ranges), plainLanguageSummary (patient-friendly non-diagnostic overview), and questionsForDoctor (3-5 helpful questions to ask their clinician).',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reportDate: { type: 'string' },
            labName: { type: 'string' },
            plainLanguageSummary: { type: 'string' },
            outOfRangeSummary: {
              type: 'array',
              items: { type: 'string' },
            },
            questionsForDoctor: {
              type: 'array',
              items: { type: 'string' },
            },
            tests: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  testName: { type: 'string' },
                  value: { type: 'string' },
                  unit: { type: 'string' },
                  referenceRange: { type: 'string' },
                  status: {
                    type: 'string',
                    enum: ['Normal', 'High', 'Low', 'Borderline', 'Uncertain'],
                  },
                  simpleExplanation: { type: 'string' },
                },
                required: [
                  'testName',
                  'value',
                  'unit',
                  'referenceRange',
                  'status',
                  'simpleExplanation',
                ],
              },
            },
          },
          required: ['reportDate', 'plainLanguageSummary', 'outOfRangeSummary', 'questionsForDoctor', 'tests'],
        },
      },
    }),
  );

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('The AI service returned an empty lab report response. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as {
    reportDate?: string;
    labName?: string;
    plainLanguageSummary: string;
    outOfRangeSummary?: string[];
    questionsForDoctor?: string[];
    tests?: Array<{
      testName: string;
      value: string;
      unit: string;
      referenceRange: string;
      status: 'Normal' | 'High' | 'Low' | 'Borderline' | 'Uncertain';
      simpleExplanation: string;
    }>;
  };

  const validStatuses = new Set(['Normal', 'High', 'Low', 'Borderline', 'Uncertain']);

  return {
    documentId,
    documentTitle,
    reportDate: parsed.reportDate || 'Not specified',
    labName: parsed.labName || '',
    tests: (parsed.tests ?? []).map((t) => ({
      id: crypto.randomUUID(),
      testName: t.testName || 'Unspecified Test',
      value: t.value || '—',
      unit: t.unit || '',
      referenceRange: t.referenceRange || 'Not listed',
      status: validStatuses.has(t.status) ? t.status : 'Uncertain',
      simpleExplanation: t.simpleExplanation || '',
    })),
    outOfRangeSummary: parsed.outOfRangeSummary ?? [],
    plainLanguageSummary: parsed.plainLanguageSummary || '',
    questionsForDoctor: parsed.questionsForDoctor ?? [],
    disclaimer:
      'For educational and informational use only. MediVault AI does not provide medical diagnoses. Discuss all laboratory values and reference ranges with a qualified healthcare professional.',
  };
}

export async function translateMedicalText(
  originalText: string,
  targetLanguageName: string,
  targetLanguageCode: string,
  documentTitle?: string,
): Promise<TranslationData> {
  const ai = getGeminiClient();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a specialized clinical medical translator for MediVault AI. ' +
        'Translate the provided medical text and explanations naturally and accurately into the requested target language. ' +
        'MANDATORY CLINICAL PRESERVATION RULES: ' +
        '1. Preserve exact medicine brand/generic names (keep the original Latin/clinical name intact, optionally adding phonetic script in parentheses only if helpful). ' +
        '2. Preserve ALL numbers, dosages, frequencies, measurement units (mg, mcg, mL, IU, g/dL, mmol/L, U/L, %, mmHg), and reference range bounds exactly without rounding or altering them. ' +
        '3. Preserve core clinical biomarker acronyms (e.g., HbA1c, CBC, TSH, LDL, HDL, ALT, AST, MRI, CT). ' +
        '4. Do not invent diagnoses or change medical meaning.',
      input: `Target language: ${targetLanguageName} (code: ${targetLanguageCode}).\n\nMedical text to translate:\n${originalText}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            sourceLanguage: { type: 'string' },
            translatedText: { type: 'string' },
            preservedTerms: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['sourceLanguage', 'translatedText', 'preservedTerms'],
        },
      },
    }),
  );

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('The translation service returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as {
    sourceLanguage?: string;
    translatedText: string;
    preservedTerms?: string[];
  };

  return {
    sourceLanguage: parsed.sourceLanguage || 'Detected automatically',
    targetLanguageCode,
    targetLanguageName,
    originalText,
    translatedText: parsed.translatedText || '',
    preservedTerms: parsed.preservedTerms ?? [],
    documentTitle,
  };
}
