import React, { useCallback, useEffect, useState } from 'react';
import { AIAnalysisHistoryPage } from './components/AIAnalysisHistoryPage';
import { AppShell } from './components/AppShell';
import { BloodReportAnalyzerPage } from './components/BloodReportAnalyzerPage';
import { DashboardPage } from './components/DashboardPage';
import { DocumentUploadPage } from './components/DocumentUploadPage';
import { ImageEnhancementPage } from './components/ImageEnhancementPage';
import { MedicalHistoryPage } from './components/MedicalHistoryPage';
import { MedicalRecordsVaultPage } from './components/MedicalRecordsVaultPage';
import { MultilingualTranslationPage } from './components/MultilingualTranslationPage';
import { PatientProfilePage } from './components/PatientProfilePage';
import { PrescriptionReaderPage } from './components/PrescriptionReaderPage';
import { SecurityPrivacyPage } from './components/SecurityPrivacyPage';
import { WelcomeAuthPage } from './components/WelcomeAuthPage';
import { api } from './lib/api';
import type {
  AIAnalysisRecord,
  DashboardStats,
  MedicalDocument,
  PageId,
  PatientUser,
} from './types';

export default function App() {
  // Auth token kept strictly in React memory (never persisted in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<PatientUser | null>(null);

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedLanguageCode, setSelectedLanguageCode] = useState<string>('en');

  // Cross-page navigation context
  const [openCameraOnUpload, setOpenCameraOnUpload] = useState<boolean>(false);
  const [preselectedDocId, setPreselectedDocId] = useState<string | undefined>(undefined);
  const [translatorPrefill, setTranslatorPrefill] = useState<{ text: string; title: string } | null>(
    null,
  );

  // Live patient vault state
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [analyses, setAnalyses] = useState<AIAnalysisRecord[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState<boolean>(false);

  const loadWorkspaceData = useCallback(async (token: string) => {
    setLoadingWorkspace(true);
    try {
      const [docsRes, analysesRes] = await Promise.all([
        api.listDocuments(token),
        api.listAnalyses(token),
      ]);
      setDocuments(docsRes.documents);
      setAnalyses(analysesRes.analyses);
    } catch {
      // ignore transient errors; individual views handle errors explicitly
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (authToken) {
      loadWorkspaceData(authToken);
    }
  }, [authToken, loadWorkspaceData]);

  function handleAuthenticated(token: string, authedUser: PatientUser) {
    setAuthToken(token);
    setUser(authedUser);
    setSelectedLanguageCode(authedUser.preferredLanguage || 'en');
    setActivePage('dashboard');
  }

  async function handleLogout() {
    const tokenToRevoke = authToken;
    setAuthToken(null);
    setUser(null);
    setDocuments([]);
    setAnalyses([]);
    setActivePage('dashboard');
    setPreselectedDocId(undefined);
    setTranslatorPrefill(null);
    if (tokenToRevoke) {
      api.logout(tokenToRevoke).catch(() => {});
    }
  }

  function handleNavigate(page: PageId, options?: { openCamera?: boolean; documentId?: string }) {
    setOpenCameraOnUpload(Boolean(options?.openCamera));
    setPreselectedDocId(options?.documentId);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectLanguage(code: string) {
    setSelectedLanguageCode(code);
    if (authToken && user) {
      api
        .updateProfile(authToken, { preferredLanguage: code })
        .then(({ user: updated }) => setUser(updated))
        .catch(() => {});
    }
  }

  function handleDocumentUploaded(doc: MedicalDocument) {
    setDocuments((prev) => [doc, ...prev.filter((d) => d.id !== doc.id)]);
  }

  function handleDocumentDeleted(docId: string) {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  }

  function handleAnalysisSaved(record: AIAnalysisRecord) {
    setAnalyses((prev) => [record, ...prev.filter((a) => a.id !== record.id)]);
  }

  function handleAnalysisDeleted(id: string) {
    setAnalyses((prev) => prev.filter((a) => a.id !== id));
  }

  function handleSendToTranslator(text: string, title: string) {
    setTranslatorPrefill({ text, title });
    setActivePage('translation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!authToken || !user) {
    return <WelcomeAuthPage onAuthenticated={handleAuthenticated} />;
  }

  const stats: DashboardStats = {
    totalRecords: documents.length,
    prescriptions: documents.filter((d) => d.category === 'Prescriptions').length,
    labReports: documents.filter((d) => d.category === 'Blood Reports').length,
    imagingScans: documents.filter(
      (d) => d.category === 'MRI' || d.category === 'X-Ray' || d.category === 'CT Scan',
    ).length,
    aiAnalyses: analyses.length,
  };

  return (
    <AppShell
      user={user}
      activePage={activePage}
      onNavigate={(page) => handleNavigate(page)}
      selectedLanguageCode={selectedLanguageCode}
      onSelectLanguage={handleSelectLanguage}
      onLogout={handleLogout}
    >
      {activePage === 'dashboard' && (
        <DashboardPage
          user={user}
          stats={stats}
          recentDocuments={documents.slice(0, 6)}
          recentAnalyses={analyses.slice(0, 5)}
          loading={loadingWorkspace}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'upload' && (
        <DocumentUploadPage
          token={authToken}
          initialOpenCamera={openCameraOnUpload}
          onUploaded={handleDocumentUploaded}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'prescription' && (
        <PrescriptionReaderPage
          token={authToken}
          documents={documents}
          initialDocumentId={preselectedDocId}
          selectedLanguageCode={selectedLanguageCode}
          onAnalysisSaved={handleAnalysisSaved}
          onSendToTranslator={handleSendToTranslator}
        />
      )}

      {activePage === 'blood-report' && (
        <BloodReportAnalyzerPage
          token={authToken}
          documents={documents}
          initialDocumentId={preselectedDocId}
          selectedLanguageCode={selectedLanguageCode}
          onAnalysisSaved={handleAnalysisSaved}
          onSendToTranslator={handleSendToTranslator}
        />
      )}

      {activePage === 'enhancement' && (
        <ImageEnhancementPage
          token={authToken}
          documents={documents}
          initialDocumentId={preselectedDocId}
          onAnalysisSaved={handleAnalysisSaved}
        />
      )}

      {activePage === 'translation' && (
        <MultilingualTranslationPage
          token={authToken}
          selectedLanguageCode={selectedLanguageCode}
          onSelectLanguage={handleSelectLanguage}
          initialText={translatorPrefill?.text}
          initialTitle={translatorPrefill?.title}
          analyses={analyses}
          onAnalysisSaved={handleAnalysisSaved}
        />
      )}

      {activePage === 'vault' && (
        <MedicalRecordsVaultPage
          token={authToken}
          documents={documents}
          onDeleted={handleDocumentDeleted}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'history' && (
        <MedicalHistoryPage
          documents={documents}
          analyses={analyses}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'ai-history' && (
        <AIAnalysisHistoryPage
          token={authToken}
          analyses={analyses}
          onDeleted={handleAnalysisDeleted}
        />
      )}

      {activePage === 'profile' && (
        <PatientProfilePage
          token={authToken}
          user={user}
          onUserUpdated={(updated) => {
            setUser(updated);
            if (updated.preferredLanguage) {
              setSelectedLanguageCode(updated.preferredLanguage);
            }
          }}
        />
      )}

      {activePage === 'security' && (
        <SecurityPrivacyPage
          token={authToken}
          user={user}
          onSignedOut={handleLogout}
        />
      )}
    </AppShell>
  );
}
