import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe2,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../data/languages';
import { api } from '../lib/api';
import type {
  AIAnalysisRecord,
  BloodReportAnalysisData,
  PrescriptionAnalysisData,
  TranslationData,
} from '../types';

interface MultilingualTranslationPageProps {
  token: string;
  selectedLanguageCode: string;
  onSelectLanguage: (code: string) => void;
  initialText?: string;
  initialTitle?: string;
  analyses: AIAnalysisRecord[];
  onAnalysisSaved: (record: AIAnalysisRecord) => void;
}

export function MultilingualTranslationPage({
  token,
  selectedLanguageCode,
  onSelectLanguage,
  initialText,
  initialTitle,
  analyses,
  onAnalysisSaved,
}: MultilingualTranslationPageProps) {
  const [sourceText, setSourceText] = useState(initialText || '');
  const [docTitle, setDocTitle] = useState(initialTitle || 'Medical Document');
  const [result, setResult] = useState<TranslationData | null>(null);
  const [langQuery, setLangQuery] = useState('');
  const [translating, setTranslating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetLang = getLanguageByCode(selectedLanguageCode);

  useEffect(() => {
    if (initialText) {
      setSourceText(initialText);
      if (initialTitle) setDocTitle(initialTitle);
    }
  }, [initialText, initialTitle]);

  const filteredLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q),
    );
  }, [langQuery]);

  async function runTranslation(langCode: string) {
    const cleanText = sourceText.trim();
    if (!cleanText) {
      setError('Enter or import medical text to translate.');
      return;
    }
    const lang = getLanguageByCode(langCode);
    setError(null);
    setTranslating(true);
    try {
      const { translation, analysis } = await api.translateText(token, {
        text: cleanText,
        targetLanguageCode: lang.code,
        targetLanguageName: lang.name,
        documentTitle: docTitle.trim() || 'Medical Document',
        saveToHistory: true,
      });
      setResult(translation);
      if (analysis) onAnalysisSaved(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  }

  function handleImportFromAnalysis(analysis: AIAnalysisRecord) {
    setDocTitle(analysis.title);
    if (analysis.type === 'prescription') {
      const p = analysis.payload as PrescriptionAnalysisData;
      const lines = [
        `Prescription: ${p.documentTitle}`,
        ...p.medicines.map(
          (m, idx) =>
            `${idx + 1}. ${m.medicineName} — ${m.dosage}, ${m.frequency}, for ${m.duration}. Instructions: ${m.instructions}`,
        ),
        '',
        p.rawExtractedText,
      ];
      setSourceText(lines.join('\n'));
    } else if (analysis.type === 'blood-report') {
      const b = analysis.payload as BloodReportAnalysisData;
      const lines = [
        `Laboratory Report: ${b.documentTitle} (${b.reportDate})`,
        b.plainLanguageSummary,
        '',
        ...b.tests.map(
          (t) => `${t.testName}: ${t.value} ${t.unit} (Reference: ${t.referenceRange}) — ${t.simpleExplanation}`,
        ),
      ];
      setSourceText(lines.join('\n'));
    }
    setResult(null);
  }

  function handleCopy() {
    if (!result) return;
    navigator.clipboard?.writeText(result.translatedText).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  }

  function handleDownload() {
    if (!result) return;
    const content = [
      `MEDIVAULT AI — MULTILINGUAL MEDICAL TRANSLATION`,
      `Document: ${docTitle}`,
      `Target Language: ${result.targetLanguageName} (${result.targetLanguageCode})`,
      '',
      '--- ORIGINAL TEXT ---',
      result.originalText,
      '',
      `--- TRANSLATED TEXT (${result.targetLanguageName}) ---`,
      result.translatedText,
      '',
      result.preservedTerms.length > 0
        ? `Preserved Clinical Terms & Dosages: ${result.preservedTerms.join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medivault_translation_${result.targetLanguageCode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const importableAnalyses = analyses.filter(
    (a) => a.type === 'prescription' || a.type === 'blood-report',
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
          Multilingual Medical Translation
        </h2>
        <p className="text-sm text-[#486581] mt-1">
          Translate extracted prescriptions, doctor notes, and lab explanations into {SUPPORTED_LANGUAGES.length} languages while strictly preserving medicine names, numbers, dosages, units, and clinical terminology.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left & Center: Original vs Translated Workspace */}
        <div className="lg:col-span-8 space-y-5">
          {/* Optional quick import from extracted analyses */}
          {importableAnalyses.length > 0 && (
            <div className="bg-white rounded-xl border border-[#E2EBF3] p-4 flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-[#486581]">Import extracted text:</span>
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = importableAnalyses.find((a) => a.id === e.target.value);
                  if (found) handleImportFromAnalysis(found);
                }}
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs text-[#0B1F3A] bg-white"
              >
                <option value="">Choose a previously analyzed prescription or lab report...</option>
                {importableAnalyses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} ({new Date(item.createdAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Side-by-side Original Text & Translated Text */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Original Text Pane */}
            <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-[#E2EBF3] flex items-center justify-between">
                <span className="font-display text-sm font-bold text-[#0B1F3A]">Original Text</span>
                <span className="text-xs text-[#627D98] font-mono tabular-nums">
                  {sourceText.length} chars
                </span>
              </div>
              <textarea
                rows={13}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste prescription instructions, doctor notes, or laboratory explanations here..."
                className="w-full flex-1 p-4 text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] resize-none focus:outline-none leading-relaxed"
              />
              <div className="p-3 border-t border-[#E2EBF3] bg-[#F8FAFC] flex items-center justify-between gap-2">
                <span className="text-xs text-[#486581]">
                  Target: <strong className="text-[#0B1F3A]">{targetLang.name}</strong> ({targetLang.nativeName})
                </span>
                <button
                  type="button"
                  disabled={translating || !sourceText.trim()}
                  onClick={() => runTranslation(targetLang.code)}
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {translating ? 'Translating...' : `Translate to ${targetLang.name}`}
                </button>
              </div>
            </div>

            {/* Translated Text Pane */}
            <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-[#E2EBF3] flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#0B1F3A]">
                  Translated Text {result ? `(${result.targetLanguageName})` : ''}
                </span>
                {result && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="px-2.5 py-1 rounded border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="px-2.5 py-1 rounded border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                )}
              </div>

              <div
                dir={targetLang.rtl ? 'rtl' : 'ltr'}
                className="flex-1 p-4 min-h-[300px] bg-[#F8FAFC]/60 text-sm text-[#0B1F3A] leading-relaxed whitespace-pre-wrap"
              >
                {translating ? (
                  <div className="h-full flex flex-col items-center justify-center text-[#486581] py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-[#0284C7] mb-2" />
                    <p className="text-xs font-medium">
                      Translating into {targetLang.name} while preserving clinical dosages & units...
                    </p>
                  </div>
                ) : result ? (
                  result.translatedText
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center text-[#627D98] py-16 px-4">
                    <Globe2 className="h-8 w-8 text-[#94A3B8] mb-2" />
                    <p className="text-xs font-semibold text-[#0B1F3A]">
                      Select any language on the right to translate
                    </p>
                    <p className="text-xs mt-1">
                      Medicine names, numeric dosages, and clinical units stay intact across all 54 languages.
                    </p>
                  </div>
                )}
              </div>

              {result && result.preservedTerms.length > 0 && (
                <div className="px-4 py-3 border-t border-[#E2EBF3] bg-[#F0F9FF] text-xs text-[#0B1F3A]">
                  <span className="font-semibold text-[#0369A1]">Preserved medical terms & dosages: </span>
                  <span className="font-mono">{result.preservedTerms.join(' · ')}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right-Side 54-Language Selector Panel */}
        <aside className="lg:col-span-4 bg-white rounded-xl border border-[#E2EBF3] overflow-hidden flex flex-col max-h-[600px]">
          <div className="p-4 border-b border-[#E2EBF3] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Select Language ({SUPPORTED_LANGUAGES.length})
              </h3>
              <span className="text-xs text-[#627D98]">Click to translate</span>
            </div>
            <div className="relative">
              <Search className="h-4 w-4 text-[#627D98] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={langQuery}
                onChange={(e) => setLangQuery(e.target.value)}
                placeholder="Search Telugu, Hindi, Arabic, Japanese..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-xs text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#F1F5F9]">
            {filteredLanguages.map((lang) => {
              const active = lang.code === selectedLanguageCode;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onSelectLanguage(lang.code);
                    if (sourceText.trim()) {
                      runTranslation(lang.code);
                    }
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition-colors ${
                    active ? 'bg-[#E6F6FC]' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B1F3A] truncate">
                      {lang.name}{' '}
                      <span className="font-normal text-[#486581] ml-1">{lang.nativeName}</span>
                    </p>
                    <p className="text-[11px] text-[#627D98]">{lang.region}</p>
                  </div>
                  {active && <Check className="h-4 w-4 text-[#0284C7] shrink-0" />}
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
