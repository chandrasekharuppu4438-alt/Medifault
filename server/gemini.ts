import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  BloodReportAnalysisData,
  PrescriptionAnalysisData,
  ScanAnalysisData,
  TranslationData,
} from '../src/types/index.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add a valid GEMINI_API_KEY in .env or Render Environment.',
    );
  }
  return new GoogleGenAI({ apiKey });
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

function buildFilePart(buffer: Buffer, mimeType: string) {
  return {
    inlineData: {
      data: buffer.toString('base64'),
      mimeType,
    },
  };
}

export async function analyzePrescriptionDocument(
  buffer: Buffer,
  mimeType: string,
  documentTitle: string,
  documentId?: string,
): Promise<PrescriptionAnalysisData> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        buildFilePart(buffer, mimeType),
        'Carefully transcribe this prescription document (handwritten or printed). Extract every legible medication entry with medicineName, dosage, frequency, duration, instructions, confidence (0-100 integer), uncertain (boolean), and uncertaintyNote. ' +
          'Also provide rawExtractedText preserving line structure, plainLanguageSummary (a clear, easy-to-understand summary for the patient explaining what each medicine is for and how to take it in simple words), doctorName, clinicName, prescriptionDate if visible, overallConfidence (0-100), and generalWarnings for any blurry or illegible regions.',
      ],
      config: {
        systemInstruction:
          'You are a careful medical document OCR and handwriting transcription specialist for MediVault AI. ' +
          'Your #1 safety rule: NEVER guess, invent, or hallucinate unreadable medicine names, strengths, dosages, or instructions. ' +
          'If any word, medicine name, or dosage in handwritten or printed text is blurry, cut off, or ambiguous, write "[UNREADABLE - VERIFY WITH PHARMACIST]" or mark the exact uncertain span, set uncertain=true, provide an honest confidence score (0-100), and explain why in uncertaintyNote. ' +
          'Always include a patient-friendly plainLanguageSummary in simple, everyday language.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            doctorName: { type: Type.STRING },
            clinicName: { type: Type.STRING },
            prescriptionDate: { type: Type.STRING },
            rawExtractedText: { type: Type.STRING },
            plainLanguageSummary: { type: Type.STRING },
            overallConfidence: { type: Type.NUMBER },
            generalWarnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            medicines: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  medicineName: { type: Type.STRING },
                  dosage: { type: Type.STRING },
                  frequency: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  instructions: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                  uncertain: { type: Type.BOOLEAN },
                  uncertaintyNote: { type: Type.STRING },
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
          required: [
            'rawExtractedText',
            'plainLanguageSummary',
            'overallConfidence',
            'medicines',
            'generalWarnings',
          ],
        },
      },
    }),
  );

  const rawJson = response.text?.trim();
  if (!rawJson) {
    throw new Error('The AI service returned an empty prescription response. Please try again with a clearer image.');
  }

  const parsed = JSON.parse(rawJson) as {
    doctorName?: string;
    clinicName?: string;
    prescriptionDate?: string;
    rawExtractedText: string;
    plainLanguageSummary?: string;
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
    plainLanguageSummary: parsed.plainLanguageSummary || '',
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

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        buildFilePart(buffer, mimeType),
        'Extract all laboratory tests from this report into structured rows (testName, value, unit, referenceRange, status, simpleExplanation). ' +
          'Also return reportDate, labName, outOfRangeSummary (list of values outside the printed reference ranges and what problem/issue they may indicate in simple words), plainLanguageSummary (patient-friendly non-diagnostic overview in simple understandable text), and questionsForDoctor (3-5 helpful questions to ask their clinician).',
      ],
      config: {
        systemInstruction:
          'You are a patient-education laboratory report extraction assistant for MediVault AI. ' +
          'Extract laboratory test names, measured values, units, reference ranges, and report dates accurately from the provided document. ' +
          'Compare each value strictly against the reference range printed on the report (if present) and classify status as Normal, High, Low, Borderline, or Uncertain. ' +
          'Identify any abnormal or out-of-range findings clearly in outOfRangeSummary and explain what they mean in calm, simple, everyday language. ' +
          'CRITICAL SAFETY RULE: NEVER issue a definitive medical diagnosis or prescribe treatment. If any text is illegible, mark status as Uncertain and never fabricate test values.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reportDate: { type: Type.STRING },
            labName: { type: Type.STRING },
            plainLanguageSummary: { type: Type.STRING },
            outOfRangeSummary: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            questionsForDoctor: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            tests: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  testName: { type: Type.STRING },
                  value: { type: Type.STRING },
                  unit: { type: Type.STRING },
                  referenceRange: { type: Type.STRING },
                  status: {
                    type: Type.STRING,
                    enum: ['Normal', 'High', 'Low', 'Borderline', 'Uncertain'],
                  },
                  simpleExplanation: { type: Type.STRING },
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

  const rawJson = response.text?.trim();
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

export async function analyzeMedicalScanDocument(
  buffer: Buffer,
  mimeType: string,
  documentTitle: string,
  documentId?: string,
): Promise<ScanAnalysisData> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        buildFilePart(buffer, mimeType),
        'Inspect this medical imaging scan (X-Ray, MRI, or CT scan). Identify the scanType (e.g., Chest X-Ray, Brain MRI, Knee X-Ray), list any notable visual findings or potential issues/problems observed (detectedIssues) in simple patient-friendly terms, provide a plainLanguageSummary explaining what is visible on the scan in understandable text, and suggest 3-4 questionsForDoctor.',
      ],
      config: {
        systemInstruction:
          'You are a patient-education medical imaging assistant for MediVault AI. ' +
          'Describe what is visually observable in the X-Ray, MRI, or CT image in calm, plain, easy-to-understand language. ' +
          'Highlight any notable visual anomalies, asymmetries, fractures, opacities, or regions worth reviewing in detectedIssues. ' +
          'CRITICAL SAFETY RULE: State clearly that AI visual screening is not a radiological diagnosis and must be confirmed by a licensed radiologist or physician.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scanType: { type: Type.STRING },
            detectedIssues: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            plainLanguageSummary: { type: Type.STRING },
            questionsForDoctor: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['scanType', 'detectedIssues', 'plainLanguageSummary', 'questionsForDoctor'],
        },
      },
    }),
  );

  const rawJson = response.text?.trim();
  if (!rawJson) {
    throw new Error('The AI service returned an empty scan analysis response. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as {
    scanType?: string;
    detectedIssues?: string[];
    plainLanguageSummary?: string;
    questionsForDoctor?: string[];
  };

  return {
    documentId,
    documentTitle,
    scanType: parsed.scanType || 'Medical Imaging Scan',
    detectedIssues: parsed.detectedIssues ?? [],
    plainLanguageSummary: parsed.plainLanguageSummary || '',
    questionsForDoctor: parsed.questionsForDoctor ?? [],
    disclaimer:
      'AI-assisted visual overview only. This is not a medical diagnosis. Always have a licensed radiologist or physician review the original scan.',
  };
}

export async function translateMedicalText(
  originalText: string,
  targetLanguageName: string,
  targetLanguageCode: string,
  documentTitle?: string,
): Promise<TranslationData> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Target language: ${targetLanguageName} (code: ${targetLanguageCode}).\n\nTranslate the following medical text completely and naturally into ${targetLanguageName}:\n\n${originalText}`,
      config: {
        systemInstruction:
          'You are a specialized clinical medical translator for MediVault AI. ' +
          'Translate the provided medical text and explanations naturally and accurately into the requested target language. ' +
          'MANDATORY CLINICAL PRESERVATION RULES: ' +
          '1. Preserve exact medicine brand/generic names (keep the original Latin/clinical name intact, optionally adding phonetic script in parentheses only if helpful). ' +
          '2. Preserve ALL numbers, dosages, frequencies, measurement units (mg, mcg, mL, IU, g/dL, mmol/L, U/L, %, mmHg), and reference range bounds exactly without rounding or altering them. ' +
          '3. Preserve core clinical biomarker acronyms (e.g., HbA1c, CBC, TSH, LDL, HDL, ALT, AST, MRI, CT). ' +
          '4. Do not invent diagnoses or change medical meaning.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sourceLanguage: { type: Type.STRING },
            translatedText: { type: Type.STRING },
            preservedTerms: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['sourceLanguage', 'translatedText', 'preservedTerms'],
        },
      },
    }),
  );

  const rawJson = response.text?.trim();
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
