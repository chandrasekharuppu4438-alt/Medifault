import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSearch,
  FileText,
  Globe2,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { getLanguageByCode } from '../data/languages';
import { api } from '../lib/api';
import type {
  AIAnalysisRecord,
  MedicalDocument,
  PrescriptionAnalysisData,
  PrescriptionMedicine,
  TranslationData,
} from '../types';

interface PrescriptionReaderPageProps {
  token: string;
  documents: MedicalDocument[];
  initialDocumentId?: string;
  selectedLanguageCode: string;
  onAnalysisSaved: (record: AIAnalysisRecord) => void;
  onSendToTranslator: (text: string, title: string) => void;
}

export function PrescriptionReaderPage({
  token,
  documents,
  initialDocumentId,
  selectedLanguageCode,
  onAnalysisSaved,
  onSendToTranslator,
}: PrescriptionReaderPageProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocumentId || '');
  const [directFile, setDirectFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [sourceMime, setSourceMime] = useState<string>('');

  const [analysisRecord, setAnalysisRecord] = useState<AIAnalysisRecord | null>(null);
  const [draft, setDraft] = useState<PrescriptionAnalysisData | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const [translating, setTranslating] = useState(false);
  const [translationResult, setTranslationResult] = useState<TranslationData | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeLanguage = getLanguageByCode(selectedLanguageCode);

  // Clean up object URLs on unmount or change
  useEffect(() => {
    return () => {
      if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    };
  }, [sourcePreviewUrl]);

  // Load selected vault document preview automatically
  useEffect(() => {
    if (!selectedDocId) return;
    let cancelled = false;
    const doc = documents.find((d) => d.id === selectedDocId);
    if (!doc) return;

    setDirectFile(null);
    setSourceMime(doc.mimeType);
    api
      .fetchDocumentBlobUrl(token, doc.id)
      .then(({ url }) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        setSourcePreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [selectedDocId, documents, token]);

  function handlePickDirectFile(file: File | null) {
    if (!file) return;
    setError(null);
    setSelectedDocId('');
    setDirectFile(file);
    setSourceMime(file.type);
    const url = URL.createObjectURL(file);
    setSourcePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  }

  async function handleRunOcr() {
    setError(null);
    setStatusMessage(null);
    setTranslationResult(null);

    if (!selectedDocId && !directFile) {
      setError('Select a prescription from your vault or upload a prescription image/PDF first.');
      return;
    }

    setAnalyzing(true);
    try {
      const { analysis } = await api.analyzePrescription(
        token,
        directFile ? { file: directFile } : { documentId: selectedDocId },
      );
      setAnalysisRecord(analysis);
      setDraft(analysis.payload as PrescriptionAnalysisData);
      setIsEditing(false);
      onAnalysisSaved(analysis);
      setStatusMessage('Prescription OCR complete and saved to AI Analysis History.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze prescription.');
    } finally {
      setAnalyzing(false);
    }
  }

  function updateMedicine(index: number, patch: Partial<PrescriptionMedicine>) {
    if (!draft) return;
    const nextMeds = draft.medicines.map((m, idx) => (idx === index ? { ...m, ...patch } : m));
    setDraft({ ...draft, medicines: nextMeds });
  }

  function addMedicineRow() {
    if (!draft) return;
    setDraft({
      ...draft,
      medicines: [
        ...draft.medicines,
        {
          id: `manual-${Date.now()}`,
          medicineName: '',
          dosage: '',
          frequency: '',
          duration: '',
          instructions: '',
          confidence: 100,
          uncertain: false,
        },
      ],
    });
    setIsEditing(true);
  }

  function removeMedicineRow(index: number) {
    if (!draft) return;
    setDraft({
      ...draft,
      medicines: draft.medicines.filter((_, idx) => idx !== index),
    });
  }

  async function handleSaveEdits() {
    if (!analysisRecord || !draft) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const summary = `${draft.medicines.length} medicine(s) · ${draft.overallConfidence}% avg confidence (edited)`;
      const { analysis } = await api.updateAnalysis(token, analysisRecord.id, {
        payload: draft,
        summary,
      });
      setAnalysisRecord(analysis);
      setIsEditing(false);
      onAnalysisSaved(analysis);
      setStatusMessage('Updated prescription details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save edits.');
    } finally {
      setSaving(false);
    }
  }

  function buildPlainTextSummary(data: PrescriptionAnalysisData): string {
    const lines: string[] = [
      `MEDIVAULT AI — DIGITAL PRESCRIPTION TRANSCRIPTION`,
      `Document: ${data.documentTitle}`,
      data.doctorName ? `Clinician: ${data.doctorName}` : '',
      data.clinicName ? `Clinic: ${data.clinicName}` : '',
      data.prescriptionDate ? `Date: ${data.prescriptionDate}` : '',
      `Overall Confidence: ${data.overallConfidence}%`,
      '',
      'EXTRACTED MEDICATIONS:',
      ...data.medicines.map(
        (m, i) =>
          `${i + 1}. ${m.medicineName} | Dosage: ${m.dosage} | Frequency: ${m.frequency} | Duration: ${m.duration} | Instructions: ${m.instructions} (Confidence: ${m.confidence}%${m.uncertain ? ' - UNCERTAIN, VERIFY' : ''})`,
      ),
      '',
      'RAW TRANSCRIBED TEXT:',
      data.rawExtractedText,
      '',
      `SAFETY NOTICE: ${data.disclaimer}`,
    ];
    return lines.filter(Boolean).join('\n');
  }

  async function handleInlineTranslate() {
    if (!draft) return;
    setTranslating(true);
    setError(null);
    try {
      const sourceText = buildPlainTextSummary(draft);
      const { translation, analysis } = await api.translateText(token, {
        text: sourceText,
        targetLanguageCode: activeLanguage.code,
        targetLanguageName: activeLanguage.name,
        documentTitle: draft.documentTitle,
        saveToHistory: true,
      });
      setTranslationResult(translation);
      if (analysis) onAnalysisSaved(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate prescription.');
    } finally {
      setTranslating(false);
    }
  }

  function handleDownload() {
    if (!draft) return;
    const text = translationResult
      ? `${buildPlainTextSummary(draft)}\n\n--- TRANSLATED (${translationResult.targetLanguageName}) ---\n${translationResult.translatedText}`
      : buildPlainTextSummary(draft);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.documentTitle.replace(/[^a-z0-9-_]+/gi, '_')}_prescription.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const prescriptionDocs = documents.filter((d) => d.category === 'Prescriptions');
  const otherDocs = documents.filter((d) => d.category !== 'Prescriptions');

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">AI Prescription Reader</h2>
          <p className="text-sm text-[#486581] mt-1">
            Transcribe handwritten and printed prescriptions with field confidence scores. Unreadable medicine names or dosages are flagged instead of guessed.
          </p>
        </div>
      </div>

      {/* Document Selection & Trigger Bar */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] p-5 flex flex-col lg:flex-row lg:items-end gap-4">
        <div className="flex-1 min-w-0">
          <label htmlFor="rx-vault-select" className="block text-xs font-semibold text-[#486581] mb-1.5">
            Select a Document from Your Vault
          </label>
          <select
            id="rx-vault-select"
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
          >
            <option value="">Choose a stored medical record...</option>
            {prescriptionDocs.length > 0 && (
              <optgroup label="Prescriptions">
                {prescriptionDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.reportDate})
                  </option>
                ))}
              </optgroup>
            )}
            {otherDocs.length > 0 && (
              <optgroup label="Other Vault Documents">
                {otherDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} — {d.category} ({d.reportDate})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            className="hidden"
            onChange={(e) => handlePickDirectFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-[#0284C7]" />
            {directFile ? directFile.name.slice(0, 22) : 'Upload Directly'}
          </button>

          <button
            type="button"
            disabled={analyzing || (!selectedDocId && !directFile)}
            onClick={handleRunOcr}
            className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
            {analyzing ? 'Recognizing Prescription...' : 'Run OCR & Extract'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Side-by-Side Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Original Prescription Image / Document */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2EBF3] flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#0B1F3A]">Original Prescription</h3>
            <span className="text-xs text-[#627D98]">Unmodified source</span>
          </div>
          <div className="p-4 min-h-[380px] flex items-center justify-center bg-[#F8FAFC]">
            {sourcePreviewUrl && sourceMime.startsWith('image/') ? (
              <img
                src={sourcePreviewUrl}
                alt="Original medical prescription"
                className="max-h-[540px] w-full object-contain rounded-lg"
              />
            ) : sourcePreviewUrl && sourceMime === 'application/pdf' ? (
              <iframe
                src={sourcePreviewUrl}
                title="Prescription PDF preview"
                className="w-full h-[520px] rounded-lg border border-[#E2EBF3] bg-white"
              />
            ) : (
              <div className="text-center p-8">
                <FileText className="h-10 w-10 text-[#94A3B8] mx-auto mb-3" />
                <p className="text-sm font-semibold text-[#0B1F3A]">No prescription selected</p>
                <p className="text-xs text-[#627D98] mt-1">
                  Pick a stored prescription above or upload a photo/PDF to inspect original and extracted text side by side.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right: Extracted Structured Data & Controls */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2EBF3] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Extracted Digital Prescription
              </h3>
              {draft && (
                <p className="text-xs text-[#627D98] mt-0.5 font-mono tabular-nums">
                  Overall confidence: {draft.overallConfidence}%
                  {draft.doctorName ? ` · ${draft.doctorName}` : ''}
                  {draft.prescriptionDate ? ` · ${draft.prescriptionDate}` : ''}
                </p>
              )}
            </div>

            {draft && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {isEditing ? 'Done Editing' : 'Edit'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveEdits}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  disabled={translating}
                  onClick={handleInlineTranslate}
                  className="px-3 py-1.5 rounded-lg bg-[#E6F6FC] text-[#0369A1] text-xs font-semibold hover:bg-[#BAE6FD]/60 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe2 className="h-3.5 w-3.5" />}
                  Translate ({activeLanguage.name})
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            )}
          </div>

          {!draft ? (
            <div className="p-12 text-center">
              <FileSearch className="h-10 w-10 text-[#94A3B8] mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#0B1F3A]">Ready for OCR Extraction</p>
              <p className="text-xs text-[#627D98] mt-1 max-w-md mx-auto leading-relaxed">
                Click <span className="font-semibold text-[#0B1F3A]">Run OCR & Extract</span> to recognize medicine names, dosages, frequencies, durations, and patient instructions with per-item confidence scores.
              </p>
            </div>
          ) : (
            <div className="p-5 space-y-6">
              {/* Plain-Language Summary */}
              {draft.plainLanguageSummary && (
                <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-4 space-y-1.5">
                  <p className="text-xs font-bold text-[#0369A1]">
                    Understandable Prescription Summary
                  </p>
                  <p className="text-sm text-[#0B1F3A] leading-relaxed whitespace-pre-wrap">
                    {draft.plainLanguageSummary}
                  </p>
                </div>
              )}

              {/* General Warnings */}
              {draft.generalWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Verification Notices</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
                    {draft.generalWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Medications List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#0B1F3A]">
                    Extracted Medications ({draft.medicines.length})
                  </h4>
                  {isEditing && (
                    <button
                      type="button"
                      onClick={addMedicineRow}
                      className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] inline-flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Medicine
                    </button>
                  )}
                </div>

                {draft.medicines.length === 0 ? (
                  <p className="text-sm text-[#627D98] py-4">
                    No distinct medication entries were clearly legible. Review the raw text below or add entries manually.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E2EBF3] border border-[#E2EBF3] rounded-xl overflow-hidden">
                    {draft.medicines.map((med, idx) => (
                      <div
                        key={med.id}
                        className={`p-4 space-y-3 ${med.uncertain ? 'bg-amber-50/60' : 'bg-white'}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            {isEditing ? (
                              <input
                                type="text"
                                value={med.medicineName}
                                onChange={(e) => updateMedicine(idx, { medicineName: e.target.value })}
                                placeholder="Medicine name"
                                className="w-full px-3 py-1.5 rounded-md border border-[#CBD5E1] text-sm font-semibold text-[#0B1F3A]"
                              />
                            ) : (
                              <p className="text-sm font-bold text-[#0B1F3A]">{med.medicineName}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums">
                            {med.uncertain ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Uncertain · {med.confidence}%
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">
                                Confidence · {med.confidence}%
                              </span>
                            )}
                            {isEditing && (
                              <button
                                type="button"
                                onClick={() => removeMedicineRow(idx)}
                                aria-label="Remove medicine"
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div>
                            <span className="text-[#627D98] block mb-0.5">Dosage</span>
                            {isEditing ? (
                              <input
                                type="text"
                                value={med.dosage}
                                onChange={(e) => updateMedicine(idx, { dosage: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded border border-[#CBD5E1] text-[#0B1F3A] font-mono"
                              />
                            ) : (
                              <span className="font-mono font-medium text-[#0B1F3A]">{med.dosage}</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[#627D98] block mb-0.5">Frequency</span>
                            {isEditing ? (
                              <input
                                type="text"
                                value={med.frequency}
                                onChange={(e) => updateMedicine(idx, { frequency: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded border border-[#CBD5E1] text-[#0B1F3A]"
                              />
                            ) : (
                              <span className="font-medium text-[#0B1F3A]">{med.frequency}</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[#627D98] block mb-0.5">Duration</span>
                            {isEditing ? (
                              <input
                                type="text"
                                value={med.duration}
                                onChange={(e) => updateMedicine(idx, { duration: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded border border-[#CBD5E1] text-[#0B1F3A]"
                              />
                            ) : (
                              <span className="font-medium text-[#0B1F3A]">{med.duration}</span>
                            )}
                          </div>
                        </div>

                        <div className="text-xs">
                          <span className="text-[#627D98] block mb-0.5">Instructions</span>
                          {isEditing ? (
                            <input
                              type="text"
                              value={med.instructions}
                              onChange={(e) => updateMedicine(idx, { instructions: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded border border-[#CBD5E1] text-[#0B1F3A]"
                            />
                          ) : (
                            <span className="text-[#1E3A5F]">{med.instructions}</span>
                          )}
                        </div>

                        {med.uncertain && (
                          <p className="text-xs text-amber-800">
                            {med.uncertaintyNote ||
                              'Marked uncertain due to handwriting or image clarity. Verify directly with your pharmacist or doctor.'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Raw Extracted Text */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h4 className="text-sm font-bold text-[#0B1F3A]">Raw Extracted Text</h4>
                  <button
                    type="button"
                    onClick={() => onSendToTranslator(buildPlainTextSummary(draft), draft.documentTitle)}
                    className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1]"
                  >
                    Open in Multilingual Translator
                  </button>
                </div>
                {isEditing ? (
                  <textarea
                    rows={5}
                    value={draft.rawExtractedText}
                    onChange={(e) => setDraft({ ...draft, rawExtractedText: e.target.value })}
                    className="w-full p-3 rounded-lg border border-[#CBD5E1] font-mono text-xs text-[#0B1F3A]"
                  />
                ) : (
                  <pre className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3] font-mono text-xs text-[#1E3A5F] whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {draft.rawExtractedText || 'No raw text captured.'}
                  </pre>
                )}
              </div>

              {/* Inline Translation Result */}
              {translationResult && (
                <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#0369A1]">
                      Translated Prescription — {translationResult.targetLanguageName}
                    </p>
                    <span className="text-xs text-[#486581]">
                      Medicine names, dosages & units preserved
                    </span>
                  </div>
                  <pre className="text-xs text-[#0B1F3A] whitespace-pre-wrap leading-relaxed font-sans">
                    {translationResult.translatedText}
                  </pre>
                </div>
              )}

              {/* Clinical Safety Disclaimer */}
              <p className="text-xs text-[#627D98] border-t border-[#E2EBF3] pt-4 leading-relaxed">
                {draft.disclaimer}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
