export type DocumentCategory =
  | 'Prescriptions'
  | 'Blood Reports'
  | 'MRI'
  | 'X-Ray'
  | 'CT Scan'
  | 'Other Documents';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Prescriptions',
  'Blood Reports',
  'MRI',
  'X-Ray',
  'CT Scan',
  'Other Documents',
];

export type PageId =
  | 'dashboard'
  | 'upload'
  | 'prescription'
  | 'blood-report'
  | 'enhancement'
  | 'translation'
  | 'vault'
  | 'history'
  | 'ai-history'
  | 'profile'
  | 'security';

export interface PatientUser {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  address?: string;
  preferredLanguage: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface MedicalDocument {
  id: string;
  userId: string;
  title: string;
  category: DocumentCategory;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  reportDate: string;
  uploadedAt: string;
  notes?: string;
}

export interface PrescriptionMedicine {
  id: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  confidence: number;
  uncertain: boolean;
  uncertaintyNote?: string;
}

export interface PrescriptionAnalysisData {
  documentId?: string;
  documentTitle: string;
  doctorName?: string;
  clinicName?: string;
  prescriptionDate?: string;
  rawExtractedText: string;
  plainLanguageSummary?: string;
  overallConfidence: number;
  medicines: PrescriptionMedicine[];
  generalWarnings: string[];
  disclaimer: string;
}

export interface LabTestRow {
  id: string;
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: 'Normal' | 'High' | 'Low' | 'Borderline' | 'Uncertain';
  simpleExplanation: string;
}

export interface BloodReportAnalysisData {
  documentId?: string;
  documentTitle: string;
  reportDate: string;
  labName?: string;
  patientInfoSummary?: string;
  tests: LabTestRow[];
  outOfRangeSummary: string[];
  plainLanguageSummary: string;
  questionsForDoctor: string[];
  disclaimer: string;
}

export interface EnhancementMetrics {
  originalBlurScore: number;
  enhancedBlurScore: number;
  blurAssessment: 'Sharp' | 'Moderate Blur' | 'Blurry';
  originalContrast: number;
  enhancedContrast: number;
  noiseReductionLevel: number;
  contrastLevel: number;
  sharpenLevel: number;
  brightnessLevel: number;
  dynamicRangePercent: number;
  qualityVerdict: string;
}

export interface ImageEnhancementData {
  documentId?: string;
  documentTitle: string;
  metrics: EnhancementMetrics;
  disclaimer: string;
}

export interface ScanAnalysisData {
  documentId?: string;
  documentTitle: string;
  scanType: string;
  detectedIssues: string[];
  plainLanguageSummary: string;
  questionsForDoctor: string[];
  disclaimer: string;
}

export interface TranslationData {
  sourceLanguage: string;
  targetLanguageCode: string;
  targetLanguageName: string;
  originalText: string;
  translatedText: string;
  preservedTerms: string[];
  documentTitle?: string;
}

export type AIAnalysisType =
  | 'prescription'
  | 'blood-report'
  | 'image-enhancement'
  | 'translation';

export interface AIAnalysisRecord {
  id: string;
  userId: string;
  documentId?: string;
  type: AIAnalysisType;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  payload:
    | PrescriptionAnalysisData
    | BloodReportAnalysisData
    | ImageEnhancementData
    | TranslationData;
}

export interface DashboardStats {
  totalRecords: number;
  prescriptions: number;
  labReports: number;
  imagingScans: number;
  aiAnalyses: number;
}
