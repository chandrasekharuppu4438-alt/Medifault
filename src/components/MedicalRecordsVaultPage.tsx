import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  FolderLock,
  Search,
  Sparkles,
  Trash2,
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

interface MedicalRecordsVaultPageProps {
  token: string;
  documents: MedicalDocument[];
  onDeleted: (docId: string) => void;
  onNavigate: (page: PageId, options?: { documentId?: string }) => void;
}

export function MedicalRecordsVaultPage({
  token,
  documents,
  onDeleted,
  onNavigate,
}: MedicalRecordsVaultPageProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | DocumentCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<MedicalDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter !== 'All' && doc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.category.toLowerCase().includes(q) ||
        doc.originalFileName.toLowerCase().includes(q) ||
        (doc.notes || '').toLowerCase().includes(q) ||
        doc.reportDate.includes(q)
      );
    });
  }, [documents, categoryFilter, searchQuery]);

  async function handleOpenPreview(doc: MedicalDocument) {
    setError(null);
    setPreviewDoc(doc);
    setPreviewLoading(true);
    try {
      const { url } = await api.fetchDocumentBlobUrl(token, doc.id);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load preview.');
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  }

  function closePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewDoc(null);
  }

  async function handleDownload(doc: MedicalDocument) {
    setError(null);
    try {
      const { url } = await api.fetchDocumentBlobUrl(token, doc.id);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  }

  async function handleDelete(docId: string) {
    setDeletingId(docId);
    setError(null);
    try {
      await api.deleteDocument(token, docId);
      setConfirmDeleteId(null);
      onDeleted(docId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeletingId(null);
    }
  }

  function getRecommendedTool(doc: MedicalDocument): { page: PageId; label: string } {
    if (doc.category === 'Prescriptions') return { page: 'prescription', label: 'OCR Reader' };
    if (doc.category === 'Blood Reports') return { page: 'blood-report', label: 'Lab Analyzer' };
    if (doc.category === 'MRI' || doc.category === 'X-Ray' || doc.category === 'CT Scan') {
      return { page: 'enhancement', label: 'Enhance Scan' };
    }
    return { page: 'prescription', label: 'Analyze' };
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
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Medical Records Vault</h2>
          <p className="text-sm text-[#486581] mt-1">
            Search, filter, preview, download, and manage all uploaded documents securely stored in your patient account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Upload className="h-4 w-4" />
          Upload Record
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Category Filter Controls */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] p-4 space-y-4">
        <div className="relative">
          <Search className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by document title, category, file name, date, or notes..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter by category">
          {(['All', ...DOCUMENT_CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            const count =
              cat === 'All'
                ? documents.length
                : documents.filter((d) => d.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-[#F1F5F9] text-[#334E68] hover:bg-[#E6F6FC] hover:text-[#0B1F3A]'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Vault Records Table */}
      <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FolderLock className="h-10 w-10 text-[#94A3B8] mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#0B1F3A]">
              {documents.length === 0
                ? 'Your Medical Records Vault is empty'
                : 'No records match your current search or filter'}
            </p>
            <p className="text-xs text-[#627D98] mt-1">
              {documents.length === 0
                ? 'Upload prescriptions, blood reports, MRI scans, X-rays, or CT scans to organize them here.'
                : 'Try clearing the search term or choosing All categories.'}
            </p>
            {documents.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="mt-4 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D]"
              >
                Upload First Document
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2EBF3] text-xs font-semibold text-[#486581]">
                  <th className="py-3 px-5">Document</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Report Date</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-sm">
                {filtered.map((doc) => {
                  const tool = getRecommendedTool(doc);
                  const isConfirming = confirmDeleteId === doc.id;
                  return (
                    <tr key={doc.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-start gap-3">
                          <FileText className="h-4 w-4 text-[#0284C7] shrink-0 mt-1" />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0B1F3A] truncate max-w-xs">
                              {doc.title}
                            </p>
                            <p className="text-xs text-[#627D98] truncate max-w-xs">
                              {doc.originalFileName}
                              {doc.notes ? ` · ${doc.notes}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#334E68] whitespace-nowrap">
                        {doc.category}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#486581] whitespace-nowrap">
                        {doc.reportDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#486581] whitespace-nowrap">
                        {formatSize(doc.sizeBytes)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="text-xs text-red-700 font-medium">Delete permanently?</span>
                            <button
                              type="button"
                              disabled={deletingId === doc.id}
                              onClick={() => handleDelete(doc.id)}
                              className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              {deletingId === doc.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded border border-[#CBD5E1] text-xs font-semibold text-[#334E68]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(doc)}
                              title="Preview document"
                              className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] hover:bg-white inline-flex items-center gap-1"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate(tool.page, { documentId: doc.id })}
                              className="px-2.5 py-1.5 rounded-lg bg-[#E6F6FC] text-[#0369A1] text-xs font-semibold hover:bg-[#BAE6FD]/60 inline-flex items-center gap-1"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {tool.label}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownload(doc)}
                              aria-label={`Download ${doc.title}`}
                              className="p-1.5 rounded-lg border border-[#CBD5E1] text-[#334E68] hover:text-[#0B1F3A] hover:bg-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(doc.id)}
                              aria-label={`Delete ${doc.title}`}
                              className="p-1.5 rounded-lg border border-[#CBD5E1] text-[#627D98] hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-[#061326]/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2EBF3] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E2EBF3] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[#0B1F3A] truncate">
                  {previewDoc.title}
                </h3>
                <p className="text-xs text-[#627D98]">
                  {previewDoc.category} · {previewDoc.reportDate} · {previewDoc.originalFileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(previewDoc)}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Close preview"
                  className="p-2 rounded-lg text-[#486581] hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-6 bg-[#F8FAFC] flex items-center justify-center min-h-[360px]">
              {previewLoading ? (
                <p className="text-sm text-[#486581]">Loading document securely...</p>
              ) : previewUrl && previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewUrl}
                  alt={previewDoc.title}
                  className="max-h-[70vh] w-auto object-contain rounded-lg"
                />
              ) : previewUrl && previewDoc.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewUrl}
                  title={previewDoc.title}
                  className="w-full h-[70vh] rounded-lg border border-[#E2EBF3] bg-white"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
