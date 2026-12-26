import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type MedicalDocument,
  type PageId,
} from '../types';

interface DocumentUploadPageProps {
  token: string;
  initialOpenCamera?: boolean;
  onUploaded: (doc: MedicalDocument) => void;
  onNavigate: (page: PageId, options?: { documentId?: string }) => void;
}

const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

export function DocumentUploadPage({
  token,
  initialOpenCamera,
  onUploaded,
  onNavigate,
}: DocumentUploadPageProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [category, setCategory] = useState<DocumentCategory>('Prescriptions');
  const [title, setTitle] = useState('');
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<MedicalDocument | null>(null);

  const browseInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (initialOpenCamera) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpenCamera]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setCameraError(null);
    setError(null);
    setUploadedDoc(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera preview is not supported in this browser. Opening device camera picker instead.');
      cameraFallbackInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError(
        'Camera permission was denied or no camera was detected. You can still capture or select an image using your device picker.',
      );
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const file = new File([blob], `camera-capture-${stamp}.jpg`, { type: 'image/jpeg' });
        handleSelectFile(file);
        stopCamera();
      },
      'image/jpeg',
      0.92,
    );
  }

  function handleSelectFile(file: File | null) {
    setError(null);
    setUploadedDoc(null);
    if (!file) return;

    if (!ACCEPTED_TYPES.includes(file.type.toLowerCase())) {
      setError('Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG document.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('File is larger than the 15 MB limit.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  }

  function handleClearSelection() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose or capture a medical document first.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const { document } = await api.uploadDocument(token, {
        file: selectedFile,
        title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
        category,
        reportDate,
        notes: notes.trim(),
      });
      setUploadedDoc(document);
      onUploaded(document);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Upload Medical Document</h2>
          <p className="text-sm text-[#486581] mt-1">
            Add prescriptions, blood test reports, MRI scans, X-rays, or CT scans in PDF, JPG, JPEG, or PNG format (up to 15 MB).
          </p>
        </div>
      </div>

      {/* Hidden inputs for Browse, Gallery, and Mobile Camera Fallback */}
      <input
        ref={browseInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
      />
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
      />

      {uploadedDoc && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-emerald-950">
                Document securely stored in your vault
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                {uploadedDoc.title} · {uploadedDoc.category} · {uploadedDoc.reportDate}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {uploadedDoc.category === 'Prescriptions' && (
              <button
                type="button"
                onClick={() => onNavigate('prescription', { documentId: uploadedDoc.id })}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Analyze Prescription
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            {uploadedDoc.category === 'Blood Reports' && (
              <button
                type="button"
                onClick={() => onNavigate('blood-report', { documentId: uploadedDoc.id })}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Analyze Blood Report
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            {(uploadedDoc.category === 'MRI' ||
              uploadedDoc.category === 'X-Ray' ||
              uploadedDoc.category === 'CT Scan') && (
              <button
                type="button"
                onClick={() => onNavigate('enhancement', { documentId: uploadedDoc.id })}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Enhance Scan Image
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                handleClearSelection();
                setTitle('');
                setNotes('');
                setUploadedDoc(null);
              }}
              className="px-3.5 py-2 rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap"
            >
              Upload Another
            </button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {cameraError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-center justify-between gap-4">
          <span>{cameraError}</span>
          <button
            type="button"
            onClick={() => cameraFallbackInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Use Device Camera Picker
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Capture / Dropzone Column */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#E2EBF3] p-6 space-y-5">
          {/* Action Buttons Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                browseInputRef.current?.click();
              }}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors whitespace-nowrap"
            >
              <FolderOpen className="h-4 w-4 text-[#0284C7]" />
              Browse Files
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                galleryInputRef.current?.click();
              }}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors whitespace-nowrap"
            >
              <ImageIcon className="h-4 w-4 text-[#0284C7]" />
              Open Device Gallery
            </button>
            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : startCamera())}
              className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                cameraActive
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
              }`}
            >
              <Camera className="h-4 w-4" />
              {cameraActive ? 'Close Camera' : 'Take a Picture'}
            </button>
          </div>

          {/* Live Camera Viewfinder */}
          {cameraActive && (
            <div className="rounded-xl overflow-hidden bg-[#061326] border border-[#122B4D]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[420px] object-contain bg-black"
              />
              <div className="p-4 flex items-center justify-between gap-3 bg-[#0B1F3A]">
                <p className="text-xs text-slate-300">
                  Hold document flat under even lighting so handwritten text and numbers stay crisp.
                </p>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="px-5 py-2.5 rounded-lg bg-[#E6F6FC] text-[#0B1F3A] text-sm font-bold hover:bg-white transition-colors whitespace-nowrap shrink-0"
                >
                  Capture Photo
                </button>
              </div>
            </div>
          )}

          {/* Drag & Drop or Preview Surface */}
          {!cameraActive && !selectedFile && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] ?? null;
                handleSelectFile(dropped);
              }}
              onClick={() => browseInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                dragActive
                  ? 'border-[#0284C7] bg-[#F0F9FF]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#0284C7]/60'
              }`}
            >
              <div className="h-12 w-12 rounded-xl bg-[#E6F6FC] text-[#0284C7] flex items-center justify-center mx-auto mb-4">
                <Upload className="h-6 w-6" />
              </div>
              <p className="text-base font-semibold text-[#0B1F3A]">
                Drop your medical file here or click to browse
              </p>
              <p className="text-xs text-[#627D98] mt-1.5">
                Supported formats: PDF, JPG, JPEG, PNG · Maximum size 15 MB
              </p>
            </div>
          )}

          {/* Image / PDF Preview */}
          {!cameraActive && selectedFile && (
            <div className="rounded-xl border border-[#E2EBF3] overflow-hidden bg-[#F8FAFC]">
              <div className="px-4 py-3 bg-white border-b border-[#E2EBF3] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B1F3A] truncate">{selectedFile.name}</p>
                  <p className="text-xs text-[#627D98] font-mono tabular-nums">
                    {selectedFile.type} · {formatSize(selectedFile.size)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      handleClearSelection();
                      startCamera();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retake Picture
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    aria-label="Remove selected file"
                    className="p-1.5 rounded-lg text-[#627D98] hover:text-red-600 hover:bg-red-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {previewUrl ? (
                <div className="p-4 flex items-center justify-center bg-[#0B1F3A]/5">
                  <img
                    src={previewUrl}
                    alt="Selected medical document preview"
                    className="max-h-[420px] w-auto rounded-lg object-contain shadow-xs"
                  />
                </div>
              ) : (
                <div className="p-10 text-center">
                  <FileText className="h-12 w-12 text-[#0284C7] mx-auto mb-3" />
                  <p className="text-sm font-semibold text-[#0B1F3A]">PDF Document Ready for Upload</p>
                  <p className="text-xs text-[#627D98] mt-1">
                    Multi-page PDF prescriptions and lab reports are supported for vault storage and AI analysis.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Metadata & Submit Form */}
        <form
          onSubmit={handleUpload}
          className="lg:col-span-5 bg-white rounded-xl border border-[#E2EBF3] p-6 space-y-5"
        >
          <h3 className="font-display text-base font-bold text-[#0B1F3A]">Document Details</h3>

          <div>
            <label htmlFor="doc-category" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Document Category
            </label>
            <div className="grid grid-cols-2 gap-2">
              {DOCUMENT_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold text-left border transition-colors ${
                      active
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-[#334E68] border-[#CBD5E1] hover:border-[#0284C7]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="doc-title" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Document Title
            </label>
            <input
              id="doc-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Cardiology Follow-up Prescription"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label htmlFor="doc-date" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Report / Visit Date
            </label>
            <input
              id="doc-date"
              type="date"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label htmlFor="doc-notes" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Optional Patient Notes
            </label>
            <textarea
              id="doc-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Clinic name, doctor specialty, or follow-up reminder..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
            />
          </div>

          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="w-full py-3 px-4 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
          >
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading Document...' : 'Upload Document'}
          </button>
        </form>
      </div>
    </div>
  );
}
