import React, { useEffect, useState } from 'react';
import { useEntrance } from '../lib/motion';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Eye,
  EyeSlash,
  Moon,
  Stack,
  Sun,
  User,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { type DemoPresetId } from '../lib/domain';
import { IS_DEMO_MODE } from '../lib/env';
import { TimuLogo } from '../components/TimuLogo';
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
    locale,
    setLocale,
    theme,
    toggleTheme,
    signInWithAccount,
    demoPresets,
    signInWithDemoPreset,
  } = useWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isId = locale === 'id';

  const roleParam = searchParams.get('role');
  const nextPath = searchParams.get('next');
  const initialRole: WorkspaceMode = roleParam === 'talent' ? 'talent' : 'employer';

  const [selectedRole, setSelectedRole] = useState<WorkspaceMode>(initialRole);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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
    setStatusMessage(null);
    handleSelectRole(targetRole);

    if (mode === 'signup' && fullName.trim().length < 2) {
      setStatusMessage(
        isId
          ? 'Masukkan nama lengkap minimal 2 karakter.'
          : 'Enter your full name (at least 2 characters).'
      );
      return;
    }

    // In Demo Mode on /login, if credentials are left blank, allow instant 1-click role entry matching Figma P3 prototype
    if (mode === 'login' && IS_DEMO_MODE && !email.trim() && !password.trim()) {
      setSubmitting(true);
      const res = await signInWithDemoPreset('dual_mode', targetRole);
      setSubmitting(false);
      if (res.ok) {
        navigateAfterAuth(targetRole, true);
      } else {
        setStatusMessage(res.error || 'Gagal masuk ke ruang kerja demo.');
      }
      return;
    }

    if (!email.includes('@') || password.length < 6) {
      setStatusMessage(
        isId
          ? 'Masukkan alamat email terdaftar yang valid dan kata sandi minimal 6 karakter.'
          : 'Enter a valid email address and a password with at least 6 characters.'
      );
      return;
    }

    const parsedYear = birthYear.trim() ? Number.parseInt(birthYear.trim(), 10) : undefined;
    const validBirthYear =
      parsedYear && parsedYear >= 1930 && parsedYear <= new Date().getFullYear() - 15
        ? parsedYear
        : undefined;

    setSubmitting(true);
    const res = await signInWithAccount({
      fullName: fullName.trim() || undefined,
      businessName: businessName.trim() || undefined,
      email: email.trim(),
      password,
      role: targetRole,
      isSignup: mode === 'signup',
      birthYear: validBirthYear,
    });
    setSubmitting(false);

    if (res.ok) {
      navigateAfterAuth(res.activeMode, res.isDualMode);
    } else {
      setStatusMessage(
        res.error ||
          (isId
            ? 'Gagal memproses akun. Periksa kembali email dan kata sandi Anda.'
            : 'Unable to sign in. Please verify your email and password.')
      );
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
            <span>{isId ? 'Kembali ke Beranda' : 'Back to Home'}</span>
          </Link>

          <p className="type-label-ui text-[#34D399]">
            TiMu · Rekening Bersama UMKM &amp; Talenta
          </p>

          <h2 className="type-h1 text-white max-w-[468px]">
            {isId
              ? 'Kolaborasi aman dengan dana terkunci sejak hari pertama.'
              : 'Secure collaboration with funds locked in escrow from day one.'}
          </h2>

          <p className="type-body text-[#94A3B8] max-w-[468px]">
            {isId ? (
              <>
                Setiap proyek didanai pra-tayang, ditinjau hingga{' '}
                <span className="font-mono-num font-semibold text-white">3×24 jam</span>, dan
                diakhiri sertifikat QR terverifikasi publik.
              </>
            ) : (
              'Every project is pre-funded in escrow, reviewed within 72 hours, and sealed with a public QR completion certificate.'
            )}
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
          {/* Mobile Back & Theme/Language Controls */}
          <div className="flex items-center justify-between gap-3">
            <Link
              to="/"
              className="lg:hidden inline-flex min-h-[44px] items-center gap-1.5 type-label-ui text-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>{isId ? 'Kembali ke Beranda' : 'Back to Home'}</span>
            </Link>
            <div className="hidden lg:block" />

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLocale(isId ? 'en' : 'id')}
                aria-label={isId ? 'Switch language to English' : 'Ubah bahasa ke Indonesia'}
              >
                {isId ? 'ID' : 'EN'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" weight="bold" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" weight="bold" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>

          {/* Auth Card (Figma node 10:530) */}
          <div className="rounded-[var(--radius-xl)] border border-line-subtle bg-surface p-7 sm:p-8 shadow-card space-y-[18px]">
            <TimuLogo showTagline />

            <div className="space-y-1.5">
              <h1 className="type-h2 text-ink">
                {mode === 'signup'
                  ? isId
                    ? 'Buat Akun Ruang Kerja TiMu'
                    : 'Create Your TiMu Workspace'
                  : isId
                  ? 'Masuk ke Ruang Kerja TiMu'
                  : 'Sign in to TiMu Workspace'}
              </h1>
              <p className="type-body-sm text-caption">
                {mode === 'signup'
                  ? isId
                    ? 'Pilih peran awal Anda. Peran kedua dapat diaktifkan kapan saja dari dalam ruang kerja.'
                    : 'Choose your starting role. You can activate the second mode anytime.'
                  : isId
                  ? 'Pilih masuk sebagai pemilik UMKM atau beralih ke mode Talenta.'
                  : 'Sign in as an SME owner or switch directly into Talent mode.'}
              </p>
            </div>

            {nextPath?.startsWith('/admin') && (
              <div className="rounded-[var(--radius-md)] bg-brand-soft p-3.5 type-body-sm font-semibold text-brand">
                {isId
                  ? 'Autentikasi diperlukan untuk membuka Konsol Admin TiMu. Masuk dengan akun Administrator atau Mediator.'
                  : 'Authentication is required to open the TiMu Admin Console.'}
              </div>
            )}

            {mode === 'signup' && (
              <div
                role="radiogroup"
                aria-label={isId ? 'Peran awal' : 'Starting workspace role'}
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
                    {isId ? 'UMKM' : 'SME'}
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
                    {isId ? 'Talenta' : 'Talent'}
                  </span>
                  <span className="mt-0.5 text-[11px] text-caption">
                    First Quest <span className="font-mono-num font-semibold">+100 EXP</span>
                  </span>
                </button>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <InputField
                    id="auth-name"
                    label={isId ? 'Nama Lengkap' : 'Full Name'}
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isId ? 'Nama lengkap Anda' : 'Your full name'}
                  />

                  {selectedRole === 'employer' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <InputField
                        id="auth-biz"
                        label={isId ? 'Nama Usaha (Opsional)' : 'Business Name'}
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder={isId ? 'Nama usaha Anda' : 'Your business name'}
                      />
                      <InputField
                        id="auth-birth-year"
                        label={isId ? 'Tahun Lahir (Opsional)' : 'Birth Year'}
                        type="number"
                        min={1930}
                        max={2012}
                        value={birthYear}
                        onChange={(e) => setBirthYear(e.target.value)}
                        placeholder="1978"
                        className="font-mono-num"
                      />
                    </div>
                  )}
                </>
              )}

              <InputField
                id="auth-email"
                label={isId ? 'Email Terdaftar' : 'Registered Email'}
                type="email"
                required={!IS_DEMO_MODE || mode === 'signup'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@usaha.id"
              />

              <InputField
                id="auth-password"
                label={isId ? 'Kata Sandi' : 'Password'}
                type={showPassword ? 'text' : 'password'}
                required={!IS_DEMO_MODE || mode === 'signup'}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isId ? 'Minimal 6 karakter' : 'Minimum 6 characters'}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? isId
                          ? 'Sembunyikan kata sandi'
                          : 'Hide password'
                        : isId
                        ? 'Tampilkan kata sandi'
                        : 'Show password'
                    }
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
                      : isId
                      ? 'Masuk Sebagai UMKM'
                      : 'Sign In as SME'}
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
                      : isId
                      ? 'Masuk Sebagai Talenta'
                      : 'Sign In as Talent'}
                  </Button>
                </div>
              ) : (
                <Button
                  type="submit"
                  variant="brand"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting
                    ? isId
                      ? 'Memproses...'
                      : 'Creating account...'
                    : isId
                    ? 'Buat Akun Sekarang'
                    : 'Create Account'}
                </Button>
              )}
            </form>

            {IS_DEMO_MODE && (
              <div className="space-y-2.5 pt-3 border-t border-line-subtle">
                <div className="flex items-center justify-between">
                  <span className="type-label-micro text-caption">
                    {isId ? 'Akun Demo Pengembangan (1 Klik)' : 'Localhost Demo Presets'}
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
                            {isId ? preset.labelId : preset.labelEn}
                          </span>
                        </span>
                        <Badge variant="brand" className="shrink-0">
                          {isId ? preset.badgeId : preset.badgeEn}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line-subtle">
              <span className="type-body-sm text-caption">
                {mode === 'login'
                  ? isId
                    ? 'Belum punya akun?'
                    : 'No account yet?'
                  : isId
                  ? 'Sudah punya akun?'
                  : 'Already registered?'}
              </span>
              {mode === 'login' ? (
                <Link
                  to={`/signup?role=${selectedRole}${
                    nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
                  }`}
                  className="inline-flex min-h-[44px] items-center type-label-ui text-brand hover:underline"
                >
                  {isId ? 'Daftar Gratis' : 'Sign Up Free'}
                </Link>
              ) : (
                <Link
                  to={`/login?role=${selectedRole}${
                    nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
                  }`}
                  className="inline-flex min-h-[44px] items-center type-label-ui text-brand hover:underline"
                >
                  {isId ? 'Masuk Akun' : 'Sign In'}
                </Link>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
