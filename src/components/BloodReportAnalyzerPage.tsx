import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Globe2,
  HelpCircle,
  Loader2,
  Upload,
} from 'lucide-react';
import { getLanguageByCode } from '../data/languages';
import { api } from '../lib/api';
import type {
  AIAnalysisRecord,
  BloodReportAnalysisData,
  LabTestRow,
  MedicalDocument,
  TranslationData,
} from '../types';

const LAB_IMAGE = '/src/assets/images/illustration_lab_diagnostics_1798258019982.jpg';

interface BloodReportAnalyzerPageProps {
  token: string;
  documents: MedicalDocument[];
  initialDocumentId?: string;
  selectedLanguageCode: string;
  onAnalysisSaved: (record: AIAnalysisRecord) => void;
  onSendToTranslator: (text: string, title: string) => void;
}

export function BloodReportAnalyzerPage({
  token,
  documents,
  initialDocumentId,
  selectedLanguageCode,
  onAnalysisSaved,
  onSendToTranslator,
}: BloodReportAnalyzerPageProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocumentId || '');
  const [directFile, setDirectFile] = useState<File | null>(null);
  const [analysisData, setAnalysisData] = useState<BloodReportAnalysisData | null>(null);
  const [translationResult, setTranslationResult] = useState<TranslationData | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [labImgLoaded, setLabImgLoaded] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeLanguage = getLanguageByCode(selectedLanguageCode);

  async function handleAnalyze() {
    setError(null);
    setTranslationResult(null);
    if (!selectedDocId && !directFile) {
      setError('Select a laboratory report from your vault or upload a PDF/image report first.');
      return;
    }

    setAnalyzing(true);
    try {
      const { analysis } = await api.analyzeBloodReport(
        token,
        directFile ? { file: directFile } : { documentId: selectedDocId },
      );
      setAnalysisData(analysis.payload as BloodReportAnalysisData);
      onAnalysisSaved(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze laboratory report.');
    } finally {
      setAnalyzing(false);
    }
  }

  function buildReportSummaryText(data: BloodReportAnalysisData): string {
    return [
      `MEDIVAULT AI — BLOOD TEST & LAB REPORT SUMMARY`,
      `Report: ${data.documentTitle}`,
      `Report Date: ${data.reportDate}`,
      data.labName ? `Laboratory: ${data.labName}` : '',
      '',
      'PLAIN-LANGUAGE OVERVIEW:',
      data.plainLanguageSummary,
      '',
      'STRUCTURED TEST VALUES:',
      ...data.tests.map(
        (t) =>
          `- ${t.testName}: ${t.value} ${t.unit} (Reference: ${t.referenceRange}) [${t.status}] — ${t.simpleExplanation}`,
      ),
      '',
      data.outOfRangeSummary.length > 0 ? 'VALUES OUTSIDE PRINTED REFERENCE RANGE:' : '',
      ...data.outOfRangeSummary.map((s) => `* ${s}`),
      '',
      'QUESTIONS TO DISCUSS WITH YOUR DOCTOR:',
      ...data.questionsForDoctor.map((q, i) => `${i + 1}. ${q}`),
      '',
      `IMPORTANT NOTICE: ${data.disclaimer}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function handleTranslateReport() {
    if (!analysisData) return;
    setTranslating(true);
    setError(null);
    try {
      const { translation, analysis } = await api.translateText(token, {
        text: buildReportSummaryText(analysisData),
        targetLanguageCode: activeLanguage.code,
        targetLanguageName: activeLanguage.name,
        documentTitle: analysisData.documentTitle,
        saveToHistory: true,
      });
      setTranslationResult(translation);
      if (analysis) onAnalysisSaved(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate lab report summary.');
    } finally {
      setTranslating(false);
    }
  }

  function handleDownloadCsvAndSummary() {
    if (!analysisData) return;
    const text = translationResult
      ? `${buildReportSummaryText(analysisData)}\n\n--- TRANSLATED (${translationResult.targetLanguageName}) ---\n${translationResult.translatedText}`
      : buildReportSummaryText(analysisData);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysisData.documentTitle.replace(/[^a-z0-9-_]+/gi, '_')}_lab_summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderStatusIndicator(status: LabTestRow['status']) {
    switch (status) {
      case 'High':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap">
            <ArrowUp className="h-3.5 w-3.5" />
            High
          </span>
        );
      case 'Low':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
            <ArrowDown className="h-3.5 w-3.5" />
            Low
          </span>
        );
      case 'Borderline':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
            <AlertCircle className="h-3.5 w-3.5" />
            Borderline
          </span>
        );
      case 'Normal':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
            <CheckCircle2 className="h-3.5 w-3.5" />
            In Range
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#486581] whitespace-nowrap">
            <HelpCircle className="h-3.5 w-3.5" />
            Uncertain
          </span>
        );
    }
  }

  const bloodDocs = documents.filter((d) => d.category === 'Blood Reports');
  const otherDocs = documents.filter((d) => d.category !== 'Blood Reports');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
          Blood Test & Lab Report Analyzer
        </h2>
        <p className="text-sm text-[#486581] mt-1">
          Extract biomarkers, measured values, units, and printed reference ranges into a clear structured table with plain-language explanations.
        </p>
      </div>

      {/* Selector Bar */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] p-5 flex flex-col lg:flex-row lg:items-end gap-4">
        <div className="flex-1 min-w-0">
          <label htmlFor="lab-vault-select" className="block text-xs font-semibold text-[#486581] mb-1.5">
            Select a Blood / Lab Report from Your Vault
          </label>
          <select
            id="lab-vault-select"
            value={selectedDocId}
            onChange={(e) => {
              setSelectedDocId(e.target.value);
              setDirectFile(null);
            }}
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
          >
            <option value="">Choose a stored report...</option>
            {bloodDocs.length > 0 && (
              <optgroup label="Blood Reports">
                {bloodDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.reportDate})
                  </option>
                ))}
              </optgroup>
            )}
            {otherDocs.length > 0 && (
              <optgroup label="Other Documents">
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
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (file) {
                setDirectFile(file);
                setSelectedDocId('');
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-[#0284C7]" />
            {directFile ? directFile.name.slice(0, 22) : 'Upload Lab Report'}
          </button>

          <button
            type="button"
            disabled={analyzing || (!selectedDocId && !directFile)}
            onClick={handleAnalyze}
            className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
            {analyzing ? 'Analyzing Report...' : 'Analyze Blood Report'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Non-Diagnostic Safety Banner */}
      <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-5 py-3.5 text-xs text-[#0B1F3A] leading-relaxed">
        <span className="font-bold">Non-Diagnostic Notice:</span> MediVault AI organizes laboratory values against your report&apos;s printed reference ranges and explains what each test measures in everyday language. It does not diagnose medical conditions or replace clinician evaluation.
      </div>

      {!analysisData ? (
        <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[240px] bg-[#E6F6FC]">
            {labImgLoaded ? (
              <img
                src={LAB_IMAGE}
                alt="Clinical laboratory diagnostic vials and slides"
                referrerPolicy="no-referrer"
                onError={() => setLabImgLoaded(false)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-[#E6F6FC]">
                <Activity className="h-12 w-12 text-[#0284C7]" />
              </div>
            )}
          </div>
          <div className="lg:col-span-7 p-8 flex flex-col justify-center space-y-4">
            <h3 className="font-display text-xl font-bold text-[#0B1F3A]">
              Understand Your Lab Results Clearly
            </h3>
            <p className="text-sm text-[#486581] leading-relaxed">
              Upload a CBC, Lipid Panel, Thyroid Profile (TSH/T3/T4), Liver Function, Kidney Function, or HbA1c laboratory report in PDF or image format.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs text-[#1E3A5F]">
              <p>1. Extracts test names, measured values, units, and dates</p>
              <p>2. Identifies measurements outside printed reference ranges</p>
              <p>3. Translates medical jargon into simple patient explanations</p>
              <p>4. Generates helpful follow-up questions for your doctor</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="bg-white rounded-xl border border-[#E2EBF3] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                  {analysisData.documentTitle}
                </h3>
                <p className="text-xs text-[#627D98] mt-1 font-mono tabular-nums">
                  Report Date: {analysisData.reportDate}
                  {analysisData.labName ? ` · ${analysisData.labName}` : ''} · {analysisData.tests.length}{' '}
                  tests extracted
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={translating}
                  onClick={handleTranslateReport}
                  className="px-3.5 py-2 rounded-lg bg-[#E6F6FC] text-[#0369A1] text-xs font-semibold hover:bg-[#BAE6FD]/60 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe2 className="h-3.5 w-3.5" />}
                  Translate ({activeLanguage.name})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendToTranslator(buildReportSummaryText(analysisData), analysisData.documentTitle)
                  }
                  className="px-3.5 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap"
                >
                  Open in Translator
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsvAndSummary}
                  className="px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Summary
                </button>
              </div>
            </div>

            <p className="text-sm text-[#1E3A5F] leading-relaxed">{analysisData.plainLanguageSummary}</p>

            {analysisData.outOfRangeSummary.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-bold text-amber-900 mb-1.5">
                  Values Outside Report Reference Ranges ({analysisData.outOfRangeSummary.length})
                </p>
                <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
                  {analysisData.outOfRangeSummary.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Structured Clinical Data Table */}
          <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2EBF3]">
              <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                Structured Laboratory Parameters
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2EBF3] text-xs font-semibold text-[#486581]">
                    <th className="py-3 px-5">Test Name</th>
                    <th className="py-3 px-4 text-right">Value</th>
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Reference Range</th>
                    <th className="py-3 px-4">Range Check</th>
                    <th className="py-3 px-5">Simple Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  {analysisData.tests.map((row) => {
                    const flagged = row.status === 'High' || row.status === 'Low' || row.status === 'Borderline';
                    return (
                      <tr
                        key={row.id}
                        className={flagged ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-[#F8FAFC]'}
                      >
                        <td className="py-3.5 px-5 font-semibold text-[#0B1F3A]">{row.testName}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#0B1F3A]">
                          {row.value}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#486581]">{row.unit || '—'}</td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#486581]">
                          {row.referenceRange}
                        </td>
                        <td className="py-3.5 px-4">{renderStatusIndicator(row.status)}</td>
                        <td className="py-3.5 px-5 text-xs text-[#334E68] leading-relaxed max-w-sm">
                          {row.simpleExplanation}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Questions for Doctor */}
          {analysisData.questionsForDoctor.length > 0 && (
            <div className="bg-white rounded-xl border border-[#E2EBF3] p-6">
              <h4 className="font-display text-sm font-bold text-[#0B1F3A] mb-3">
                Helpful Questions to Ask Your Clinician
              </h4>
              <ol className="list-decimal pl-5 space-y-2 text-sm text-[#334E68]">
                {analysisData.questionsForDoctor.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ol>
            </div>
          )}

          {/* Translated View */}
          {translationResult && (
            <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-5 space-y-2">
              <p className="text-xs font-bold text-[#0369A1]">
                Translated Lab Summary — {translationResult.targetLanguageName}
              </p>
              <pre className="text-xs text-[#0B1F3A] whitespace-pre-wrap leading-relaxed font-sans">
                {translationResult.translatedText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
