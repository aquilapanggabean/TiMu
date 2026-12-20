import React, { useEffect, useRef, useState } from 'react';
import { useEntrance } from '../lib/motion';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  ShieldCheck,
  Stack,
  User,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { STARTER_EMPLOYER_TOKENS, type DemoPresetId } from '../lib/domain';
import { IS_DEMO_MODE } from '../lib/env';
import { TimuLogo } from '../components/TimuLogo';
import {
  HumanVerificationBox,
  type HumanVerificationPayload,
} from '../components/HumanVerificationBox';
import { Button } from '../components/ui/button';
import { InputField } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import type { WorkspaceMode } from '../types/timu';

function isSafeInternalNext(nextRaw: string | null): nextRaw is string {
  return Boolean(nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//'));
}

/**
 * P3 · Login Gateway (Figma node 10:510)
 * Split 5/7 layout:
 * - Left (#0F172A Deep Navy): back link, mission headline, 3 Escrow/PII guarantees, AES-256-GCM note.
 * - Right (#FAF9F6 Canvas): centered card (440px) with Brand/Logo, UI/Input Field, and UMKM / Talenta entry buttons.
 */
export const AuthPage: React.FC<{ mode: 'login' | 'signup' }> = ({ mode }) => {
  useEntrance('aside > *, main > *', [mode], { staggerMs: 90 });
  const {
    signInWithAccount,
    verifyEmailOtp,
    resendEmailOtp,
    signInWithGoogle,
    requestPasswordReset,
    resetPasswordWithOtp,
    demoPresets,
    signInWithDemoPreset,
  } = useWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const roleParam = searchParams.get('role');
  const nextPath = searchParams.get('next');
  const initialRole: WorkspaceMode = roleParam === 'talent' ? 'talent' : 'employer';

  const [selectedRole, setSelectedRole] = useState<WorkspaceMode>(initialRole);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [humanPayload, setHumanPayload] = useState<HumanVerificationPayload | null>(null);
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);

  // Email OTP verification step state
  const [otpPendingEmail, setOtpPendingEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpInfoMsg, setOtpInfoMsg] = useState<string | null>(null);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot / Reset password step state
  const [forgotStep, setForgotStep] = useState<'none' | 'email' | 'reset'>('none');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetInfoMsg, setResetInfoMsg] = useState<string | null>(null);
  const [resetDevOtp, setResetDevOtp] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Google Sign-In state (auto-discovers client ID from backend /api/auth/challenge or VITE_GOOGLE_CLIENT_ID)
  const envGoogleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const [googleClientId, setGoogleClientId] = useState<string>(envGoogleClientId);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const selectedRoleRef = useRef<WorkspaceMode>(selectedRole);
  selectedRoleRef.current = selectedRole;

  const handleChallengeMeta = React.useCallback(
    (meta: { googleClientId?: string }) => {
      if (!envGoogleClientId && meta.googleClientId) {
        setGoogleClientId(meta.googleClientId.trim());
      }
    },
    [envGoogleClientId]
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordStrongEnough = hasMinLen && hasLetter && hasNumber;

  const newHasMinLen = newPassword.length >= 8;
  const newHasLetter = /[A-Za-z]/.test(newPassword);
  const newHasNumber = /\d/.test(newPassword);
  const newPasswordStrongEnough = newHasMinLen && newHasLetter && newHasNumber;

  useEffect(() => {
    if (!googleClientId || otpPendingEmail || forgotStep !== 'none') return;
    let cancelled = false;

    const mountGoogleButton = () => {
      const g = (window as unknown as {
        google?: {
          accounts?: {
            id?: {
              initialize: (cfg: {
                client_id: string;
                callback: (resp: { credential?: string }) => void;
              }) => void;
              renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
            };
          };
        };
      }).google;
      if (cancelled || !g?.accounts?.id || !googleBtnRef.current) return;
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp: { credential?: string }) => {
          const idToken = resp?.credential;
          if (!idToken || submittingRef.current) return;
          submittingRef.current = true;
          setSubmitting(true);
          setStatusMessage(null);
          try {
            const res = await signInWithGoogle(idToken, selectedRoleRef.current);
            if (res.ok) {
              navigateAfterAuth(res.activeMode, res.isDualMode);
            } else {
              setStatusMessage(res.error || 'Gagal masuk dengan akun Google.');
            }
          } finally {
            submittingRef.current = false;
            setSubmitting(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      g.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: mode === 'signup' ? 'signup_with' : 'signin_with',
        shape: 'rectangular',
        locale: 'id',
      });
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-timu-gsi]');
    if (existing && (window as unknown as { google?: unknown }).google) {
      mountGoogleButton();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-timu-gsi', 'true');
    script.onload = mountGoogleButton;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleClientId, mode, otpPendingEmail, forgotStep, signInWithGoogle]);

  useEffect(() => {
    const param = searchParams.get('role');
    if (param === 'employer' || param === 'talent') {
      setSelectedRole(param);
    }
  }, [searchParams]);

  const handleSelectRole = (role: WorkspaceMode) => {
    setSelectedRole(role);
    const updated = new URLSearchParams(searchParams);
    updated.set('role', role);
    setSearchParams(updated, { replace: true });
  };

  const navigateAfterAuth = (activeMode: WorkspaceMode | undefined, isDualMode?: boolean) => {
    if (isSafeInternalNext(nextPath)) {
      navigate(nextPath);
      return;
    }
    const nextMode = activeMode || selectedRole;
    if (nextMode === 'employer') {
      navigate('/umkm/dashboard');
    } else {
      navigate(isDualMode ? '/talent/dashboard' : '/talent/first-quest');
    }
  };

  const submitForRole = async (targetRole: WorkspaceMode) => {
    if (submittingRef.current) return;
    setStatusMessage(null);
    handleSelectRole(targetRole);

    if (mode === 'signup' && fullName.trim().length < 2) {
      setStatusMessage('Masukkan nama lengkap minimal 2 karakter.');
      return;
    }

    // In Demo Mode on /login, if credentials are left blank, allow instant 1-click role entry matching Figma P3 prototype
    if (mode === 'login' && IS_DEMO_MODE && !email.trim() && !password.trim()) {
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const res = await signInWithDemoPreset('dual_mode', targetRole);
        if (res.ok) {
          navigateAfterAuth(targetRole, true);
        } else {
          setStatusMessage(res.error || 'Gagal masuk ke ruang kerja demo.');
        }
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setStatusMessage('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }

    if (mode === 'signup') {
      if (!passwordStrongEnough) {
        setStatusMessage(
          'Kata sandi pendaftaran wajib minimal 8 karakter dengan kombinasi huruf dan angka.'
        );
        return;
      }
      if (!humanPayload) {
        setStatusMessage(
          'Harap centang verifikasi "Saya bukan robot" terlebih dahulu sebelum mendaftar.'
        );
        return;
      }
    } else {
      if (password.length < 6) {
        setStatusMessage('Masukkan kata sandi minimal 6 karakter.');
        return;
      }
      if (!IS_DEMO_MODE && !humanPayload) {
        setStatusMessage('Harap centang verifikasi "Saya bukan robot" terlebih dahulu.');
        return;
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await signInWithAccount({
        fullName: fullName.trim() || undefined,
        businessName: businessName.trim() || undefined,
        email: email.trim(),
        password,
        role: targetRole,
        isSignup: mode === 'signup',
        humanVerification: humanPayload,
      });

      if (res.ok) {
        navigateAfterAuth(res.activeMode, res.isDualMode);
      } else if (res.requiresEmailVerification) {
        setOtpPendingEmail(res.email || email.trim().toLowerCase());
        setOtpCode('');
        setOtpInfoMsg(
          res.message ||
            'Kode OTP 6 digit telah dikirim ke email Anda. Masukkan kode untuk mengaktifkan akun.'
        );
        setDevOtpPreview(res.devOtpCode || null);
        setResendCooldown(60);
        setStatusMessage(null);
      } else {
        setCaptchaResetNonce((n) => n + 1);
        setHumanPayload(null);
        setStatusMessage(
          res.error || 'Gagal memproses akun. Periksa kembali email dan kata sandi Anda.'
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpPendingEmail || submittingRef.current) return;
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setStatusMessage('Masukkan 6 digit angka kode OTP dari email Anda.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await verifyEmailOtp(otpPendingEmail, cleanCode, selectedRole);
      if (res.ok) {
        navigateAfterAuth(res.activeMode, res.isDualMode);
      } else {
        setStatusMessage(res.error || 'Kode OTP tidak valid atau kedaluwarsa.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpPendingEmail || resendCooldown > 0 || submitting) return;
    setSubmitting(true);
    setStatusMessage(null);
    const res = await resendEmailOtp(otpPendingEmail);
    setSubmitting(false);
    if (res.ok) {
      setOtpInfoMsg(res.message || 'Kode OTP baru telah dikirim ke email Anda.');
      if (res.devOtpCode) setDevOtpPreview(res.devOtpCode);
      setResendCooldown(60);
    } else {
      setStatusMessage(res.error || 'Gagal mengirim ulang kode OTP.');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setStatusMessage(null);
    setSuccessBanner(null);

    const targetEmail = resetEmail.trim().toLowerCase();
    if (!targetEmail.includes('@') || !targetEmail.includes('.')) {
      setStatusMessage('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }
    if (!IS_DEMO_MODE && !humanPayload) {
      setStatusMessage('Harap selesaikan verifikasi "Saya bukan robot" terlebih dahulu.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(targetEmail, humanPayload);
      if (res.ok) {
        setResetEmail(targetEmail);
        setResetCode('');
        setNewPassword('');
        setResetInfoMsg(
          res.message ||
            'Jika email terdaftar di TiMu, kode reset kata sandi 6 digit telah dikirim.'
        );
        setResetDevOtp(res.devOtpCode || null);
        setResendCooldown(60);
        setForgotStep('reset');
        setCaptchaResetNonce((n) => n + 1);
        setHumanPayload(null);
      } else {
        setCaptchaResetNonce((n) => n + 1);
        setHumanPayload(null);
        setStatusMessage(res.error || 'Gagal mengirim kode reset kata sandi.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setStatusMessage(null);

    const cleanCode = resetCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setStatusMessage('Masukkan 6 digit kode reset dari email Anda.');
      return;
    }
    if (!newPasswordStrongEnough) {
      setStatusMessage(
        'Kata sandi baru wajib minimal 8 karakter dengan kombinasi huruf dan angka.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await resetPasswordWithOtp(resetEmail, cleanCode, newPassword);
      if (res.ok) {
        setEmail(resetEmail);
        setPassword('');
        setForgotStep('none');
        setResetCode('');
        setNewPassword('');
        setResetDevOtp(null);
        setSuccessBanner(
          res.message || 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.'
        );
        setCaptchaResetNonce((n) => n + 1);
        setHumanPayload(null);
      } else {
        setStatusMessage(res.error || 'Kode reset tidak valid atau sudah kedaluwarsa.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitForRole(selectedRole);
  };

  const handlePresetLogin = async (presetId: DemoPresetId) => {
    if (!IS_DEMO_MODE) return;
    setStatusMessage(null);
    setSubmitting(true);
    const res = await signInWithDemoPreset(presetId, selectedRole);
    setSubmitting(false);
    if (!res.ok) {
      setStatusMessage(res.error || 'Gagal masuk dengan akun demo.');
      return;
    }
    navigateAfterAuth(res.activeMode, res.isDualMode);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink grid grid-cols-1 lg:grid-cols-12">
      {/* Left 5/12 Deep Navy Editorial Panel */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0F172A] text-white p-12 xl:p-16">
        <div>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 type-label-ui text-white/65 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>

        <div className="space-y-10 max-w-[420px]">
          <div className="space-y-4">
            <h2 className="type-h1 text-white leading-[1.15] tracking-tight">
              Kolaborasi aman dengan dana terkunci sejak hari pertama.
            </h2>
            <p className="type-body text-white/70 leading-relaxed">
              Setiap proyek didanai sebelum brief dimulai, ditinjau hingga 3×24 jam, dan ditutup dengan sertifikat QR yang bisa diverifikasi publik.
            </p>
          </div>

          <dl className="divide-y divide-white/10 border-y border-white/10">
            <div className="py-4">
              <dt className="text-sm font-semibold text-white">Escrow pra-tayang 100%</dt>
              <dd className="mt-0.5 text-sm text-white/60">
                Dana dikunci di PJP berizin sebelum pekerjaan dimulai.
              </dd>
            </div>
            <div className="py-4">
              <dt className="text-sm font-semibold text-white">Seleksi tanpa bias</dt>
              <dd className="mt-0.5 text-sm text-white/60">
                Talenta tampil dengan kode anonim, dinilai dari portofolio nyata.
              </dd>
            </div>
            <div className="py-4">
              <dt className="text-sm font-semibold text-white">Hak talenta 90%</dt>
              <dd className="mt-0.5 text-sm text-white/60">
                Pencairan langsung disertai bukti sertifikat terverifikasi.
              </dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-white/50">
          Data pribadi terenkripsi AES-256-GCM ·{' '}
          <Link to="/legal/privacy" className="text-white/75 hover:text-white underline underline-offset-4">
            Kebijakan Privasi
          </Link>
        </p>
      </aside>

      {/* Right 7/12 Clean Editorial Form Panel */}
      <main className="lg:col-span-7 flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-[400px] space-y-6">
          {/* Mobile Back Link */}
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-1.5 type-label-ui text-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Kembali ke Beranda</span>
            </Link>
          </div>

          <div className="space-y-6">
            <TimuLogo showTagline />

            <div className="space-y-1.5">
              <h1 className="type-h2 text-ink tracking-tight">
                {otpPendingEmail
                  ? 'Verifikasi Email'
                  : forgotStep === 'email'
                  ? 'Lupa Kata Sandi'
                  : forgotStep === 'reset'
                  ? 'Buat Kata Sandi Baru'
                  : mode === 'signup'
                  ? 'Buat Akun TiMu'
                  : 'Masuk ke TiMu'}
              </h1>
              <p className="type-body-sm text-caption">
                {otpPendingEmail
                  ? `Masukkan kode 6 digit yang dikirim ke ${otpPendingEmail}.`
                  : forgotStep === 'email'
                  ? 'Masukkan email terdaftar. Kami kirimkan kode OTP 6 digit untuk mereset kata sandi.'
                  : forgotStep === 'reset'
                  ? `Masukkan kode 6 digit yang dikirim ke ${resetEmail} beserta kata sandi baru.`
                  : mode === 'signup'
                  ? 'Pilih peran awal Anda. Peran lain bisa diaktifkan kapan saja.'
                  : 'Masuk dengan email atau akun Google Anda.'}
              </p>
            </div>

            {otpPendingEmail ? (
              <form onSubmit={handleVerifyOtpSubmit} noValidate className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft/70 p-3.5 text-xs text-ink">
                  <EnvelopeSimple className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="duotone" aria-hidden="true" />
                  <p>{otpInfoMsg || 'Periksa kotak masuk atau folder Spam pada email Anda.'}</p>
                </div>

                {devOtpPreview && (
                  <div className="rounded-[var(--radius-md)] border border-emerald-accent/40 bg-emerald-soft p-3 text-xs text-emerald-ink">
                    <strong>Mode Dev Lokal (tanpa API key email):</strong> Kode OTP Anda:{' '}
                    <span className="tabular-nums text-sm font-extrabold tracking-widest">
                      {devOtpPreview}
                    </span>
                  </div>
                )}

                <InputField
                  id="auth-otp-code"
                  label="Kode OTP 6 Digit"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="tabular-nums text-center text-xl font-extrabold tracking-[0.4em]"
                />

                {statusMessage && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 type-body-sm font-semibold text-status-error-text"
                  >
                    {statusMessage}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting || otpCode.length !== 6}
                  data-testid="verify-otp-submit-btn"
                  className="w-full"
                >
                  <ShieldCheck className="h-4 w-4" weight="bold" aria-hidden="true" />
                  <span>{submitting ? 'Memverifikasi...' : 'Verifikasi & Aktifkan Akun'}</span>
                </Button>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={submitting || resendCooldown > 0}
                    onClick={() => void handleResendOtp()}
                    className="font-bold text-brand hover:underline disabled:opacity-50"
                  >
                    {resendCooldown > 0
                      ? `Kirim ulang dalam ${resendCooldown}d`
                      : 'Kirim Ulang Kode OTP'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setOtpPendingEmail(null);
                      setOtpCode('');
                      setStatusMessage(null);
                      setCaptchaResetNonce((n) => n + 1);
                      setHumanPayload(null);
                    }}
                    className="font-semibold text-muted hover:text-ink"
                  >
                    Ganti Email
                  </button>
                </div>
              </form>
            ) : forgotStep === 'email' ? (
              <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                <InputField
                  id="forgot-email"
                  label="Alamat email terdaftar"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="nama@email.com"
                />

                <HumanVerificationBox
                  resetNonce={captchaResetNonce}
                  onChange={setHumanPayload}
                  onChallengeMeta={handleChallengeMeta}
                />

                {statusMessage && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 type-body-sm font-semibold text-status-error-text"
                  >
                    {statusMessage}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? 'Mengirim Kode...' : 'Kirim Kode Reset'}
                </Button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setForgotStep('none');
                    setStatusMessage(null);
                    setCaptchaResetNonce((n) => n + 1);
                    setHumanPayload(null);
                  }}
                  className="w-full text-center type-label-ui text-caption hover:text-ink transition-colors"
                >
                  Kembali ke Halaman Masuk
                </button>
              </form>
            ) : forgotStep === 'reset' ? (
              <form onSubmit={handleResetSubmit} noValidate className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft/70 p-3.5 text-xs text-ink">
                  <EnvelopeSimple className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="duotone" aria-hidden="true" />
                  <p>{resetInfoMsg || 'Periksa kotak masuk atau folder Spam pada email Anda.'}</p>
                </div>

                {resetDevOtp && (
                  <div className="rounded-[var(--radius-md)] border border-emerald-accent/40 bg-emerald-soft p-3 text-xs text-emerald-ink">
                    <strong>Mode Dev Lokal (tanpa API key email):</strong> Kode Reset Anda:{' '}
                    <span className="tabular-nums text-sm font-extrabold tracking-widest">
                      {resetDevOtp}
                    </span>
                  </div>
                )}

                <InputField
                  id="reset-otp-code"
                  label="Kode Reset 6 Digit"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="tabular-nums text-center text-xl font-extrabold tracking-[0.4em]"
                />

                <InputField
                  id="reset-new-password"
                  label="Kata sandi baru"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter (huruf & angka)"
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={
                        showNewPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] text-caption hover:text-ink transition-colors"
                    >
                      {showNewPassword ? (
                        <EyeSlash className="h-4 w-4" weight="bold" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" weight="bold" aria-hidden="true" />
                      )}
                    </button>
                  }
                />

                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      newHasMinLen
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {newHasMinLen ? '✓' : '•'} Minimal 8 karakter
                  </span>
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      newHasLetter
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {newHasLetter ? '✓' : '•'} Mengandung huruf
                  </span>
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      newHasNumber
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {newHasNumber ? '✓' : '•'} Mengandung angka
                  </span>
                </div>

                {statusMessage && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 type-body-sm font-semibold text-status-error-text"
                  >
                    {statusMessage}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting || resetCode.length !== 6 || !newPasswordStrongEnough}
                  className="w-full"
                >
                  <ShieldCheck className="h-4 w-4" weight="bold" aria-hidden="true" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}</span>
                </Button>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setForgotStep('email');
                      setResetCode('');
                      setStatusMessage(null);
                      setCaptchaResetNonce((n) => n + 1);
                      setHumanPayload(null);
                    }}
                    className="font-bold text-brand hover:underline disabled:opacity-50"
                  >
                    Kirim Ulang Kode
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setForgotStep('none');
                      setStatusMessage(null);
                      setCaptchaResetNonce((n) => n + 1);
                      setHumanPayload(null);
                    }}
                    className="font-semibold text-muted hover:text-ink"
                  >
                    Kembali ke Login
                  </button>
                </div>
              </form>
            ) : (
            <>

            {successBanner && (
              <div
                role="status"
                className="rounded-[var(--radius-md)] border border-emerald-accent/40 bg-emerald-soft px-3.5 py-2.5 type-body-sm font-semibold text-emerald-ink"
              >
                {successBanner}
              </div>
            )}

            {nextPath?.startsWith('/admin') && (
              <div className="rounded-[var(--radius-md)] bg-brand-soft p-3.5 type-body-sm font-semibold text-brand">
                Autentikasi diperlukan untuk membuka Konsol Admin TiMu. Masuk dengan akun Administrator atau Mediator.
              </div>
            )}

            {mode === 'signup' && (
              <div
                role="radiogroup"
                aria-label="Peran awal"
                className="grid grid-cols-2 border-b border-line-subtle"
              >
                <button
                  type="button"
                  role="radio"
                  data-testid="auth-role-employer"
                  aria-checked={selectedRole === 'employer'}
                  onClick={() => handleSelectRole('employer')}
                  className={`flex min-h-[48px] flex-col items-start justify-center border-b-2 pb-2.5 text-left transition-colors ${
                    selectedRole === 'employer'
                      ? 'border-ink text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  <span className="text-sm font-semibold">UMKM</span>
                  <span className="text-xs text-caption">Bonus {STARTER_EMPLOYER_TOKENS} Token</span>
                </button>

                <button
                  type="button"
                  role="radio"
                  data-testid="auth-role-talent"
                  aria-checked={selectedRole === 'talent'}
                  onClick={() => handleSelectRole('talent')}
                  className={`flex min-h-[48px] flex-col items-start justify-center border-b-2 pb-2.5 text-left transition-colors ${
                    selectedRole === 'talent'
                      ? 'border-ink text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  <span className="text-sm font-semibold">Talenta</span>
                  <span className="text-xs text-caption">First Quest +100 EXP</span>
                </button>
              </div>
            )}

            {mode === 'login' && (
              <div
                role="tablist"
                aria-label="Masuk ke ruang kerja"
                className="grid grid-cols-2 border-b border-line-subtle"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedRole === 'employer'}
                  onClick={() => handleSelectRole('employer')}
                  className={`min-h-[40px] border-b-2 text-sm font-semibold transition-colors ${
                    selectedRole === 'employer'
                      ? 'border-ink text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  UMKM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedRole === 'talent'}
                  onClick={() => handleSelectRole('talent')}
                  className={`min-h-[40px] border-b-2 text-sm font-semibold transition-colors ${
                    selectedRole === 'talent'
                      ? 'border-ink text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  Talenta
                </button>
              </div>
            )}

            <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <>
                  <InputField
                    id="auth-name"
                    label="Nama lengkap"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                  />

                  {selectedRole === 'employer' && (
                    <InputField
                      id="auth-biz"
                      label="Nama Usaha (opsional)"
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Contoh: Warung Maju"
                    />
                  )}
                </>
              )}

              <InputField
                id="auth-email"
                label="Alamat email"
                type="email"
                required={!IS_DEMO_MODE || mode === 'signup'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={mode === 'signup' ? 'auth-email-hint' : undefined}
                placeholder={selectedRole === 'talent' ? 'email@pribadi.com' : 'email@usaha.com'}
              />
              {mode === 'signup' && (
                <p id="auth-email-hint" className="-mt-2 type-body-sm text-caption">
                  Gunakan email permanen. Email sementara (temp-mail) tidak diterima.
                </p>
              )}

              <InputField
                id="auth-password"
                label="Kata sandi"
                type={showPassword ? 'text' : 'password'}
                required={!IS_DEMO_MODE || mode === 'signup'}
                minLength={mode === 'signup' ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'signup' ? 'Minimal 8 karakter (huruf & angka)' : 'Masukkan kata sandi'
                }
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] text-caption hover:text-ink transition-colors"
                  >
                    {showPassword ? (
                      <EyeSlash className="h-4 w-4" weight="bold" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" weight="bold" aria-hidden="true" />
                    )}
                  </button>
                }
              />

              {mode === 'signup' && (
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      hasMinLen
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasMinLen ? '✓' : '•'} Minimal 8 karakter
                  </span>
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      hasLetter
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasLetter ? '✓' : '•'} Mengandung huruf
                  </span>
                  <span
                    className={`rounded-[var(--radius-sm)] px-2.5 py-0.5 ${
                      hasNumber
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasNumber ? '✓' : '•'} Mengandung angka
                  </span>
                </div>
              )}

              {mode === 'login' && (
                <div className="-mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email.trim());
                      setStatusMessage(null);
                      setSuccessBanner(null);
                      setForgotStep('email');
                      setCaptchaResetNonce((n) => n + 1);
                      setHumanPayload(null);
                    }}
                    className="text-xs font-semibold text-brand hover:underline"
                  >
                    Lupa password?
                  </button>
                </div>
              )}

              <HumanVerificationBox
                resetNonce={captchaResetNonce}
                onChange={setHumanPayload}
                onChallengeMeta={handleChallengeMeta}
              />

              {statusMessage && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 type-body-sm font-semibold text-status-error-text"
                >
                  {statusMessage}
                </div>
              )}

              {mode === 'login' ? (
                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? 'Memproses...' : 'Masuk'}
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? 'Memproses...' : 'Daftar dengan Email'}
                </Button>
              )}
            </form>

            {googleClientId && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-line-subtle" />
                  <span className="text-[11px] font-semibold tracking-normal text-caption">
                    atau
                  </span>
                  <div className="h-px flex-1 bg-line-subtle" />
                </div>
                <div
                  ref={googleBtnRef}
                  className="flex min-h-[44px] w-full items-center justify-center"
                />
              </div>
            )}
            </>
            )}

            {IS_DEMO_MODE && (
              <div className="space-y-2.5 pt-3 border-t border-line-subtle">
                <div className="flex items-center justify-between">
                  <span className="type-label-micro text-caption">
                    Akun Demo Pengembangan (1 Klik)
                  </span>
                  <Badge variant="neutral">Dev Mode</Badge>
                </div>

                <div className="space-y-1.5" data-testid="demo-preset-list">
                  {demoPresets.map((preset) => {
                    const Icon =
                      preset.id === 'dual_mode'
                        ? Stack
                        : preset.id === 'employer_only'
                        ? Briefcase
                        : User;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={submitting}
                        data-testid={`demo-preset-${preset.id}`}
                        onClick={() => void handlePresetLogin(preset.id)}
                        className="flex w-full min-h-[48px] items-center justify-between gap-3 rounded-[var(--radius-md)] bg-canvas px-3.5 py-2.5 text-left transition-colors hover:bg-subtle disabled:opacity-60"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className="h-4 w-4 shrink-0 text-brand"
                            weight="duotone"
                            aria-hidden="true"
                          />
                          <span className="truncate type-label-ui text-ink">
                            {preset.labelId}
                          </span>
                        </span>
                        <Badge variant="brand" className="shrink-0">
                          {preset.badgeId}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line-subtle">
              <span className="type-body-sm text-caption">
                {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}
              </span>
              {mode === 'login' ? (
                <Link
                  to={`/signup?role=${selectedRole}${
                    nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
                  }`}
                  className="inline-flex min-h-[44px] items-center type-label-ui text-brand hover:underline"
                >
                  Daftar Gratis
                </Link>
              ) : (
                <Link
                  to={`/login?role=${selectedRole}${
                    nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
                  }`}
                  className="inline-flex min-h-[44px] items-center type-label-ui text-brand hover:underline"
                >
                  Masuk Akun
                </Link>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
