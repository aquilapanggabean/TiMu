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
import { type DemoPresetId } from '../lib/domain';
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

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordStrongEnough = hasMinLen && hasLetter && hasNumber;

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
      {/* Left 5/12 Deep Navy Panel (#0F172A — Figma P3 node 10:511) */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0F172A] text-white p-10 xl:p-14">
        <div className="space-y-5">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 type-label-ui text-[#94A3B8] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <p className="type-label-ui text-[#34D399]">
            TiMu · Rekening Bersama UMKM &amp; Talenta
          </p>

          <h2 className="type-h1 text-white max-w-[468px]">
            Kolaborasi aman dengan dana terkunci sejak hari pertama.
          </h2>

          <p className="type-body text-[#94A3B8] max-w-[468px]">
            Setiap proyek didanai pra-tayang, ditinjau hingga{' '}
            <span className="font-mono-num font-semibold text-white">3×24 jam</span>, dan
            diakhiri sertifikat QR terverifikasi publik.
          </p>
        </div>

        {/* 3 Escrow / PII Guarantees (Figma node 10:518) */}
        <div className="my-8 space-y-3.5 max-w-[468px]">
          <div className="rounded-[var(--radius-md)] border border-[#475569] bg-[#0F172A] px-[18px] py-3.5 space-y-1">
            <p className="type-label-ui text-white">
              <span className="font-mono-num">100%</span> Escrow Pra-Tayang
            </p>
            <p className="type-body-sm text-[#94A3B8]">
              Dana dikunci di PJP berizin sebelum brief dikerjakan.
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[#475569] bg-[#0F172A] px-[18px] py-3.5 space-y-1">
            <p className="type-label-ui text-white">
              Seleksi Tanpa Bias (<span className="font-mono-num">TM-XXXX</span>)
            </p>
            <p className="type-body-sm text-[#94A3B8]">
              Penilaian berdasarkan portofolio &amp; skill nyata.
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[#475569] bg-[#0F172A] px-[18px] py-3.5 space-y-1">
            <p className="type-label-ui text-white">
              Hak Talenta <span className="font-mono-num">90%</span> &amp; Sertifikat QR
            </p>
            <p className="type-body-sm text-[#94A3B8]">
              Pencairan langsung dengan bukti portofolio terverifikasi.
            </p>
          </div>
        </div>

        <p className="type-body-sm text-[#94A3B8]">
          PII terenkripsi AES-256-GCM ·{' '}
          <Link to="/legal/privacy" className="text-[#CBD5E1] hover:text-white underline">
            Kebijakan Privasi
          </Link>
        </p>
      </aside>

      {/* Right 7/12 Form Panel (Figma P3 node 10:529) */}
      <main className="lg:col-span-7 flex flex-col justify-center px-5 py-8 sm:px-8 lg:px-14">
        <div className="mx-auto w-full max-w-[440px] space-y-4">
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

          {/* Auth Card */}
          <div className="rounded-[var(--radius-xl)] border border-line-subtle bg-surface p-7 sm:p-8 shadow-card space-y-[18px]">
            <TimuLogo showTagline />

            <div className="space-y-1.5">
              <h1 className="type-h2 text-ink">
                {otpPendingEmail
                  ? 'Verifikasi Email Anda'
                  : mode === 'signup'
                  ? 'Buat Akun TiMu'
                  : 'Masuk ke Ruang Kerja TiMu'}
              </h1>
              <p className="type-body-sm text-caption">
                {otpPendingEmail
                  ? `Masukkan kode OTP 6 digit yang dikirim ke ${otpPendingEmail} untuk mengaktifkan akun & bonus Token awal.`
                  : mode === 'signup'
                  ? 'Pilih peran akun Anda (Talenta atau UMKM). Peran lainnya dapat ditambahkan kapan saja di ruang kerja.'
                  : 'Pilih masuk sebagai pemilik UMKM atau beralih ke mode Talenta.'}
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
                    <span className="font-mono-num text-sm font-extrabold tracking-widest">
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
                  className="font-mono-num text-center text-xl font-extrabold tracking-[0.4em]"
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
            ) : (
            <>

            {nextPath?.startsWith('/admin') && (
              <div className="rounded-[var(--radius-md)] bg-brand-soft p-3.5 type-body-sm font-semibold text-brand">
                Autentikasi diperlukan untuk membuka Konsol Admin TiMu. Masuk dengan akun Administrator atau Mediator.
              </div>
            )}

            {mode === 'signup' && (
              <div
                role="radiogroup"
                aria-label="Peran awal"
                className="grid grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  role="radio"
                  data-testid="auth-role-employer"
                  aria-checked={selectedRole === 'employer'}
                  onClick={() => handleSelectRole('employer')}
                  className={`flex min-h-[60px] flex-col items-start justify-center rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                    selectedRole === 'employer'
                      ? 'border-brand bg-brand-soft text-ink'
                      : 'border-line-subtle bg-canvas text-muted hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-1.5 type-label-ui text-ink">
                    <Briefcase className="h-4 w-4 text-brand" weight="duotone" aria-hidden="true" />
                    UMKM
                  </span>
                  <span className="mt-0.5 text-[11px] text-caption">
                    Bonus <span className="font-mono-num font-semibold">3 Token</span> baru
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  data-testid="auth-role-talent"
                  aria-checked={selectedRole === 'talent'}
                  onClick={() => handleSelectRole('talent')}
                  className={`flex min-h-[60px] flex-col items-start justify-center rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                    selectedRole === 'talent'
                      ? 'border-brand bg-brand-soft text-ink'
                      : 'border-line-subtle bg-canvas text-muted hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-1.5 type-label-ui text-ink">
                    <User className="h-4 w-4 text-brand" weight="duotone" aria-hidden="true" />
                    Talenta
                  </span>
                  <span className="mt-0.5 text-[11px] text-caption">
                    First Quest <span className="font-mono-num font-semibold">+100 EXP</span>
                  </span>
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
                placeholder={selectedRole === 'talent' ? 'email@pribadi.com' : 'email@usaha.com'}
              />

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
                    className={`rounded-full px-2.5 py-0.5 ${
                      hasMinLen
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasMinLen ? '✓' : '•'} Minimal 8 karakter
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
                      hasLetter
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasLetter ? '✓' : '•'} Mengandung huruf
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
                      hasNumber
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {hasNumber ? '✓' : '•'} Mengandung angka
                  </span>
                </div>
              )}

              <HumanVerificationBox
                resetNonce={captchaResetNonce}
                onChange={setHumanPayload}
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
                <div className="space-y-2.5 pt-1">
                  <Button
                    type="submit"
                    variant="brand"
                    disabled={submitting}
                    onClick={() => setSelectedRole('employer')}
                    className="w-full"
                  >
                    {submitting && selectedRole === 'employer'
                      ? 'Memproses...'
                      : 'Masuk Sebagai UMKM'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => void submitForRole('talent')}
                    className="w-full"
                  >
                    {submitting && selectedRole === 'talent'
                      ? 'Memproses...'
                      : 'Masuk Sebagai Talenta'}
                  </Button>
                </div>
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
