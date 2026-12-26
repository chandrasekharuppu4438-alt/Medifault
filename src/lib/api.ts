import type {
  AIAnalysisRecord,
  DashboardStats,
  DocumentCategory,
  EnhancementMetrics,
  MedicalDocument,
  PatientUser,
  ScanAnalysisData,
  TranslationData,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

function authHeaders(token: string | null, extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = { ...extra };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export const api = {
  async requestOtp(email: string, purpose: 'signin' | 'signup') {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, purpose }),
    });
    return handleResponse<{
      message: string;
      expiresInSeconds: number;
      resendAfterSeconds: number;
      deliveryMode: 'smtp' | 'preview';
      previewOtp?: string;
    }>(res);
  },

  async verifyOtp(email: string, otp: string, purpose: 'signin' | 'signup') {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, purpose }),
    });
    return handleResponse<{
      token?: string;
      user?: PatientUser;
      verified?: boolean;
      verificationToken?: string;
      message?: string;
    }>(res);
  },

  async completeSignup(payload: {
    fullName: string;
    email: string;
    mobileNumber: string;
    verificationToken: string;
    preferredLanguage?: string;
  }) {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return handleResponse<{ token: string; user: PatientUser }>(res);
  },

  async firebaseLogin(payload: {
    idToken: string;
    fullName?: string;
    mobileNumber?: string;
    preferredLanguage?: string;
  }) {
    const res = await fetch('/api/auth/firebase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return handleResponse<{ token: string; user: PatientUser }>(res);
  },

  async getMe(token: string) {
    const res = await fetch('/api/auth/me', { headers: authHeaders(token) });
    return handleResponse<{
      user: PatientUser;
      activeSessionsCount: number;
      storageMode: 'mongodb' | 'local-file';
    }>(res);
  },

  async logout(token: string) {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(token),
    });
    return handleResponse<{ ok: boolean }>(res);
  },

  async logoutAll(token: string) {
    const res = await fetch('/api/auth/logout-all', {
      method: 'POST',
      headers: authHeaders(token),
    });
    return handleResponse<{ ok: boolean }>(res);
  },

  async updateProfile(
    token: string,
    patch: { fullName?: string; mobileNumber?: string; address?: string; preferredLanguage?: string },
  ) {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(patch),
    });
    return handleResponse<{ user: PatientUser }>(res);
  },

  async exportAccountData(token: string) {
    const res = await fetch('/api/account/export', { headers: authHeaders(token) });
    return handleResponse<Record<string, unknown>>(res);
  },

  async deleteAccount(token: string) {
    const res = await fetch('/api/account', {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return handleResponse<{ deleted: boolean }>(res);
  },

  async getDashboard(token: string) {
    const res = await fetch('/api/dashboard', { headers: authHeaders(token) });
    return handleResponse<{
      stats: DashboardStats;
      recentDocuments: MedicalDocument[];
      recentAnalyses: AIAnalysisRecord[];
    }>(res);
  },

  async listDocuments(token: string) {
    const res = await fetch('/api/documents', { headers: authHeaders(token) });
    return handleResponse<{ documents: MedicalDocument[] }>(res);
  },

  async uploadDocument(
    token: string,
    payload: {
      file: File;
      title: string;
      category: DocumentCategory;
      reportDate: string;
      notes?: string;
    },
  ) {
    const formData = new FormData();
    formData.append('file', payload.file);
    formData.append('title', payload.title);
    formData.append('category', payload.category);
    formData.append('reportDate', payload.reportDate);
    if (payload.notes) formData.append('notes', payload.notes);

    const res = await fetch('/api/documents', {
      method: 'POST',
      headers: authHeaders(token),
      body: formData,
    });
    return handleResponse<{ document: MedicalDocument }>(res);
  },

  async fetchDocumentBlobUrl(token: string, documentId: string): Promise<{ url: string; blob: Blob }> {
    const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}/file`, {
      headers: authHeaders(token),
    });
    if (!res.ok) {
      throw new ApiError('Unable to load document file.', res.status);
    }
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), blob };
  },

  async deleteDocument(token: string, documentId: string) {
    const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return handleResponse<{ deleted: boolean; id: string }>(res);
  },

  async analyzePrescription(token: string, target: { documentId?: string; file?: File }) {
    let res: Response;
    if (target.file) {
      const fd = new FormData();
      fd.append('file', target.file);
      res = await fetch('/api/ai/prescription', {
        method: 'POST',
        headers: authHeaders(token),
        body: fd,
      });
    } else {
      res = await fetch('/api/ai/prescription', {
        method: 'POST',
        headers: authHeaders(token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ documentId: target.documentId }),
      });
    }
    return handleResponse<{ analysis: AIAnalysisRecord }>(res);
  },

  async analyzeBloodReport(token: string, target: { documentId?: string; file?: File }) {
    let res: Response;
    if (target.file) {
      const fd = new FormData();
      fd.append('file', target.file);
      res = await fetch('/api/ai/blood-report', {
        method: 'POST',
        headers: authHeaders(token),
        body: fd,
      });
    } else {
      res = await fetch('/api/ai/blood-report', {
        method: 'POST',
        headers: authHeaders(token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ documentId: target.documentId }),
      });
    }
    return handleResponse<{ analysis: AIAnalysisRecord }>(res);
  },

  async saveEnhancementRecord(
    token: string,
    payload: { documentId?: string; documentTitle: string; metrics: EnhancementMetrics },
  ) {
    const res = await fetch('/api/ai/enhancement', {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse<{ analysis: AIAnalysisRecord }>(res);
  },

  async analyzeScan(token: string, payload: { documentId?: string; file?: File }) {
    if (payload.file) {
      const form = new FormData();
      form.append('file', payload.file);
      const res = await fetch('/api/ai/scan-analysis', {
        method: 'POST',
        headers: authHeaders(token),
        body: form,
      });
      return handleResponse<{ scanAnalysis: ScanAnalysisData }>(res);
    }
    const res = await fetch('/api/ai/scan-analysis', {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ documentId: payload.documentId }),
    });
    return handleResponse<{ scanAnalysis: ScanAnalysisData }>(res);
  },

  async translateText(
    token: string,
    payload: {
      text: string;
      targetLanguageCode: string;
      targetLanguageName: string;
      documentTitle?: string;
      saveToHistory?: boolean;
    },
  ) {
    const res = await fetch('/api/ai/translate', {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse<{ translation: TranslationData; analysis?: AIAnalysisRecord }>(res);
  },

  async listAnalyses(token: string) {
    const res = await fetch('/api/analyses', { headers: authHeaders(token) });
    return handleResponse<{ analyses: AIAnalysisRecord[] }>(res);
  },

  async updateAnalysis(
    token: string,
    analysisId: string,
    patch: { payload?: AIAnalysisRecord['payload']; summary?: string; title?: string },
  ) {
    const res = await fetch(`/api/analyses/${encodeURIComponent(analysisId)}`, {
      method: 'PATCH',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(patch),
    });
    return handleResponse<{ analysis: AIAnalysisRecord }>(res);
  },

  async deleteAnalysis(token: string, analysisId: string) {
    const res = await fetch(`/api/analyses/${encodeURIComponent(analysisId)}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return handleResponse<{ deleted: boolean; id: string }>(res);
  },
};
