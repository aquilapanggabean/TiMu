import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Crown,
  PencilSimple as Edit3,
  ShieldCheck,
  SignOut as LogOut,
  UserCircle as UserRound,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchComplianceProfile, saveComplianceProfile } from '../lib/complianceApi';
import type { ComplianceProfile, LegalEntityType, WorkspaceMode } from '../types/timu';
import {
  TOKEN_PACKS,
  formatMoney,
  getSubscriptionPriceMinor,
  getTokenPackPriceMinor,
  isDualModeAccount,
} from '../lib/domain';
import { DualModeSwitcher } from '../components/DualModeSwitcher';
import { DeleteAccountSection } from '../components/DeleteAccountSection';
import { EscrowDummyModal } from '../components/EscrowDummyModal';
import { preloadMidtransSnapScript } from '../lib/midtransSnap';
import { Modal } from '../components/Modal';
import { RoleActivationModal } from '../components/RoleActivationModal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';

export const EmployerBillingPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    locale,
    currency,
    loading,
    error,
    retryLoad,
    profile,
    employerProfile,
    paymentProviders,
    isDemoWorkspace,
    tokenLedger,
    buyTokenPack,
    sandboxTopUpWallet,
    activateSubscription,
    saveEmployerProfile,
    switchMode,
    logout,
  } = useWorkspace();

  const isId = locale === 'id';
  const isTestingTopUpAccount =
    (profile?.email || '').trim().toLowerCase() === 'alwansuryadi25@gmail.com';
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addRoleTarget, setAddRoleTarget] = useState<WorkspaceMode | null>(null);
  const [businessName, setBusinessName] = useState(employerProfile?.businessName || 'Kopi Senja');
  const [industry, setIndustry] = useState(employerProfile?.industry || 'Food & Beverage');
  const [compliance, setCompliance] = useState<ComplianceProfile | null>(null);
  const [taxEntityType, setTaxEntityType] = useState<LegalEntityType>('individual');
  const [taxNikNpwp, setTaxNikNpwp] = useState('');
  const [taxAddress, setTaxAddress] = useState('');
  const [savingTax, setSavingTax] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchComplianceProfile()
      .then((cp) => {
        if (!active) return;
        setCompliance(cp);
        setTaxEntityType(cp.legalEntityType);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSaveEmployerTax = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTax(true);
    try {
      const updated = await saveComplianceProfile({
        legalEntityType: taxEntityType,
        nikNpwp16: taxNikNpwp.trim() || undefined,
        taxAddress: taxAddress.trim() || undefined,
      });
      setCompliance(updated);
      setTaxNikNpwp('');
      setTaxAddress('');
      toast.success('Profil pajak UMKM berhasil dienkripsi dan diperbarui.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui profil pajak UMKM.');
    } finally {
      setSavingTax(false);
    }
  };
  const [city, setCity] = useState(employerProfile?.city || 'Bandung');
  const [timezone, setTimezone] = useState(employerProfile?.timezone || 'UTC+7');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [dummyCheckout, setDummyCheckout] = useState<{
    title: string;
    subtitle: string;
    amountMinor: number;
    run: () => Promise<{ ok: boolean; error?: string }>;
  } | null>(null);

  const useMidtransSnap =
    Boolean(paymentProviders?.midtransClientKey && paymentProviders?.asyncSnap) &&
    !isDemoWorkspace &&
    currency === 'IDR';

  useEffect(() => {
    if (useMidtransSnap && paymentProviders?.midtransClientKey) {
      preloadMidtransSnapScript(paymentProviders.midtransClientKey, paymentProviders.isSandbox);
    }
  }, [useMidtransSnap, paymentProviders?.midtransClientKey, paymentProviders?.isSandbox]);

  const handleBuyPack = (packId: 'pack_1' | 'pack_5' | 'pack_15') => {
    const pack = TOKEN_PACKS.find((p) => p.id === packId) || TOKEN_PACKS[0];
    const amountMinor = getTokenPackPriceMinor(pack, currency);
    setFeedback(null);

    const runBuy = async () => {
      setBusy(true);
      try {
        const res = await buyTokenPack(packId, currency);
        if (res.ok) {
          setFeedback({ type: 'success', text: 'Token berhasil ditambahkan ke saldo UMKM.' });
          toast.success(`${pack.tokens} Token berhasil ditambahkan ke saldo UMKM.`);
        } else {
          setFeedback({ type: 'error', text: res.error || 'Gagal menambah saldo Token.' });
        }
        return res;
      } finally {
        setBusy(false);
      }
    };

    if (useMidtransSnap) {
      void runBuy();
      return;
    }

    setDummyCheckout({
      title: `Isi Saldo · ${pack.tokens} Token UMKM`,
      subtitle: 'Pembayaran Token UMKM diproses langsung melalui Midtrans / Mode Demo.',
      amountMinor,
      run: runBuy,
    });
  };

  const handlePlan = (planType: 'employer_premium' | 'verification_badge') => {
    const amountMinor = getSubscriptionPriceMinor(planType, currency);
    setFeedback(null);

    const runPlan = async () => {
      setBusy(true);
      try {
        const res = await activateSubscription(planType, currency, 'employer');
        if (res.ok) {
          setFeedback({ type: 'success', text: 'Paket berhasil diaktifkan.' });
          toast.success('Paket berhasil diaktifkan.');
        } else {
          setFeedback({ type: 'error', text: res.error || 'Gagal mengaktifkan paket.' });
        }
        return res;
      } finally {
        setBusy(false);
      }
    };

    if (useMidtransSnap) {
      void runPlan();
      return;
    }

    setDummyCheckout({
      title:
        planType === 'employer_premium'
          ? 'Aktivasi UMKM Prioritas'
          : 'Aktivasi Lencana Terverifikasi',
      subtitle: 'Aktivasi paket diproses langsung di dalam aplikasi TiMu.',
      amountMinor,
      run: runPlan,
    });
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await saveEmployerProfile({
      businessName: businessName.trim(),
      industry: industry.trim(),
      city: city.trim(),
      timezone: timezone.trim(),
    });
    setBusy(false);
    if (res.ok) {
      setEditOpen(false);
      setFeedback({
        type: 'success',
        text: isId ? 'Profil usaha diperbarui.' : 'Business profile updated.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Unable to save business profile.' });
    }
  };

  const handleModeSwitch = async (next: WorkspaceMode) => {
    const ok = await switchMode(next);
    if (!ok) {
      setAddRoleTarget(next);
      return;
    }
    if (next === 'talent') navigate('/talent/dashboard');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (loading && !employerProfile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="type-h1 text-ink">
          {isId ? 'Profil, Token & Pengaturan UMKM' : 'Employer Profile, Tokens & Settings'}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {isId
            ? 'Kelola identitas bisnis, saldo Token, paket prioritas, dan preferensi akun Anda.'
            : 'Manage your business identity, Token balance, upgrade plans, and workspace preferences.'}
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[var(--radius-lg)] px-4 py-3 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-status-success-bg text-status-success-text'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 1. Identity Header Card + 2. Dual-Mode Switcher */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <section className="md:col-span-7 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand ring-2 ring-brand-fresh text-brand-fg">
              <UserRound className="h-8 w-8" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-extrabold text-ink">
                {employerProfile?.businessName || profile?.fullName || 'Usaha UMKM'}
              </h2>
              <p className="text-xs text-muted">
                {employerProfile?.industry} · {employerProfile?.city}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-[var(--radius-sm)] bg-brand px-3 py-0.5 text-xs font-semibold text-brand-fg">
                  {isId ? 'UMKM' : 'Employer (SME)'}
                </span>
                {employerProfile?.isVerified && (
                  <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink">
                    <ShieldCheck className="h-3.5 w-3.5 text-brand-fresh" aria-hidden="true" />
                    {isId ? 'Terverifikasi' : 'Verified'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-4 text-xs font-bold text-ink hover:bg-subtle"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            {isId ? 'Edit Profil' : 'Edit Profile'}
          </button>
        </section>

        <section className="md:col-span-5 flex flex-col justify-center rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              {isId ? 'Mode Ruang Kerja' : 'Workspace Mode'}
            </h2>
            <p className="text-xs text-muted">
              {isDualModeAccount(profile)
                ? isId
                  ? 'Kedua mode aktif. Pindah langsung antara Talenta dan UMKM.'
                  : 'Both modes active. Switch cleanly between Talent and Employer workspaces.'
                : isId
                ? 'Akun ini saat ini khusus mode UMKM. Tambahkan mode Pencari Kerja kapan saja jika ingin melamar proyek.'
                : 'This account is currently SME-only. Add Job Seeker mode anytime to apply for projects.'}
            </p>
          </div>
          <DualModeSwitcher
            mode="employer"
            onChange={handleModeSwitch}
            onRequestAddRole={(role) => setAddRoleTarget(role)}
          />
          <RoleActivationModal
            targetRole={addRoleTarget}
            onClose={() => setAddRoleTarget(null)}
            onActivated={(role) => {
              setAddRoleTarget(null);
              navigate(role === 'talent' ? '/talent/first-quest' : '/employer/discover');
            }}
          />
        </section>
      </div>

      {/* 3. Financial, Token Packs, Plans & Ledger */}
      <section className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-gold-soft font-display text-lg font-extrabold text-gold-soft-fg">
              T
            </span>
            <div>
              <p className="text-xs font-medium text-muted">{isId ? 'Saldo Token Aktif' : 'Current Token Balance'}</p>
              <p className="font-display text-2xl font-extrabold text-ink tabular-nums">
                {employerProfile?.tokenBalance ?? 0} {isId ? 'Token' : 'Tokens'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isTestingTopUpAccount && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    const res = await sandboxTopUpWallet({ amountMinor: 0, addTokens: 50 });
                    setBusy(false);
                    if (res.ok) {
                      toast.success('Saldo testing +50 Token UMKM ditambahkan.');
                    } else {
                      toast.error(res.error || 'Gagal menambah token testing.');
                    }
                  })();
                }}
                className="min-h-[44px] rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft px-4 text-xs font-extrabold text-brand hover:bg-brand hover:text-brand-fg transition-colors"
              >
                +50 Token (Testing)
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => handleBuyPack('pack_5')}
              className="min-h-[44px] rounded-[var(--radius-md)] bg-gold px-5 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
            >
              {isId ? '+ Isi 5 Token' : '+ Top Up 5 Tokens'}
            </button>
          </div>
        </div>

        {/* Token Usage Guide: 1 Token vs 5 Token vs 10 Token */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--radius-lg)] border border-line bg-subtle p-3.5">
            <p className="text-xs font-extrabold text-ink">
              {isId ? 'Jemput Bola / Buka Kontak · 1 Token' : 'Talent Outreach · 1 Token'}
            </p>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {isId
                ? '1 Token per talenta untuk membuka identitas lengkap & ruang Chat langsung. Auto-Refund 100% jika tidak direspons atau tidak sepakat.'
                : '1 Token per talent to reveal full identity & open direct Chat. 100% Auto-Refund if unanswered or no agreement.'}
            </p>
          </div>
          <div className="rounded-[var(--radius-lg)] border border-line bg-subtle p-3.5">
            <p className="text-xs font-extrabold text-ink">
              {isId ? 'Proyek Individu (Kuota 1 Orang) · 5 Token' : 'Individual Project (Quota 1) · 5 Tokens'}
            </p>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {isId
                ? '5 Token per proyek untuk menayangkan proyek individu ber-Escrow dan membuka seluruh pelamar otomatis.'
                : '5 Tokens per project to publish a solo Escrow project and reveal all applicants automatically.'}
            </p>
          </div>
          <div className="rounded-[var(--radius-lg)] border border-line bg-subtle p-3.5">
            <p className="text-xs font-extrabold text-ink">
              {isId ? 'Proyek Tim (Kuota > 1 Orang) · 10 Token' : 'Team Project (Quota > 1) · 10 Tokens'}
            </p>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {isId
                ? '10 Token per proyek untuk proyek tim (>1 orang) atau lowongan Part-Time/Full-Time; semua pelamar langsung terbuka penuh.'
                : '10 Tokens per project for team projects (>1 talent) or Part-Time/Full-Time roles; all applicants open automatically.'}
            </p>
          </div>
        </div>

        {/* Token Packs Grid */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-muted">{isId ? 'Paket Isi Ulang Token' : 'Token Top-Up Packs'}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {TOKEN_PACKS.map((pack) => {
              const price = getTokenPackPriceMinor(pack, currency);
              const usageCopy =
                pack.id === 'pack_1'
                  ? isId
                    ? 'Cukup untuk 1× Jemput Bola talenta'
                    : 'Good for 1× Talent Unlock'
                  : pack.id === 'pack_5'
                  ? isId
                    ? 'Cukup untuk 1× Proyek Satuan atau 5× Jemput Bola'
                    : 'Good for 1× Solo Project or 5× Talent Unlocks'
                  : isId
                  ? 'Cukup untuk 1× Lowongan Tim/Part-Time + 1× Proyek Satuan'
                  : 'Good for 1× Team/Role Post + 1× Solo Project';

              return (
                <button
                  key={pack.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleBuyPack(pack.id)}
                  className="flex items-center justify-between sm:flex-col sm:items-start rounded-[var(--radius-lg)] border border-line bg-canvas p-4 text-left transition-colors hover:border-line-strong hover:bg-subtle/60"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-display text-base font-extrabold text-ink">
                        {pack.tokens} {pack.tokens === 1 ? 'Token' : isId ? 'Token' : 'Tokens'}
                      </p>
                      {pack.savingsLabel && (
                        <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[11px] font-bold text-brand">
                          {pack.savingsLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted leading-snug">{usageCopy}</p>
                  </div>
                  <p className="sm:mt-3 font-bold text-brand tabular-nums">
                    {formatMoney(price, currency, locale)}
                  </p>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            {isId
              ? 'Token UMKM merupakan kuota hak akses fitur SaaS prabayar (utility service credits) non-tunai untuk membuka profil Blind Discovery dan menayangkan proyek—bukan instrumen uang elektronik (PBI 10/2025).'
              : 'SME Tokens are prepaid non-cash SaaS utility service credits—not e-money.'}
          </p>
        </div>

        {/* UMKM Tax Metadata (PSAK 115 / PMK 168/2023 / PMK 131/2024) */}
        <form
          onSubmit={handleSaveEmployerTax}
          className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-ink">
                Profil Pajak UMKM (NIK / NPWP 16 Digit &amp; Subjek Hukum)
              </h3>
              <p className="text-xs text-muted">
                Dipakai untuk memisahkan Invoice Jasa Talenta dan Kuitansi Biaya Platform 10% (PSAK
                115 / Coretax).
              </p>
            </div>
            {compliance?.nikNpwpMasked && (
              <span className="tabular-nums rounded-lg bg-subtle px-2.5 py-1 text-xs font-bold text-ink">
                {compliance.legalEntityType} · {compliance.nikNpwpMasked}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              aria-label="Subjek Hukum UMKM"
              value={taxEntityType}
              onChange={(e) => setTaxEntityType(e.target.value as LegalEntityType)}
              className="min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-sm text-ink"
            >
              <option value="individual">UMKM Orang Pribadi</option>
              <option value="company_cv">Badan Usaha (CV)</option>
              <option value="company_pt">Badan Usaha (PT)</option>
            </select>
            <input
              type="text"
              inputMode="numeric"
              maxLength={16}
              value={taxNikNpwp}
              onChange={(e) => setTaxNikNpwp(e.target.value)}
              placeholder="NIK / NPWP 16 digit"
              className="min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 tabular-nums text-sm text-ink"
            />
            <input
              type="text"
              value={taxAddress}
              onChange={(e) => setTaxAddress(e.target.value)}
              placeholder="Alamat korespondensi pajak"
              className="min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingTax}
              className="min-h-[40px] rounded-[var(--radius-md)] bg-brand px-4 text-xs font-bold text-brand-fg hover:bg-brand-hover"
            >
              {savingTax ? 'Menyimpan...' : 'Simpan Metadata Pajak UMKM'}
            </button>
          </div>
        </form>

        {/* Upgrades Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-line bg-subtle p-4 space-y-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
                <Crown className="h-4 w-4 text-gold-soft-fg" aria-hidden="true" />
                {isId ? 'Prioritas UMKM' : 'SME Priority Plan'}
              </p>
              <p className="mt-1 text-xs text-muted">
                {isId
                  ? 'Lowongan tampil di urutan teratas + bonus 5 Token bulanan.'
                  : 'Top search placement for projects + 5 monthly bonus Tokens.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy || employerProfile?.isPremium}
              onClick={() => handlePlan('employer_premium')}
              className="min-h-[42px] w-full rounded-[var(--radius-md)] bg-brand text-xs font-bold text-brand-fg hover:bg-brand-hover"
            >
              {employerProfile?.isPremium
                ? isId
                  ? 'Aktif'
                  : 'Active'
                : `${formatMoney(getSubscriptionPriceMinor('employer_premium', currency), currency, locale)} / ${
                    isId ? 'bln' : 'mo'
                  }`}
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-line bg-subtle p-4 space-y-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
                <ShieldCheck className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                {isId ? 'Lencana Terverifikasi UMKM' : 'Verification Badge'}
              </p>
              <p className="mt-1 text-xs text-muted">
                {isId
                  ? 'Tingkatkan kepercayaan pelamar dengan tanda verifikasi bisnis resmi.'
                  : 'Increase applicant trust with a verified business badge.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy || employerProfile?.isVerified}
              onClick={() => handlePlan('verification_badge')}
              className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-line-strong bg-surface text-xs font-bold text-ink hover:bg-canvas"
            >
              {employerProfile?.isVerified
                ? isId
                  ? 'Terverifikasi'
                  : 'Verified'
                : `${formatMoney(getSubscriptionPriceMinor('verification_badge', currency), currency, locale)} / ${
                    isId ? 'bln' : 'mo'
                  }`}
            </button>
          </div>
        </div>

        {/* Token Ledger */}
        {tokenLedger.length > 0 && (
          <div className="space-y-2 border-t border-line pt-5">
            <h3 className="text-xs font-bold text-muted">{isId ? 'Riwayat Token' : 'Token Ledger'}</h3>
            <div className="divide-y divide-line">
              {tokenLedger.slice(0, 6).map((entry) => (
                <div key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="text-ink">{entry.reason}</span>
                  <span
                    className={`font-bold tabular-nums ${
                      entry.delta > 0 ? 'text-status-success-text' : 'text-status-error-text'
                    }`}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. App Preferences & Restrained Sign Out */}
      <section className="rounded-[var(--radius-lg)] border border-line bg-surface divide-y divide-line overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <span className="text-sm font-semibold text-ink">Bahasa &amp; Mata Uang</span>
          <span className="text-xs font-semibold text-muted">
            Bahasa Indonesia · IDR (Rp)
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs text-muted">
          <div className="flex flex-wrap gap-4">
            <Link to="/legal/terms" className="hover:text-ink">
              {isId ? 'Syarat & Ketentuan' : 'Terms'}
            </Link>
            <Link to="/legal/privacy" className="hover:text-ink">
              {isId ? 'Privasi' : 'Privacy'}
            </Link>
            <Link to="/legal/escrow-policy" className="hover:text-ink">
              {isId ? 'Kebijakan Escrow' : 'Escrow Policy'}
            </Link>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line px-4 text-xs font-bold text-muted hover:border-line-strong hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {isId ? 'Keluar' : 'Sign Out'}
          </button>
        </div>
      </section>

      <DeleteAccountSection />

      {/* Edit Business Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={isId ? 'Edit Profil Usaha' : 'Edit Business Profile'}
      >
        <form onSubmit={handleSaveBusiness} className="space-y-4">
          <div>
            <label htmlFor="biz-name" className="block text-xs font-bold text-ink mb-1.5">
              {isId ? 'Nama Usaha / UMKM' : 'Business Name'}
            </label>
            <input
              id="biz-name"
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="biz-ind" className="block text-xs font-bold text-ink mb-1.5">
              {isId ? 'Bidang Industri' : 'Industry'}
            </label>
            <input
              id="biz-ind"
              type="text"
              required
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="biz-city" className="block text-xs font-bold text-ink mb-1.5">
                {isId ? 'Kota' : 'City'}
              </label>
              <input
                id="biz-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="biz-tz" className="block text-xs font-bold text-ink mb-1.5">
                {isId ? 'Zona Waktu' : 'Timezone'}
              </label>
              <input
                id="biz-tz"
                type="text"
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {busy ? (isId ? 'Menyimpan...' : 'Saving...') : isId ? 'Simpan Perubahan' : 'Save Changes'}
          </button>
        </form>
      </Modal>

      <EscrowDummyModal
        open={Boolean(dummyCheckout)}
        onClose={() => setDummyCheckout(null)}
        title={dummyCheckout?.title || 'Pembayaran UMKM'}
        subtitle={dummyCheckout?.subtitle}
        amountMinor={dummyCheckout?.amountMinor || 0}
        showEscrowSplit={false}
        onConfirm={async () => {
          if (!dummyCheckout) return { ok: false };
          return dummyCheckout.run();
        }}
      />
    </div>
  );
};
