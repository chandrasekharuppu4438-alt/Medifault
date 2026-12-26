import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Camera,
  Clock,
  FileSearch,
  FileText,
  ScanLine,
  Upload,
} from 'lucide-react';
import type {
  AIAnalysisRecord,
  DashboardStats,
  MedicalDocument,
  PageId,
  PatientUser,
} from '../types';

const BANNER_IMAGE = '/src/assets/images/dashboard_banner_clinical_1798258018845.jpg';

interface DashboardPageProps {
  user: PatientUser;
  stats: DashboardStats;
  recentDocuments: MedicalDocument[];
  recentAnalyses: AIAnalysisRecord[];
  loading: boolean;
  onNavigate: (page: PageId, options?: { openCamera?: boolean; documentId?: string }) => void;
}

export function DashboardPage({
  user,
  stats,
  recentDocuments,
  recentAnalyses,
  loading,
  onNavigate,
}: DashboardPageProps) {
  const [bannerLoaded, setBannerLoaded] = useState(true);

  const statItems = [
    { label: 'Total Medical Records', value: stats.totalRecords, target: 'vault' as PageId },
    { label: 'Prescriptions', value: stats.prescriptions, target: 'prescription' as PageId },
    { label: 'Laboratory Reports', value: stats.labReports, target: 'blood-report' as PageId },
    { label: 'MRI & X-Ray Scans', value: stats.imagingScans, target: 'enhancement' as PageId },
    { label: 'AI Analyses', value: stats.aiAnalyses, target: 'ai-history' as PageId },
  ];

  const mainActions: Array<{
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
    primary?: boolean;
  }> = [
    {
      title: 'Upload a Medical Report',
      description: 'Store PDF, JPG, or PNG prescriptions, blood tests, and imaging scans.',
      icon: Upload,
      action: () => onNavigate('upload'),
      primary: true,
    },
    {
      title: 'Take a Picture',
      description: 'Use your device camera to capture paper prescriptions or lab sheets.',
      icon: Camera,
      action: () => onNavigate('upload', { openCamera: true }),
    },
    {
      title: 'Analyze Prescription',
      description: 'OCR handwritten or printed prescriptions with confidence scores.',
      icon: FileSearch,
      action: () => onNavigate('prescription'),
    },
    {
      title: 'Analyze Blood Report',
      description: 'Structure lab panels and view simple-language biomarker explanations.',
      icon: Activity,
      action: () => onNavigate('blood-report'),
    },
    {
      title: 'Enhance Medical Image',
      description: 'Run blur detection, denoising, and contrast clarity on MRI/X-Ray scans.',
      icon: ScanLine,
      action: () => onNavigate('enhancement'),
    },
    {
      title: 'View Medical History',
      description: 'Browse all uploaded clinical records in chronological timeline order.',
      icon: Clock,
      action: () => onNavigate('history'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-[#122B4D]/20 bg-[#0B1F3A] text-white">
        {bannerLoaded ? (
          <img
            src={BANNER_IMAGE}
            alt="Clinical glass background"
            referrerPolicy="no-referrer"
            onError={() => setBannerLoaded(false)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1F3A]/95 via-[#0B1F3A]/80 to-[#0369A1]/45" />

        <div className="relative z-10 p-6 sm:p-10 flex flex-col md:flex-row md:items-end md:justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#7DD3FC] mb-2">
              Patient Health Portal · Private Vault Active
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Welcome to MediVault AI, {user.fullName}
            </h2>
            <p className="text-sm sm:text-base text-slate-200 mt-2 leading-relaxed">
              Upload new medical records, transcribe handwritten prescriptions, understand blood tests in simple language, or translate clinical documents into 54 languages.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="px-5 py-2.5 rounded-lg bg-[#E6F6FC] text-[#0B1F3A] text-sm font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <Upload className="h-4 w-4 text-[#0284C7]" />
              Upload Record
            </button>
          </div>
        </div>
      </section>

      {/* 5-Column Dashboard Statistics */}
      <section aria-label="Medical record statistics">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {statItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="text-left bg-white rounded-xl border border-[#E2EBF3] p-5 hover:border-[#0284C7]/60 transition-colors group"
            >
              <p className="text-xs font-medium text-[#486581] truncate">{item.label}</p>
              <p className="mt-3 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums group-hover:text-[#0284C7] transition-colors">
                {loading ? '—' : item.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Main Clinical Actions Grid */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-lg font-bold text-[#0B1F3A]">Quick Actions</h3>
          <span className="text-xs text-[#627D98]">Select a clinical workflow</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {mainActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={item.action}
                className={`text-left rounded-xl p-5 border transition-all flex flex-col justify-between gap-4 ${
                  item.primary
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] hover:bg-[#122B4D]'
                    : 'bg-white text-[#0B1F3A] border-[#E2EBF3] hover:border-[#0284C7]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${
                      item.primary ? 'bg-white/15 text-[#7DD3FC]' : 'bg-[#E6F6FC] text-[#0284C7]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <ArrowRight
                    className={`h-4 w-4 mt-1 shrink-0 ${
                      item.primary ? 'text-[#7DD3FC]' : 'text-[#627D98]'
                    }`}
                  />
                </div>
                <div>
                  <h4
                    className={`font-display text-base font-semibold ${
                      item.primary ? 'text-white' : 'text-[#0B1F3A]'
                    }`}
                  >
                    {item.title}
                  </h4>
                  <p
                    className={`text-xs mt-1 leading-relaxed ${
                      item.primary ? 'text-slate-200' : 'text-[#486581]'
                    }`}
                  >
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-Column Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Documents */}
        <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2EBF3] flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Recent Medical Records</h3>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] whitespace-nowrap"
            >
              View All Vault
            </button>
          </div>
          {recentDocuments.length === 0 ? (
            <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
              <FileText className="h-8 w-8 text-[#94A3B8] mb-3" />
              <p className="text-sm font-semibold text-[#0B1F3A]">No medical documents uploaded yet</p>
              <p className="text-xs text-[#627D98] mt-1 max-w-xs">
                Upload your first prescription, blood report, or scan to build your organized digital vault.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="mt-4 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D]"
              >
                Upload First Document
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {recentDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B1F3A] truncate">{doc.title}</p>
                    <p className="text-xs text-[#627D98] mt-0.5">
                      {doc.category} <span aria-hidden="true">·</span>{' '}
                      <span className="font-mono tabular-nums">{doc.reportDate}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        doc.category === 'Prescriptions'
                          ? 'prescription'
                          : doc.category === 'Blood Reports'
                            ? 'blood-report'
                            : doc.category === 'MRI' || doc.category === 'X-Ray' || doc.category === 'CT Scan'
                              ? 'enhancement'
                              : 'vault',
                        { documentId: doc.id },
                      )
                    }
                    className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] whitespace-nowrap shrink-0"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent AI Analyses */}
        <div className="bg-white rounded-xl border border-[#E2EBF3] overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2EBF3] flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Recent AI Analyses</h3>
            <button
              type="button"
              onClick={() => onNavigate('ai-history')}
              className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] whitespace-nowrap"
            >
              View History
            </button>
          </div>
          {recentAnalyses.length === 0 ? (
            <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
              <Activity className="h-8 w-8 text-[#94A3B8] mb-3" />
              <p className="text-sm font-semibold text-[#0B1F3A]">No AI analyses yet</p>
              <p className="text-xs text-[#627D98] mt-1 max-w-xs">
                Processed prescriptions, laboratory breakdowns, image enhancements, and translations appear here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('prescription')}
                className="mt-4 px-4 py-2 rounded-lg border border-[#CBD5E1] text-[#0B1F3A] text-xs font-semibold hover:bg-[#F0F9FF]"
              >
                Open Prescription Reader
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {recentAnalyses.map((item) => (
                <div
                  key={item.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B1F3A] truncate">{item.title}</p>
                    <p className="text-xs text-[#627D98] mt-0.5 truncate">
                      {item.summary} <span aria-hidden="true">·</span>{' '}
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('ai-history')}
                    className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] whitespace-nowrap shrink-0"
                  >
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
