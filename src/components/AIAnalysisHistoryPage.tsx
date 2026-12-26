import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AIAnalysisRecord,
  AIAnalysisType,
  BloodReportAnalysisData,
  ImageEnhancementData,
  PrescriptionAnalysisData,
  TranslationData,
} from '../types';

interface AIAnalysisHistoryPageProps {
  token: string;
  analyses: AIAnalysisRecord[];
  onDeleted: (id: string) => void;
}

const TYPE_LABELS: Record<AIAnalysisType, string> = {
  prescription: 'Prescription OCR',
  'blood-report': 'Blood & Lab Report',
  'image-enhancement': 'Image Enhancement',
  translation: 'Multilingual Translation',
};

export function AIAnalysisHistoryPage({
  token,
  analyses,
  onDeleted,
}: AIAnalysisHistoryPageProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | AIAnalysisType>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(analyses[0]?.id ?? null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analyses.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        TYPE_LABELS[item.type].toLowerCase().includes(q)
      );
    });
  }, [analyses, typeFilter, query]);

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await api.deleteAnalysis(token, id);
      onDeleted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete analysis record.');
    } finally {
      setDeletingId(null);
    }
  }

  function handleDownloadJson(record: AIAnalysisRecord) {
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${record.type}_${record.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderDetails(record: AIAnalysisRecord) {
    if (record.type === 'prescription') {
      const p = record.payload as PrescriptionAnalysisData;
      return (
        <div className="space-y-3 text-xs text-[#1E3A5F]">
          <p className="font-mono tabular-nums text-[#486581]">
            Confidence: {p.overallConfidence}% {p.doctorName ? `· Clinician: ${p.doctorName}` : ''}
          </p>
          {p.medicines.length > 0 && (
            <div className="overflow-x-auto border border-[#E2EBF3] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2EBF3] text-[#486581]">
                    <th className="py-2 px-3">Medicine</th>
                    <th className="py-2 px-3">Dosage</th>
                    <th className="py-2 px-3">Frequency</th>
                    <th className="py-2 px-3">Duration</th>
                    <th className="py-2 px-3 text-right">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {p.medicines.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 px-3 font-semibold text-[#0B1F3A]">{m.medicineName}</td>
                      <td className="py-2 px-3 font-mono">{m.dosage}</td>
                      <td className="py-2 px-3">{m.frequency}</td>
                      <td className="py-2 px-3">{m.duration}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {m.confidence}%{m.uncertain ? ' (Uncertain)' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <pre className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3] font-mono whitespace-pre-wrap">
            {p.rawExtractedText}
          </pre>
        </div>
      );
    }

    if (record.type === 'blood-report') {
      const b = record.payload as BloodReportAnalysisData;
      return (
        <div className="space-y-3 text-xs text-[#1E3A5F]">
          <p className="leading-relaxed">{b.plainLanguageSummary}</p>
          {b.tests.length > 0 && (
            <div className="overflow-x-auto border border-[#E2EBF3] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2EBF3] text-[#486581]">
                    <th className="py-2 px-3">Test</th>
                    <th className="py-2 px-3 text-right">Value</th>
                    <th className="py-2 px-3">Reference</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {b.tests.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 px-3 font-semibold text-[#0B1F3A]">{t.testName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {t.value} {t.unit}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums">{t.referenceRange}</td>
                      <td className="py-2 px-3 font-semibold">{t.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      );
    }

    if (record.type === 'image-enhancement') {
      const e = record.payload as ImageEnhancementData;
      return (
        <div className="space-y-2 text-xs text-[#1E3A5F]">
          <p className="font-mono tabular-nums">
            Blur Assessment: {e.metrics.blurAssessment} · Sharpness: {e.metrics.originalBlurScore} →{' '}
            {e.metrics.enhancedBlurScore} · Contrast: {e.metrics.originalContrast} →{' '}
            {e.metrics.enhancedContrast} · Dynamic Range: {e.metrics.dynamicRangePercent}%
          </p>
          <p className="leading-relaxed">{e.metrics.qualityVerdict}</p>
          <p className="text-[#627D98]">{e.disclaimer}</p>
        </div>
      );
    }

    const tr = record.payload as TranslationData;
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3]">
          <p className="font-semibold text-[#486581] mb-1.5">Original Text</p>
          <p className="whitespace-pre-wrap text-[#0B1F3A] leading-relaxed">{tr.originalText}</p>
        </div>
        <div className="p-3 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
          <p className="font-semibold text-[#0369A1] mb-1.5">
            Translated ({tr.targetLanguageName})
          </p>
          <p className="whitespace-pre-wrap text-[#0B1F3A] leading-relaxed">{tr.translatedText}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">AI Analysis History</h2>
        <p className="text-sm text-[#486581] mt-1">
          Inspect, download, or manage previously processed prescriptions, laboratory analyses, scan quality assessments, and translations.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] p-4 space-y-4">
        <div className="relative">
          <Search className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved AI analyses by document title, type, or summary..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist">
          {(['all', 'prescription', 'blood-report', 'image-enhancement', 'translation'] as const).map(
            (type) => {
              const active = typeFilter === type;
              const label = type === 'all' ? 'All Analyses' : TYPE_LABELS[type];
              const count =
                type === 'all'
                  ? analyses.length
                  : analyses.filter((a) => a.type === type).length;
              return (
                <button
                  key={type}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTypeFilter(type)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-[#F1F5F9] text-[#334E68] hover:bg-[#E6F6FC] hover:text-[#0B1F3A]'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            },
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E2EBF3] p-12 text-center">
          <History className="h-10 w-10 text-[#94A3B8] mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#0B1F3A]">No saved AI analyses found</p>
          <p className="text-xs text-[#627D98] mt-1">
            Run Prescription OCR, Blood Report Analysis, Image Enhancement, or Multilingual Translation to record entries here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOpen = expandedId === item.id;
            return (
              <div key={item.id} className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
                <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : item.id)}
                    className="flex-1 min-w-0 text-left flex items-start gap-3"
                  >
                    <div className="mt-0.5 text-[#0284C7]">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1F3A] truncate">{item.title}</p>
                      <p className="text-xs text-[#627D98] mt-0.5">
                        {TYPE_LABELS[item.type]} <span aria-hidden="true">·</span> {item.summary}{' '}
                        <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadJson(item)}
                      className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="p-1.5 rounded-lg border border-[#CBD5E1] text-[#627D98] hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-[#F1F5F9]">
                    {renderDetails(item)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
