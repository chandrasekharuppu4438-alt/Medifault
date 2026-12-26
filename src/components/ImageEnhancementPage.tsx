import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  Download,
  Loader2,
  RotateCcw,
  Save,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import { runMedicalImageEnhancement, type EnhancementOptions } from '../lib/imageEnhancement';
import type { AIAnalysisRecord, EnhancementMetrics, MedicalDocument, ScanAnalysisData } from '../types';

const RADIOLOGY_IMAGE = '/src/assets/images/illustration_radiology_scan_1798258020511.jpg';

interface ImageEnhancementPageProps {
  token: string;
  documents: MedicalDocument[];
  initialDocumentId?: string;
  onAnalysisSaved: (record: AIAnalysisRecord) => void;
}

const DEFAULT_OPTIONS: EnhancementOptions = {
  noiseReduction: 30,
  contrast: 45,
  sharpen: 35,
  brightness: 0,
};

export function ImageEnhancementPage({
  token,
  documents,
  initialDocumentId,
  onAnalysisSaved,
}: ImageEnhancementPageProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocumentId || '');
  const [sourceTitle, setSourceTitle] = useState<string>('');
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<EnhancementMetrics | null>(null);

  const [options, setOptions] = useState<EnhancementOptions>(DEFAULT_OPTIONS);
  const [compareMode, setCompareMode] = useState<'side-by-side' | 'slider'>('side-by-side');
  const [splitPercent, setSplitPercent] = useState<number>(50);

  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analyzingScan, setAnalyzingScan] = useState(false);
  const [scanAnalysis, setScanAnalysis] = useState<ScanAnalysisData | null>(null);
  const [directFile, setDirectFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [heroLoaded, setHeroLoaded] = useState(true);

  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (originalUrl) URL.revokeObjectURL(originalUrl);
    };
  }, [originalUrl]);

  // Load vault image when selectedDocId changes
  useEffect(() => {
    if (!selectedDocId) return;
    let cancelled = false;
    const doc = documents.find((d) => d.id === selectedDocId);
    if (!doc) return;
    if (!doc.mimeType.startsWith('image/')) {
      setError('Image enhancement supports JPG and PNG scan images. Please select an image file rather than a PDF.');
      return;
    }

    setError(null);
    setSavedNotice(null);
    setSourceTitle(doc.title);

    api
      .fetchDocumentBlobUrl(token, doc.id)
      .then(({ url }) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        loadImageForProcessing(url, doc.title);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load scan image.');
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDocId, documents, token]);

  function loadImageForProcessing(objectUrl: string, title: string) {
    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      setOriginalUrl((prev) => {
        if (prev && prev !== objectUrl) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setSourceTitle(title);
      processWithOptions(img, options);
    };
    img.onerror = () => {
      setError('Could not decode this image. Please upload a standard JPG or PNG medical scan.');
    };
    img.src = objectUrl;
  }

  function processWithOptions(img: HTMLImageElement, nextOptions: EnhancementOptions) {
    setProcessing(true);
    setError(null);
    // Defer to next animation frame so spinner renders smoothly on large images
    window.requestAnimationFrame(() => {
      try {
        const result = runMedicalImageEnhancement(img, nextOptions);
        setEnhancedUrl(result.enhancedDataUrl);
        setMetrics(result.metrics);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Image enhancement failed.');
      } finally {
        setProcessing(false);
      }
    });
  }

  function handleOptionChange(patch: Partial<EnhancementOptions>) {
    const next = { ...options, ...patch };
    setOptions(next);
    setSavedNotice(null);
    if (loadedImageRef.current) {
      processWithOptions(loadedImageRef.current, next);
    }
  }

  function applyPreset(preset: EnhancementOptions) {
    setOptions(preset);
    setSavedNotice(null);
    if (loadedImageRef.current) {
      processWithOptions(loadedImageRef.current, preset);
    }
  }

  function handleDirectFile(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a JPG or PNG image file for medical scan enhancement.');
      return;
    }
    setError(null);
    setSavedNotice(null);
    setScanAnalysis(null);
    setSelectedDocId('');
    setDirectFile(file);
    const url = URL.createObjectURL(file);
    loadImageForProcessing(url, file.name.replace(/\.[^.]+$/, ''));
  }

  async function handleIdentifyScanIssues() {
    if (!selectedDocId && !directFile) return;
    setAnalyzingScan(true);
    setError(null);
    try {
      const { scanAnalysis: result } = await api.analyzeScan(
        token,
        directFile ? { file: directFile } : { documentId: selectedDocId },
      );
      setScanAnalysis(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze medical scan.');
    } finally {
      setAnalyzingScan(false);
    }
  }

  async function handleSaveReport() {
    if (!metrics) return;
    setSaving(true);
    setError(null);
    try {
      const { analysis } = await api.saveEnhancementRecord(token, {
        documentId: selectedDocId || undefined,
        documentTitle: sourceTitle || 'Medical Scan',
        metrics,
      });
      onAnalysisSaved(analysis);
      setSavedNotice('Image quality assessment saved to AI Analysis History.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save enhancement report.');
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadEnhanced() {
    if (!enhancedUrl) return;
    const a = document.createElement('a');
    a.href = enhancedUrl;
    a.download = `${(sourceTitle || 'medical_scan').replace(/[^a-z0-9-_]+/gi, '_')}_enhanced.png`;
    a.click();
  }

  const scanImages = documents.filter(
    (d) =>
      d.mimeType.startsWith('image/') &&
      (d.category === 'MRI' || d.category === 'X-Ray' || d.category === 'CT Scan'),
  );
  const otherImages = documents.filter(
    (d) =>
      d.mimeType.startsWith('image/') &&
      d.category !== 'MRI' &&
      d.category !== 'X-Ray' &&
      d.category !== 'CT Scan',
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
          MRI & X-Ray Image Enhancement
        </h2>
        <p className="text-sm text-[#486581] mt-1">
          Non-destructive blur detection, edge-preserving noise reduction, adaptive contrast windowing, and unsharp masking. Your original scan is always preserved untouched.
        </p>
      </div>

      {/* Mandatory Non-Diagnostic Clinical Warning */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950 leading-relaxed">
        <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <p>
          <span className="font-bold">Clinical Safety Disclaimer:</span> Visual enhancement improves display clarity only and <span className="font-semibold">does not guarantee diagnostic accuracy</span>. MediVault AI uses deterministic pixel filtering — it never fabricates missing anatomical structures and must never be treated as a confirmed medical diagnosis. Always provide the unmodified original scan to your radiologist or physician.
        </p>
      </div>

      {/* Scan Selection Bar */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] p-5 flex flex-col lg:flex-row lg:items-end gap-4">
        <div className="flex-1 min-w-0">
          <label htmlFor="scan-vault-select" className="block text-xs font-semibold text-[#486581] mb-1.5">
            Select an Imaging Scan from Your Vault (JPG / PNG)
          </label>
          <select
            id="scan-vault-select"
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
          >
            <option value="">Choose a stored scan image...</option>
            {scanImages.length > 0 && (
              <optgroup label="MRI, X-Ray & CT Scans">
                {scanImages.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} — {d.category} ({d.reportDate})
                  </option>
                ))}
              </optgroup>
            )}
            {otherImages.length > 0 && (
              <optgroup label="Other Uploaded Images">
                {otherImages.map((d) => (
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
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            className="hidden"
            onChange={(e) => handleDirectFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Load Scan Image
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {!originalUrl ? (
        <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[260px] bg-[#0B1F3A]">
            {heroLoaded ? (
              <img
                src={RADIOLOGY_IMAGE}
                alt="Diagnostic radiology viewing workstation"
                referrerPolicy="no-referrer"
                onError={() => setHeroLoaded(false)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-[#0B1F3A]">
                <ScanLine className="h-12 w-12 text-[#7DD3FC]" />
              </div>
            )}
          </div>
          <div className="lg:col-span-7 p-8 flex flex-col justify-center">
            <h3 className="font-display text-xl font-bold text-[#0B1F3A]">
              Deterministic Medical Image Clarity Suite
            </h3>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Comparison Viewport */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2EBF3] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-bold text-[#0B1F3A] truncate max-w-[260px]">
                    {sourceTitle}
                  </span>
                  {processing && <Loader2 className="h-4 w-4 text-[#0284C7] animate-spin" />}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCompareMode('side-by-side')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      compareMode === 'side-by-side'
                        ? 'bg-white text-[#0B1F3A] shadow-xs'
                        : 'text-[#486581] hover:text-[#0B1F3A]'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    Side by Side
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareMode('slider')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      compareMode === 'slider'
                        ? 'bg-white text-[#0B1F3A] shadow-xs'
                        : 'text-[#486581] hover:text-[#0B1F3A]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Split Curtain
                  </button>
                </div>
              </div>

              {compareMode === 'side-by-side' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E2EBF3] bg-[#061326]">
                  <div className="p-4 flex flex-col">
                    <span className="text-xs font-semibold text-slate-300 mb-2">
                      Original Image (Preserved)
                    </span>
                    <div className="flex-1 flex items-center justify-center min-h-[300px]">
                      <img
                        src={originalUrl}
                        alt="Original unmodified medical scan"
                        className="max-h-[420px] w-full object-contain rounded"
                      />
                    </div>
                  </div>
                  <div className="p-4 flex flex-col">
                    <span className="text-xs font-semibold text-[#7DD3FC] mb-2">
                      Enhanced Preview (Visual Clarity)
                    </span>
                    <div className="flex-1 flex items-center justify-center min-h-[300px]">
                      {enhancedUrl && (
                        <img
                          src={enhancedUrl}
                          alt="Enhanced medical scan preview"
                          className="max-h-[420px] w-full object-contain rounded"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-[#061326] space-y-3">
                  <div className="relative w-full max-h-[460px] overflow-hidden rounded-lg select-none flex items-center justify-center bg-black">
                    <img
                      src={enhancedUrl || originalUrl}
                      alt="Enhanced view"
                      className="max-h-[460px] w-full object-contain"
                    />
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                    >
                      <img
                        src={originalUrl}
                        alt="Original view"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#38BDF8] pointer-events-none"
                      style={{ left: `${splitPercent}%` }}
                    />
                    <div className="absolute top-3 left-3 bg-[#061326]/80 text-white text-xs font-semibold px-2.5 py-1 rounded">
                      Original
                    </div>
                    <div className="absolute top-3 right-3 bg-[#0284C7]/90 text-white text-xs font-semibold px-2.5 py-1 rounded">
                      Enhanced
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-300 whitespace-nowrap">Original</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={splitPercent}
                      onChange={(e) => setSplitPercent(Number(e.target.value))}
                      aria-label="Comparison split position"
                      className="flex-1 accent-[#38BDF8]"
                    />
                    <span className="text-xs text-[#7DD3FC] whitespace-nowrap">Enhanced</span>
                  </div>
                </div>
              )}
            </div>

            {/* Image Quality Assessment Metrics */}
            {metrics && (
              <div className="bg-white rounded-xl border border-[#E2EBF3] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Image Quality Assessment
                  </h3>
                  <span className="text-xs font-semibold text-[#0369A1]">
                    Blur Detection: {metrics.blurAssessment}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3]">
                    <p className="text-xs text-[#627D98]">Original Sharpness</p>
                    <p className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums mt-1">
                      {metrics.originalBlurScore}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                    <p className="text-xs text-[#0369A1]">Enhanced Sharpness</p>
                    <p className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums mt-1">
                      {metrics.enhancedBlurScore}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3]">
                    <p className="text-xs text-[#627D98]">RMS Contrast</p>
                    <p className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums mt-1">
                      {metrics.originalContrast} → {metrics.enhancedContrast}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2EBF3]">
                    <p className="text-xs text-[#627D98]">Dynamic Range</p>
                    <p className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums mt-1">
                      {metrics.dynamicRangePercent}%
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#334E68] leading-relaxed">{metrics.qualityVerdict}</p>
              </div>
            )}
          </div>

          {/* Right: Enhancement Controls */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-[#E2EBF3] p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">Enhancement Controls</h3>
              <button
                type="button"
                onClick={() => applyPreset({ noiseReduction: 0, contrast: 0, sharpen: 0, brightness: 0 })}
                className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] inline-flex items-center gap-1"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            {/* Quick Presets */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyPreset({ noiseReduction: 30, contrast: 45, sharpen: 35, brightness: 0 })}
                className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] text-left"
              >
                Balanced Clarity
              </button>
              <button
                type="button"
                onClick={() => applyPreset({ noiseReduction: 20, contrast: 75, sharpen: 45, brightness: 4 })}
                className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] text-left"
              >
                X-Ray Contrast
              </button>
              <button
                type="button"
                onClick={() => applyPreset({ noiseReduction: 60, contrast: 40, sharpen: 20, brightness: 0 })}
                className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] text-left"
              >
                MRI Soft Denoise
              </button>
              <button
                type="button"
                onClick={() => applyPreset({ noiseReduction: 15, contrast: 55, sharpen: 65, brightness: 6 })}
                className="px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] text-left"
              >
                Crisp Edges
              </button>
            </div>

            {/* Sliders */}
            <div className="space-y-4 pt-2 border-t border-[#E2EBF3]">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="ctrl-denoise" className="font-semibold text-[#1E3A5F]">
                    Noise Reduction
                  </label>
                  <span className="font-mono tabular-nums text-[#486581]">{options.noiseReduction}%</span>
                </div>
                <input
                  id="ctrl-denoise"
                  type="range"
                  min={0}
                  max={100}
                  value={options.noiseReduction}
                  onChange={(e) => handleOptionChange({ noiseReduction: Number(e.target.value) })}
                  className="w-full accent-[#0284C7]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="ctrl-contrast" className="font-semibold text-[#1E3A5F]">
                    Contrast Enhancement
                  </label>
                  <span className="font-mono tabular-nums text-[#486581]">{options.contrast}%</span>
                </div>
                <input
                  id="ctrl-contrast"
                  type="range"
                  min={0}
                  max={100}
                  value={options.contrast}
                  onChange={(e) => handleOptionChange({ contrast: Number(e.target.value) })}
                  className="w-full accent-[#0284C7]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="ctrl-sharpen" className="font-semibold text-[#1E3A5F]">
                    Image Sharpening
                  </label>
                  <span className="font-mono tabular-nums text-[#486581]">{options.sharpen}%</span>
                </div>
                <input
                  id="ctrl-sharpen"
                  type="range"
                  min={0}
                  max={100}
                  value={options.sharpen}
                  onChange={(e) => handleOptionChange({ sharpen: Number(e.target.value) })}
                  className="w-full accent-[#0284C7]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="ctrl-brightness" className="font-semibold text-[#1E3A5F]">
                    Brightness Window
                  </label>
                  <span className="font-mono tabular-nums text-[#486581]">
                    {options.brightness > 0 ? `+${options.brightness}` : options.brightness}
                  </span>
                </div>
                <input
                  id="ctrl-brightness"
                  type="range"
                  min={-40}
                  max={40}
                  value={options.brightness}
                  onChange={(e) => handleOptionChange({ brightness: Number(e.target.value) })}
                  className="w-full accent-[#0284C7]"
                />
              </div>
            </div>

            {/* Save & Download Actions */}
            <div className="pt-3 border-t border-[#E2EBF3] space-y-2.5">
              <button
                type="button"
                disabled={analyzingScan || (!selectedDocId && !directFile)}
                onClick={handleIdentifyScanIssues}
                className="w-full py-2.5 px-4 rounded-lg bg-[#0284C7] text-white text-sm font-semibold hover:bg-[#0369A1] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                {analyzingScan ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {analyzingScan ? 'Identifying Scan Issues...' : 'Identify Scan Issues & Explain'}
              </button>
              <button
                type="button"
                disabled={saving || !metrics}
                onClick={handleSaveReport}
                className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving Assessment...' : 'Save Quality Report'}
              </button>
              <button
                type="button"
                disabled={!enhancedUrl}
                onClick={handleDownloadEnhanced}
                className="w-full py-2.5 px-4 rounded-lg border border-[#CBD5E1] bg-white text-[#0B1F3A] text-sm font-semibold hover:bg-[#F0F9FF] hover:border-[#0284C7] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Download className="h-4 w-4 text-[#0284C7]" />
                Download Enhanced PNG
              </button>
            </div>
          </div>

          {/* Below Viewport: AI Scan Problem & Plain-Language Explanation */}
          {scanAnalysis && (
            <div className="lg:col-span-12 bg-white rounded-xl border border-[#E2EBF3] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                    Scan Findings &amp; Understandable Summary — {scanAnalysis.scanType}
                  </h3>
                  <p className="text-xs text-[#627D98] mt-0.5">{scanAnalysis.documentTitle}</p>
                </div>
              </div>

              <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-4 space-y-1.5">
                <p className="text-xs font-bold text-[#0369A1]">Plain-Language Explanation</p>
                <p className="text-sm text-[#0B1F3A] leading-relaxed whitespace-pre-wrap">
                  {scanAnalysis.plainLanguageSummary}
                </p>
              </div>

              {scanAnalysis.detectedIssues.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-amber-900">Identified Issues / Observations</p>
                  <ul className="list-disc pl-5 text-sm text-amber-950 space-y-1">
                    {scanAnalysis.detectedIssues.map((issue, i) => (
                      <li key={i}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              {scanAnalysis.questionsForDoctor.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#0B1F3A]">Questions for Your Doctor / Radiologist</p>
                  <ul className="list-disc pl-5 text-xs text-[#486581] space-y-1">
                    {scanAnalysis.questionsForDoctor.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-xs text-[#627D98] border-t border-[#E2EBF3] pt-3">
                {scanAnalysis.disclaimer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
