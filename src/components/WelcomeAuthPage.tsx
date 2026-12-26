import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Globe2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ScanEye,
  ShieldCheck,
  User,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  isFirebaseConfigured,
  signInWithFirebaseEmail,
  signInWithGoogle,
  signUpWithFirebaseEmail,
} from '../lib/firebase';
import type { PatientUser } from '../types';

const HERO_IMAGE = '/src/assets/images/hero_medical_vault_1798258019748.jpg';

interface WelcomeAuthPageProps {
  onAuthenticated: (token: string, user: PatientUser) => void;
}

export function WelcomeAuthPage({ onAuthenticated }: WelcomeAuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [authMethod, setAuthMethod] = useState<'password' | 'otp'>('password');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');

  // OTP state
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [verificationToken, setVerificationToken] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [expiryCountdown, setExpiryCountdown] = useState(0);
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [heroLoaded, setHeroLoaded] = useState(true);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  useEffect(() => {
    if (expiryCountdown <= 0) return;
    const id = window.setInterval(() => {
      setExpiryCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [expiryCountdown]);

  function resetOtpState() {
    setOtpDigits(['', '', '', '', '', '']);
    setOtpSent(false);
    setOtpVerified(false);
    setVerificationToken('');
    setResendCooldown(0);
    setExpiryCountdown(0);
    setPreviewOtp(null);
    setError(null);
    setInfo(null);
  }

  function switchMode(nextMode: 'signin' | 'signup') {
    setMode(nextMode);
    resetOtpState();
  }

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const fb = await signInWithGoogle();
      const { token, user } = await api.firebaseLogin({
        idToken: fb.idToken,
        fullName: fb.fullName,
      });
      onAuthenticated(token, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFirebaseEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    setLoading(true);
    try {
      const fb =
        mode === 'signup'
          ? await signUpWithFirebaseEmail(trimmedEmail, password, fullName.trim())
          : await signInWithFirebaseEmail(trimmedEmail, password);
      const { token, user } = await api.firebaseLogin({
        idToken: fb.idToken,
        fullName: fb.fullName || fullName.trim(),
        mobileNumber: mobileNumber.trim(),
      });
      onAuthenticated(token, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateOtp() {
    setError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address first.');
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Please enter your full name before requesting an OTP.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.requestOtp(trimmedEmail, mode);
      setOtpSent(true);
      setOtpVerified(false);
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(res.resendAfterSeconds || 20);
      setExpiryCountdown(res.expiresInSeconds || 300);
      setPreviewOtp(res.deliveryMode === 'preview' && res.previewOtp ? res.previewOtp : null);
      setInfo(res.message);
      window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate OTP.');
    } finally {
      setLoading(false);
    }
  }

  function handleOtpChange(index: number, value: string) {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      // Handle pasted 6-digit code
      const chars = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      chars.forEach((c, idx) => {
        next[idx] = c;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(5, chars.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  async function handleVerifyOtp() {
    setError(null);
    setInfo(null);
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.verifyOtp(email.trim(), code, mode);
      if (mode === 'signin' && res.token && res.user) {
        onAuthenticated(res.token, res.user);
        return;
      }
      if (mode === 'signup' && res.verified && res.verificationToken) {
        setOtpVerified(true);
        setVerificationToken(res.verificationToken);
        setPreviewOtp(null);
        setInfo(res.message || 'Email verified. Enter your mobile number to create your account.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!otpVerified || !verificationToken) {
      setError('Please verify your email OTP before creating your account.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (mobileNumber.trim().length < 7) {
      setError('Please enter a valid mobile number.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.completeSignup({
        fullName: fullName.trim(),
        email: email.trim(),
        mobileNumber: mobileNumber.trim(),
        verificationToken,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  }

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen w-full bg-[#061326] text-white flex flex-col lg:flex-row">
      {/* Left Hero Presentation Panel */}
      <div className="relative flex-1 min-h-[380px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden">
        {heroLoaded ? (
          <img
            src={HERO_IMAGE}
            alt="MediVault AI modern clinical architecture"
            referrerPolicy="no-referrer"
            onError={() => setHeroLoaded(false)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B1F3A] via-[#122B4D] to-[#083344]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-br from-[#061326]/92 via-[#0B1F3A]/82 to-[#0369A1]/55" />

        {/* Brand Wordmark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-[#E6F6FC] text-[#0B1F3A] flex items-center justify-center font-bold tracking-tight">
            <ShieldCheck className="h-6 w-6 text-[#0284C7]" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            MEDIVAULT AI
          </span>
        </div>

        {/* Hero Copy */}
        <div className="relative z-10 max-w-xl my-10 lg:my-0">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-bold leading-[1.12] tracking-tight text-white mb-4">
            Your Health Records. One Secure Digital Home.
          </h1>
          <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-lg">
            Organize prescriptions, blood reports, and scans in one place.
          </p>
        </div>

        <div className="relative z-10" />
      </div>

      {/* Right Authentication Panel */}
      <div className="w-full lg:w-[520px] xl:w-[560px] bg-[#F6F9FC] text-[#0B1F3A] flex flex-col justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md mx-auto">
          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 p-1 bg-[#E6EFF8] rounded-xl mb-8" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`py-2.5 px-4 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-[#334E68] hover:text-[#0B1F3A]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`py-2.5 px-4 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-[#334E68] hover:text-[#0B1F3A]'
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A] tracking-tight">
              {mode === 'signin' ? 'Sign in to your patient vault' : 'Create your MediVault AI account'}
            </h2>
            <p className="text-sm text-[#486581] mt-1.5">
              {mode === 'signin'
                ? 'Continue with Google or sign in with your email to access your medical records.'
                : 'Create your private digital medical records home with Google or email.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {info && (
            <div className="mb-5 rounded-lg border border-sky-200 bg-[#F0F9FF] px-4 py-3 text-sm text-[#0B1F3A]">
              {info}
            </div>
          )}

          {/* Direct Google Sign-In via Firebase */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#0B1F3A] text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>

          {!isFirebaseConfigured && (
            <p className="mt-2 text-xs text-[#627D98] text-center">
              Add <code className="font-mono">VITE_FIREBASE_*</code> keys in <code className="font-mono">.env</code> / Render to enable Google &amp; Password sign-in.
            </p>
          )}

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#CBD5E1]" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-[#F6F9FC] px-2.5 text-[#627D98] font-medium">or</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mb-4 text-xs">
            <button
              type="button"
              onClick={() => {
                setAuthMethod('password');
                setError(null);
                setInfo(null);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                authMethod === 'password'
                  ? 'bg-[#E6F6FC] text-[#0369A1]'
                  : 'text-[#627D98] hover:text-[#0B1F3A]'
              }`}
            >
              Email &amp; Password
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMethod('otp');
                setError(null);
                setInfo(null);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                authMethod === 'otp'
                  ? 'bg-[#E6F6FC] text-[#0369A1]'
                  : 'text-[#627D98] hover:text-[#0B1F3A]'
              }`}
            >
              Email OTP
            </button>
          </div>

          {authMethod === 'password' ? (
            <form onSubmit={handleFirebaseEmailSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="fb-fullname" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="fb-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Ananya Sharma"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="fb-email" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="fb-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="patient@example.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="fb-password" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="fb-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label htmlFor="fb-mobile" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                    Mobile Number (optional)
                  </label>
                  <div className="relative">
                    <Phone className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="fb-mobile"
                      type="tel"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] hover:bg-[#122B4D] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading
                  ? 'Authenticating...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <>

          {previewOtp && (
            <div className="mb-5 rounded-lg border border-cyan-300 bg-[#E6F6FC] px-4 py-3.5 text-sm text-[#0B1F3A]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#0369A1]">
                    Preview Email Delivery (SMTP not configured)
                  </p>
                  <p className="mt-1 text-sm text-[#0B1F3A]">
                    Your 6-digit OTP code:{' '}
                    <span className="font-mono font-bold tracking-[0.2em] text-base tabular-nums">
                      {previewOtp}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOtpDigits(previewOtp.split(''));
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0B1F3A] text-white hover:bg-[#122B4D] transition-colors whitespace-nowrap shrink-0"
                >
                  Fill Code
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={
              mode === 'signup'
                ? handleCreateAccount
                : (e) => {
                    e.preventDefault();
                    if (otpSent) handleVerifyOtp();
                    else handleGenerateOtp();
                  }
            }
            className="space-y-4"
          >
            {/* Full Name (Sign Up only) */}
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Ananya Rao / Priya Sharma"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#CBD5E1] text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                  />
                </div>
              </div>
            )}

            {/* Email Address + Generate OTP */}
            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                Email Address
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    disabled={otpVerified}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (otpSent) resetOtpState();
                    }}
                    placeholder="patient@example.com"
                    className="w-full pl-10 pr-3 py-2.5 rounded-lg bg-white border border-[#CBD5E1] text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                  />
                </div>
                {!otpVerified && (
                  <button
                    type="button"
                    disabled={loading || (otpSent && resendCooldown > 0)}
                    onClick={handleGenerateOtp}
                    className="px-4 py-2.5 rounded-lg bg-[#0284C7] text-white text-sm font-semibold hover:bg-[#0369A1] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    {otpSent
                      ? resendCooldown > 0
                        ? `Resend (${resendCooldown}s)`
                        : 'Resend OTP'
                      : 'Generate OTP'}
                  </button>
                )}
              </div>
            </div>

            {/* 6-Digit OTP Input Section */}
            {otpSent && !otpVerified && (
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-[#1E3A5F] flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-[#0284C7]" />
                    Enter 6-Digit OTP
                  </label>
                  <span className="text-xs font-mono tabular-nums text-[#486581] flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {expiryCountdown > 0 ? `Expires in ${formatTimer(expiryCountdown)}` : 'Code expired'}
                  </span>
                </div>

                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      aria-label={`OTP digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="h-12 w-full text-center font-mono text-lg font-semibold tabular-nums rounded-lg bg-white border border-[#CBD5E1] text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/35 focus:border-[#0284C7]"
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={handleGenerateOtp}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0284C7] hover:text-[#0369A1] disabled:text-slate-400 disabled:cursor-not-allowed"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {resendCooldown > 0
                      ? `Resend available in ${resendCooldown}s`
                      : 'Resend verification code'}
                  </button>
                  <span className="text-xs text-[#627D98]">Valid for 5 minutes</span>
                </div>

                <button
                  type="button"
                  disabled={loading || otpDigits.join('').length !== 6 || expiryCountdown === 0}
                  onClick={handleVerifyOtp}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                >
                  {loading ? 'Verifying...' : 'Verify OTP'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Verified Email Indicator & Mobile Number + Create Account (Sign Up) */}
            {mode === 'signup' && otpVerified && (
              <div className="space-y-4 pt-1">
                <div className="flex items-center gap-2 text-sm text-emerald-700 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Email address verified via OTP</span>
                </div>

                <div>
                  <label htmlFor="auth-mobile" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-mobile"
                      type="tel"
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#CBD5E1] text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122B4D] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {loading ? 'Creating Account...' : 'Create Account'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Sign Up Mobile Number preview field before OTP verification */}
            {mode === 'signup' && !otpVerified && (
              <div>
                <label htmlFor="auth-mobile-pre" className="block text-sm font-medium text-[#1E3A5F] mb-1.5">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-mobile-pre"
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#CBD5E1] text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                  />
                </div>
                <p className="text-xs text-[#627D98] mt-1.5">
                  Verify your email OTP first, then click Create Account to finish registration.
                </p>
              </div>
            )}
          </form>
            </>
          )}

          {/* Bottom Account Switch Link */}
          <div className="mt-8 pt-6 border-t border-[#E2EBF3] text-center text-sm text-[#486581]">
            {mode === 'signup' ? (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-[#0284C7] hover:text-[#0369A1] underline underline-offset-4"
                >
                  Sign In
                </button>
              </p>
            ) : (
              <p>
                New to MediVault AI?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-[#0284C7] hover:text-[#0369A1] underline underline-offset-4"
                >
                  Create an Account
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
