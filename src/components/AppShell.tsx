import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Clock,
  FileSearch,
  FolderLock,
  Globe2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCircle,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../data/languages';
import type { PageId, PatientUser } from '../types';

interface AppShellProps {
  user: PatientUser;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  selectedLanguageCode: string;
  onSelectLanguage: (code: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'upload', label: 'Upload Document', icon: Upload },
    ],
  },
  {
    label: 'AI Clinical Tools',
    items: [
      { id: 'prescription', label: 'Prescription Reader', icon: FileSearch },
      { id: 'blood-report', label: 'Blood & Lab Analyzer', icon: Activity },
      { id: 'enhancement', label: 'MRI & X-Ray Enhancer', icon: ScanLine },
      { id: 'translation', label: 'Multilingual Translate', icon: Globe2 },
    ],
  },
  {
    label: 'Patient Records',
    items: [
      { id: 'vault', label: 'Medical Records Vault', icon: FolderLock },
      { id: 'history', label: 'Medical History', icon: Clock },
      { id: 'ai-history', label: 'AI Analysis History', icon: History },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'profile', label: 'Patient Profile', icon: UserCircle },
      { id: 'security', label: 'Security & Privacy', icon: Shield },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Patient Dashboard',
  upload: 'Document Upload',
  prescription: 'AI Prescription Reader',
  'blood-report': 'Blood Test & Lab Report Analyzer',
  enhancement: 'MRI & X-Ray Image Enhancement',
  translation: 'Multilingual Translation',
  vault: 'Medical Records Vault',
  history: 'Medical History',
  'ai-history': 'AI Analysis History',
  profile: 'Patient Profile',
  security: 'Security & Privacy',
};

export function AppShell({
  user,
  activePage,
  onNavigate,
  selectedLanguageCode,
  onSelectLanguage,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [langDrawerOpen, setLangDrawerOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');

  const currentLang = getLanguageByCode(selectedLanguageCode);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [langSearch]);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1F3A] text-white">
      <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="h-9 w-9 rounded-lg bg-[#E6F6FC] flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5 text-[#0284C7]" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            MEDIVAULT AI
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-2 text-xs font-medium text-slate-400">{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                      active
                        ? 'bg-[#0284C7] text-white'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Patient Account Footer */}
      <div className="p-4 border-t border-white/10">
        <div className="flex items-center justify-between gap-2 px-2 py-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-xs text-slate-300 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F9FC] text-[#0B1F3A]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen border-r border-[#0B1F3A]">
        {sidebarContent}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Dismiss navigation"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 bg-[#061326]/60"
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E2EBF3] px-4 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#0B1F3A] hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#627D98] hidden sm:inline whitespace-nowrap">MediVault AI</span>
              <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-base font-semibold text-[#0B1F3A] truncate">
                {PAGE_TITLES[activePage]}
              </h1>
            </div>
          </div>

          {/* Right Action Zone: Upload CTA + Right-Side Language Selector Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Document
            </button>

            <button
              type="button"
              onClick={() => setLangDrawerOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white text-[#0B1F3A] text-xs font-semibold hover:bg-[#F0F9FF] hover:border-[#0284C7] transition-colors whitespace-nowrap shrink-0"
              aria-label="Open language selector"
            >
              <Globe2 className="h-4 w-4 text-[#0284C7]" />
              <span>{currentLang.name}</span>
            </button>
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Right-Side 54-Language Selector Drawer */}
      {langDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close language selector"
            onClick={() => setLangDrawerOpen(false)}
            className="flex-1 bg-[#061326]/45"
          />
          <aside className="w-full max-w-sm bg-white h-full border-l border-[#E2EBF3] flex flex-col shadow-2xl">
            <div className="px-6 py-5 border-b border-[#E2EBF3] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                  Translation Language
                </h2>
                <p className="text-xs text-[#627D98] mt-0.5">
                  {SUPPORTED_LANGUAGES.length} supported clinical languages
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLangDrawerOpen(false)}
                aria-label="Close language selector"
                className="p-2 rounded-lg text-[#486581] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#E2EBF3]">
              <div className="relative">
                <Search className="h-4 w-4 text-[#627D98] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  placeholder="Search Telugu, Hindi, Spanish, Arabic..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                />
              </div>
              <p className="text-xs text-[#486581] mt-2.5 leading-relaxed">
                Selecting a language sets your preferred translation target across Prescription Reader, Lab Analyzer, and Multilingual Translation.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#F1F5F9]">
              {filteredLanguages.map((lang) => {
                const isSelected = lang.code === selectedLanguageCode;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      onSelectLanguage(lang.code);
                      setLangDrawerOpen(false);
                    }}
                    className={`w-full px-6 py-3 flex items-center justify-between text-left transition-colors ${
                      isSelected ? 'bg-[#E6F6FC]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#0B1F3A]">
                        {lang.name}{' '}
                        <span className="font-normal text-[#486581] ml-1">{lang.nativeName}</span>
                      </p>
                      <p className="text-xs text-[#627D98] mt-0.5">{lang.region}</p>
                    </div>
                    {isSelected && <Check className="h-4 w-4 text-[#0284C7] shrink-0" />}
                  </button>
                );
              })}
              {filteredLanguages.length === 0 && (
                <div className="px-6 py-10 text-center text-sm text-[#627D98]">
                  No language matched "{langSearch}".
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#E2EBF3] bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => {
                  setLangDrawerOpen(false);
                  onNavigate('translation');
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122B4D] transition-colors inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Open Full Translation Workspace
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
