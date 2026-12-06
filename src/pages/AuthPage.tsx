import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Briefcase, Layers, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { DEMO_PRESET_ACCOUNTS, type DemoPresetId } from '../lib/domain';
import { TimuLogo } from '../components/TimuLogo';
import type { WorkspaceMode } from '../types/timu';

export const AuthPage: React.FC<{ mode: 'login' | 'signup' }> = ({ mode }) => {
  const { locale, setLocale, theme, toggleTheme, signInWithAccount, signInWithDemoPreset } =
    useWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isId = locale === 'id';

  const roleParam = searchParams.get('role');
  const initialRole: WorkspaceMode = roleParam === 'employer' ? 'employer' : 'talent';

  const [selectedRole, setSelectedRole] = useState<WorkspaceMode>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    setSearchParams({ role }, { replace: true });
  };

  const handleEmailForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    if (mode === 'signup' && fullName.trim().length < 2) {
      setStatusMessage(
        isId ? 'Masukkan nama lengkap minimal 2 karakter.' : 'Enter your full name (at least 2 characters).'
      );
      return;
    }

    if (!email.includes('@') || password.length < 6) {
      setStatusMessage(
        isId
          ? 'Masukkan alamat email yang valid dan kata sandi minimal 6 karakter.'
          : 'Enter a valid email address and a password with at least 6 characters.'
      );
      return;
    }

    setSubmitting(true);
    const res = await signInWithAccount({
      fullName: fullName.trim() || undefined,
      email,
      role: selectedRole,
      isSignup: mode === 'signup',
    });
    setSubmitting(false);

    if (res.ok) {
      const nextMode = res.activeMode || selectedRole;
      if (nextMode === 'employer') {
        navigate('/employer/discover');
      } else {
        navigate(res.isDualMode ? '/talent/dashboard' : '/talent/first-quest');
      }
    } else {
      setStatusMessage(
        isId
          ? 'Gagal memproses akun. Silakan periksa kembali email Anda.'
          : 'Unable to sign in. Please double-check your email address.'
      );
    }
  };

  const handlePresetLogin = async (presetId: DemoPresetId) => {
    setSubmitting(true);
    const res = await signInWithDemoPreset(presetId, selectedRole);
    setSubmitting(false);
    if (!res.ok) return;
    if (res.activeMode === 'employer') {
      navigate('/employer/discover');
    } else {
      navigate(res.isDualMode ? '/talent/dashboard' : '/talent/first-quest');
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {isId ? 'Kembali ke TIMU' : 'Back to TIMU'}
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(isId ? 'en' : 'id')}
              aria-label={isId ? 'Switch to English' : 'Ubah ke Bahasa Indonesia'}
              className="min-h-[36px] rounded-xl border border-line bg-surface px-2.5 text-xs font-bold text-ink hover:bg-subtle"
            >
              {isId ? 'ID' : 'EN'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-subtle"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8 shadow-card space-y-6">
          <div>
            <div className="mb-4">
              <TimuLogo size="md" />
            </div>
            <h1 className="type-h1 text-ink">
              {mode === 'signup'
                ? isId
                  ? 'Buat akun TIMU'
                  : 'Create your TIMU account'
                : isId
                ? 'Masuk ke TIMU'
                : 'Sign in to TIMU'}
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              {isId
                ? 'Pilih peran akun Anda (Talenta atau UMKM). Peran lainnya dapat ditambahkan kapan saja jika dibutuhkan.'
                : 'Choose your account role (Talent or SME). You can add the other mode anytime inside your workspace.'}
            </p>
          </div>

          {/* Initial Role Preference */}
          <div
            role="radiogroup"
            aria-label={isId ? 'Peran awal' : 'Starting workspace role'}
            className="grid grid-cols-2 gap-2.5"
          >
            <button
              type="button"
              role="radio"
              data-testid="auth-role-talent"
              aria-checked={selectedRole === 'talent'}
              onClick={() => handleSelectRole('talent')}
              className={`flex min-h-[58px] flex-col items-start justify-center rounded-xl border p-3 text-left transition-colors ${
                selectedRole === 'talent'
                  ? 'border-brand bg-subtle text-ink'
                  : 'border-line bg-canvas text-muted hover:text-ink'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-bold">
                <UserRound className="h-4 w-4" aria-hidden="true" />
                {isId ? 'Talenta' : 'Talent'}
              </span>
              <span className="text-[11px] text-muted">
                {isId ? 'Mulai First Quest' : 'Start First Quest'}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              data-testid="auth-role-employer"
              aria-checked={selectedRole === 'employer'}
              onClick={() => handleSelectRole('employer')}
              className={`flex min-h-[58px] flex-col items-start justify-center rounded-xl border p-3 text-left transition-colors ${
                selectedRole === 'employer'
                  ? 'border-brand bg-subtle text-ink'
                  : 'border-line bg-canvas text-muted hover:text-ink'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-bold">
                <Briefcase className="h-4 w-4" aria-hidden="true" />
                {isId ? 'UMKM' : 'Business (SME)'}
              </span>
              <span className="text-[11px] text-muted">
                {isId ? 'Bonus 5 Token awal' : '5 starter Tokens'}
              </span>
            </button>
          </div>

          {/* Primary Email Form (No Google Sign-In required) */}
          <form onSubmit={handleEmailForm} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-ink mb-1">
                  {isId ? 'Nama lengkap' : 'Full name'}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isId ? 'Contoh: Aldi Pratama' : 'e.g. Aldi Pratama'}
                  className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-ink mb-1">
                {isId ? 'Alamat email' : 'Email address'}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-ink mb-1">
                {isId ? 'Kata sandi' : 'Password'}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isId ? 'Minimal 6 karakter' : 'Minimum 6 characters'}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            {statusMessage && (
              <div
                role="status"
                className="rounded-xl border border-line bg-subtle p-3 text-xs text-ink leading-relaxed"
              >
                {statusMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-brand-fg hover:bg-brand-hover transition-colors"
            >
              {submitting
                ? isId
                  ? 'Memproses...'
                  : 'Signing in...'
                : mode === 'signup'
                ? isId
                  ? 'Daftar dengan Email'
                  : 'Create Account with Email'
                : isId
                ? 'Masuk dengan Email'
                : 'Sign In with Email'}
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-line-subtle" />
            <span className="mx-3 text-xs font-medium text-muted">
              {isId ? 'atau coba akun dummy (1 klik)' : 'or try dummy accounts (1 click)'}
            </span>
            <div className="flex-grow border-t border-line-subtle" />
          </div>

          <div className="space-y-2" data-testid="demo-preset-list">
            {DEMO_PRESET_ACCOUNTS.map((preset) => {
              const Icon =
                preset.id === 'dual_mode'
                  ? Layers
                  : preset.id === 'employer_only'
                  ? Briefcase
                  : UserRound;
              const isHighlighted =
                (preset.id === 'talent_only' && selectedRole === 'talent') ||
                (preset.id === 'employer_only' && selectedRole === 'employer');

              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={submitting}
                  data-testid={`demo-preset-${preset.id}`}
                  onClick={() => handlePresetLogin(preset.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                    preset.id === 'dual_mode'
                      ? 'border-brand/40 bg-subtle hover:border-brand hover:bg-gold-soft/60'
                      : isHighlighted
                      ? 'border-gold bg-gold-soft/50 hover:bg-gold-soft'
                      : 'border-line bg-canvas hover:border-line-strong hover:bg-subtle'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      preset.id === 'dual_mode'
                        ? 'bg-brand text-brand-fg'
                        : preset.id === 'employer_only'
                        ? 'bg-ink text-surface'
                        : 'bg-gold text-gold-fg'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-ink truncate">
                        {isId ? preset.labelId : preset.labelEn}
                      </span>
                      <span className="shrink-0 rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-bold text-brand border border-line">
                        {isId ? preset.badgeId : preset.badgeEn}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted truncate">
                      {preset.email} · {isId ? preset.descId : preset.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
            <p className="text-center text-[11px] text-muted pt-0.5">
              {isId
                ? 'Bisa juga login manual dengan email di atas · Sandi: timu123'
                : 'Or sign in manually with any email above · Password: timu123'}
            </p>
          </div>

          <div className="flex items-center justify-between pt-2 text-xs text-muted border-t border-line-subtle">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {isId ? 'Dilindungi Kebijakan Privasi TIMU' : 'Protected by TIMU Privacy Rules'}
            </span>
            {mode === 'login' ? (
              <Link
                to={`/signup?role=${selectedRole}`}
                className="font-semibold text-brand hover:underline"
              >
                {isId ? 'Belum punya akun? Daftar' : 'Need an account? Sign up'}
              </Link>
            ) : (
              <Link
                to={`/login?role=${selectedRole}`}
                className="font-semibold text-brand hover:underline"
              >
                {isId ? 'Sudah punya akun? Masuk' : 'Have an account? Sign in'}
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
