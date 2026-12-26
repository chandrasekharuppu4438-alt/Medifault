import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown, BarChart3, Calendar, Clock, FileText, Upload } from 'lucide-react';
import { DOCUMENT_CATEGORIES, type AIAnalysisRecord, type MedicalDocument, type PageId } from '../types';

interface MedicalHistoryPageProps {
  documents: MedicalDocument[];
  analyses: AIAnalysisRecord[];
  onNavigate: (page: PageId, options?: { documentId?: string }) => void;
}

export function MedicalHistoryPage({
  documents,
  analyses,
  onNavigate,
}: MedicalHistoryPageProps) {
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const groupedTimeline = useMemo(() => {
    const sorted = [...documents].sort((a, b) => {
      const timeA = new Date(a.reportDate || a.uploadedAt).getTime();
      const timeB = new Date(b.reportDate || b.uploadedAt).getTime();
      return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
    });

    const groups = new Map<string, MedicalDocument[]>();
    for (const doc of sorted) {
      const dt = new Date(doc.reportDate || doc.uploadedAt);
      const label = Number.isNaN(dt.getTime())
        ? 'Undated Records'
        : dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const list = groups.get(label) ?? [];
      list.push(doc);
      groups.set(label, list);
    }
    return Array.from(groups.entries());
  }, [documents, sortOrder]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Medical History</h2>
          <p className="text-sm text-[#486581] mt-1">
            All uploaded prescriptions, blood test reports, and diagnostic imaging scans arranged in chronological order.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
          className="px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-[#F0F9FF] inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <ArrowUpDown className="h-3.5 w-3.5 text-[#0284C7]" />
          {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
        </button>
      </div>

      {/* Category Breakdown Chart */}
      {documents.length > 0 && (() => {
        const counts = DOCUMENT_CATEGORIES.map((category) => ({
          category,
          count: documents.filter((d) => d.category === category).length,
        }));
        const maxCount = Math.max(1, ...counts.map((c) => c.count));
        const barColors: Record<string, string> = {
          'Prescriptions': 'bg-[#0284C7]',
          'Blood Reports': 'bg-rose-500',
          'MRI': 'bg-indigo-600',
          'X-Ray': 'bg-teal-600',
          'CT Scan': 'bg-amber-500',
          'Other Documents': 'bg-slate-500',
        };
        return (
          <div className="bg-white rounded-xl border border-[#E2EBF3] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#0284C7]" />
                <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                  Medical Records Summary Chart
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#627D98]">
                Total: {documents.length}
              </span>
            </div>
            <div className="space-y-2.5">
              {counts.map(({ category, count }) => (
                <div key={category} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <span className="col-span-4 sm:col-span-3 font-medium text-[#1E3A5F] truncate">
                    {category}
                  </span>
                  <div className="col-span-6 sm:col-span-8 h-3 rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColors[category] || 'bg-[#0284C7]'}`}
                      style={{ width: `${count === 0 ? 0 : Math.max(6, Math.round((count / maxCount) * 100))}%` }}
                    />
                  </div>
                  <span className="col-span-2 sm:col-span-1 text-right font-mono font-bold tabular-nums text-[#0B1F3A]">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {documents.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E2EBF3] p-12 text-center">
          <Clock className="h-10 w-10 text-[#94A3B8] mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#0B1F3A]">Your medical timeline has no entries yet</p>
          <p className="text-xs text-[#627D98] mt-1 max-w-md mx-auto">
            Every document you upload automatically appears in your chronological patient health history.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="mt-4 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] inline-flex items-center gap-1.5"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Document
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedTimeline.map(([monthLabel, docs]) => (
            <section key={monthLabel} className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
                <Calendar className="h-4 w-4 text-[#0284C7]" />
                <h3>{monthLabel}</h3>
                <span className="text-xs font-normal text-[#627D98] font-mono tabular-nums">
                  ({docs.length} record{docs.length === 1 ? '' : 's'})
                </span>
              </div>

              <div className="bg-white rounded-xl border border-[#E2EBF3] divide-y divide-[#F1F5F9]">
                {docs.map((doc) => {
                  const linkedCount = analyses.filter((a) => a.documentId === doc.id).length;
                  const targetPage: PageId =
                    doc.category === 'Prescriptions'
                      ? 'prescription'
                      : doc.category === 'Blood Reports'
                        ? 'blood-report'
                        : doc.category === 'MRI' || doc.category === 'X-Ray' || doc.category === 'CT Scan'
                          ? 'enhancement'
                          : 'vault';

                  return (
                    <div
                      key={doc.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-24 shrink-0 font-mono text-xs font-semibold text-[#0369A1] tabular-nums pt-0.5">
                          {doc.reportDate}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-[#627D98] shrink-0" />
                            <p className="text-sm font-bold text-[#0B1F3A] truncate">{doc.title}</p>
                          </div>
                          <p className="text-xs text-[#486581] mt-1">
                            {doc.category} <span aria-hidden="true">·</span> {doc.originalFileName}
                            {linkedCount > 0 ? (
                              <>
                                {' '}
                                <span aria-hidden="true">·</span>{' '}
                                <span className="text-[#0369A1] font-semibold">
                                  {linkedCount} AI analys{linkedCount === 1 ? 'is' : 'es'}
                                </span>
                              </>
                            ) : null}
                          </p>
                          {doc.notes && (
                            <p className="text-xs text-[#627D98] mt-1.5 leading-relaxed">{doc.notes}</p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onNavigate(targetPage, { documentId: doc.id })}
                        className="px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1F3A] hover:border-[#0284C7] hover:bg-[#F0F9FF] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center shrink-0"
                      >
                        Open Workspace
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
