import React, { useState } from 'react';
import { CheckCircle2, Globe2, Mail, MapPin, Phone, Save, User } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../data/languages';
import { api } from '../lib/api';
import type { PatientUser } from '../types';

interface PatientProfilePageProps {
  token: string;
  user: PatientUser;
  onUserUpdated: (user: PatientUser) => void;
}

export function PatientProfilePage({
  token,
  user,
  onUserUpdated,
}: PatientProfilePageProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [mobileNumber, setMobileNumber] = useState(user.mobileNumber || '');
  const [address, setAddress] = useState(user.address || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user.preferredLanguage || 'en');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const { user: updated } = await api.updateProfile(token, {
        fullName: fullName.trim(),
        mobileNumber: mobileNumber.trim(),
        address: address.trim(),
        preferredLanguage,
      });
      onUserUpdated(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save patient profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Patient Profile</h2>
        <p className="text-sm text-[#486581] mt-1">
          Manage your personal contact information and preferred clinical translation language.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {saved && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>Patient profile updated and saved.</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-[#E2EBF3] p-6 sm:p-8 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor="profile-name" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="profile-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-email" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Verified Email Address
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="profile-email"
                type="email"
                disabled
                value={user.email}
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#E2EBF3] bg-[#F8FAFC] text-sm text-[#486581]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-mobile" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Mobile Number
            </label>
            <div className="relative">
              <Phone className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="profile-mobile"
                type="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-lang" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Preferred Language
            </label>
            <div className="relative">
              <Globe2 className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="profile-lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} ({lang.nativeName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="profile-address" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
              Address
            </label>
            <div className="relative">
              <MapPin className="h-4 w-4 text-[#627D98] absolute left-3.5 top-3.5" />
              <textarea
                id="profile-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House / Street, City, State, PIN Code"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2EBF3] flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#627D98] font-mono tabular-nums space-y-0.5">
            <p>Account created: {new Date(user.createdAt).toLocaleDateString()}</p>
            <p>Last verified sign-in: {new Date(user.lastLoginAt).toLocaleString()}</p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
