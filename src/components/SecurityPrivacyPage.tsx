import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { PatientUser } from '../types';

interface SecurityPrivacyPageProps {
  token: string;
  user: PatientUser;
  onSignedOut: () => void;
}

export function SecurityPrivacyPage({
  token,
  user,
  onSignedOut,
}: SecurityPrivacyPageProps) {
  const [activeSessions, setActiveSessions] = useState<number>(1);
  const [storageMode, setStorageMode] = useState<'mongodb' | 'local-file'>('local-file');
  const [exporting, setExporting] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMe(token)
      .then((res) => {
        setActiveSessions(res.activeSessionsCount);
        setStorageMode(res.storageMode);
      })
      .catch(() => {});
  }, [token]);

  async function handleExportData() {
    setExporting(true);
    setError(null);
    try {
      const data = await api.exportAccountData(token);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medivault_patient_export_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export patient archive.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSignOutAll() {
    setSigningOutAll(true);
    setError(null);
    try {
      await api.logoutAll(token);
      onSignedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign out all sessions.');
      setSigningOutAll(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      setError('Please enter your exact email address to confirm permanent deletion.');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAccount(token);
      onSignedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Security & Privacy</h2>
        <p className="text-sm text-[#486581] mt-1">
          Review active security protections, manage verified sessions, export your patient records, or permanently erase your account.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Active Security Safeguards */}
      <section className="bg-white rounded-xl border border-[#E2EBF3] p-6 space-y-5">
        <h3 className="font-display text-base font-bold text-[#0B1F3A]">Active Account Protections</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
          <div className="flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#0B1F3A]">Hashed Email OTP Authentication</p>
              <p className="text-xs text-[#486581] mt-1 leading-relaxed">
                6-digit verification codes are salted and hashed with scrypt, expire after 5 minutes, enforce a 20-second resend cooldown, and are protected by network & email rate limiting.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#0B1F3A]">Patient-Isolated Record Access</p>
              <p className="text-xs text-[#486581] mt-1 leading-relaxed">
                Every protected API endpoint verifies your server-side hashed Bearer session token and enforces strict patient ownership checks before reading or modifying records.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#0B1F3A]">Safe File Validation & Confinement</p>
              <p className="text-xs text-[#486581] mt-1 leading-relaxed">
                Uploaded PDF, JPG, and PNG files undergo magic-byte signature validation, 15 MB size enforcement, UUID filename randomization, and isolated server-side storage ({storageMode === 'mongodb' ? 'MongoDB Atlas' : 'Persistent Vault Store'}).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#0B1F3A]">Zero Frontend API Secrets</p>
              <p className="text-xs text-[#486581] mt-1 leading-relaxed">
                AI processing and email delivery credentials remain strictly inside server-side environment variables and are never shipped to browser bundles.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Session & Export Controls */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E2EBF3] p-6 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Active Sessions</h3>
            <p className="text-xs text-[#486581] mt-1.5 leading-relaxed">
              You currently have{' '}
              <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">{activeSessions}</span>{' '}
              active verified session(s). Revoking all sessions signs you out everywhere immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={signingOutAll}
            onClick={handleSignOutAll}
            className="px-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            {signingOutAll ? 'Signing Out...' : 'Sign Out All Devices'}
          </button>
        </div>

        <div className="bg-white rounded-xl border border-[#E2EBF3] p-6 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Export Patient Data</h3>
            <p className="text-xs text-[#486581] mt-1.5 leading-relaxed">
              Download a portable JSON archive containing your profile, medical document metadata, extracted prescriptions, lab breakdowns, and translation history.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportData}
            className="px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Preparing Export...' : 'Download Data Archive (.json)'}
          </button>
        </div>
      </section>

      {/* Permanent Account & Data Deletion */}
      <section className="bg-white rounded-xl border border-red-200 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-base font-bold text-red-900">
              Delete Account & Erase All Medical Records
            </h3>
            <p className="text-xs text-red-800 mt-1 leading-relaxed">
              This action is irreversible. It permanently removes your patient profile, all uploaded PDF/image files from server storage, every AI analysis, and all active sessions.
            </p>
          </div>
        </div>

        {!showDeleteConfirm ? (
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2.5 rounded-lg border border-red-300 text-red-700 text-sm font-semibold hover:bg-red-50 inline-flex items-center gap-2"
          >
            <Trash2 className="h-4 w-4" />
            Request Permanent Account Deletion
          </button>
        ) : (
          <form onSubmit={handleDeleteAccount} className="pt-2 space-y-3 max-w-md">
            <label htmlFor="confirm-delete-email" className="block text-xs font-semibold text-red-900">
              Type your email address (<span className="font-mono">{user.email}</span>) to confirm:
            </label>
            <input
              id="confirm-delete-email"
              type="email"
              required
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder={user.email}
              className="w-full px-3.5 py-2 rounded-lg border border-red-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-red-300"
            />
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting Everything...' : 'Permanently Delete Account'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setConfirmEmail('');
                }}
                className="px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334E68]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
