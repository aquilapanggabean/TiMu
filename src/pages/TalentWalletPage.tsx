import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Certificate, ShieldCheck, Wallet } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatMoney, getTierFromExp, parseMajorToMinor } from '../lib/domain';
import { EmptyState, PageErrorState, PageSkeleton } from '../components/StateBlocks';

export const TalentWalletPage: React.FC = () => {
  const {
    locale,
    currency,
    loading,
    error,
    retryLoad,
    talentProfile,
    walletTransactions,
    skillBadges,
    certificates,
    withdrawWallet,
  } = useWorkspace();

  const [amountMajor, setAmountMajor] = useState('100000');
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const availableMinor = useMemo(() => {
    return walletTransactions.reduce((sum, tx) => {
      if (tx.type === 'escrow_release') return sum + tx.amountMinor;
      if (tx.type === 'withdrawal' && tx.status !== 'failed') return sum - tx.amountMinor;
      return sum;
    }, 0);
  }, [walletTransactions]);

  const tierInfo = getTierFromExp(talentProfile?.expPoints ?? 0);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const minor = parseMajorToMinor(amountMajor, currency);

    if (currency === 'IDR' && minor < 50000) {
      setFeedback({ type: 'error', text: 'Minimal penarikan dana adalah Rp50.000.' });
      return;
    }
    if (minor <= 0 || minor > availableMinor) {
      setFeedback({ type: 'error', text: 'Nominal penarikan melebihi saldo tersedia.' });
      return;
    }
    if (destination.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: 'Masukkan tujuan rekening bank atau dompet digital Anda.',
      });
      return;
    }

    setSubmitting(true);
    const res = await withdrawWallet(minor, currency, destination.trim());
    setSubmitting(false);

    if (res.ok) {
      setFeedback({
        type: 'success',
        text: 'Permintaan tarik dana berhasil dicatat dan diproses ke rekening tujuan.',
      });
      setDestination('');
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal memproses penarikan dana.' });
    }
  };

  if (loading) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={() => void retryLoad()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="type-h1 text-ink">Dompet Penghasilan &amp; Lencana</h1>
        <p className="mt-1 text-sm text-muted">
          Penghasilan bersih 90% dari kontrak Escrow yang selesai langsung dapat ditarik ke bank
          atau e-wallet (minimal Rp50.000).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Saldo Bersih 90% & Form Penarikan */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-[#86EFAC] dark:border-[#166534] bg-[#ECFDF5] dark:bg-[#052E16] p-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#047857] dark:text-[#A3E635]">
                Saldo Bersih 90% Tersedia
              </span>
              <Wallet className="h-5 w-5 text-[#047857] dark:text-[#A3E635]" aria-hidden="true" />
            </div>
            <p className="font-mono-num text-3xl font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">
              {formatMoney(availableMinor, currency, locale)}
            </p>
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
              Semua nominal sudah dipotong biaya platform 10%.
            </p>
          </div>

          <form
            onSubmit={handleWithdraw}
            className="rounded-2xl border border-line bg-surface p-5 space-y-4 shadow-xs"
          >
            <h2 className="type-h2 text-ink">Tarik Dana (Bank / E-Wallet)</h2>

            {feedback && (
              <div
                role="status"
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  feedback.type === 'success'
                    ? 'border-[#86EFAC] bg-status-success-bg text-status-success-text'
                    : 'border-status-error-text/30 bg-status-error-bg text-status-error-text'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div>
              <label htmlFor="withdraw-amount" className="block text-sm font-semibold text-ink mb-1">
                Nominal Tarik Dana ({currency}, min. Rp50.000)
              </label>
              <input
                id="withdraw-amount"
                type="number"
                min={50000}
                step={10000}
                required
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 font-mono-num text-sm font-bold text-ink"
              />
            </div>

            <div>
              <label htmlFor="withdraw-dest" className="block text-sm font-semibold text-ink mb-1">
                Rekening Bank atau E-Wallet Tujuan
              </label>
              <input
                id="withdraw-dest"
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Contoh: BCA 1234567890 a.n. Nama Anda"
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || availableMinor <= 0}
              className="w-full min-h-[48px] rounded-xl bg-brand px-4 text-sm font-bold text-brand-fg hover:bg-brand-hover"
            >
              {submitting ? 'Memproses Penarikan...' : 'Ajukan Tarik Dana'}
            </button>
          </form>
        </div>

        {/* Right: Mutasi Dompet, Tier & Galeri Skill Badges / Sertifikat */}
        <div className="lg:col-span-7 space-y-6">
          {/* Tier & EXP Card */}
          <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-muted">Level &amp; Progres Talenta</p>
                <h2 className="font-display text-lg font-extrabold text-ink">
                  <span className="font-mono-num">Lv {tierInfo.level}</span> ·{' '}
                  {locale === 'id' ? tierInfo.labelId : tierInfo.labelEn}
                </h2>
              </div>
              <span className="font-mono-num rounded-lg bg-primary-soft px-3 py-1 text-xs font-bold text-brand">
                {talentProfile?.expPoints ?? 0} EXP
              </span>
            </div>

            {skillBadges.length > 0 && (
              <div className="pt-2 border-t border-line-subtle">
                <p className="text-xs font-semibold text-muted mb-2">
                  Lencana Keahlian Tervalidasi
                </p>
                <div className="flex flex-wrap gap-2">
                  {skillBadges.map((b) => (
                    <span
                      key={b.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-primary-soft px-3 py-1 text-xs font-bold text-brand"
                    >
                      <Certificate className="h-3.5 w-3.5" aria-hidden="true" />
                      {b.badgeName}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Certificates */}
          {certificates.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
              <h2 className="type-h2 text-ink">Sertifikat Penyelesaian Terverifikasi</h2>
              <div className="space-y-2">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{cert.projectTitle}</p>
                      <p className="font-mono-num text-xs text-muted">
                        {cert.verificationCode} · {cert.businessName}
                      </p>
                    </div>
                    <Link
                      to={`/verify/${encodeURIComponent(cert.verificationCode)}`}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-soft px-3 text-xs font-bold text-emerald-accent"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Lihat QR
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Wallet Ledger */}
          <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
            <h2 className="type-h2 text-ink">Riwayat Mutasi Dompet</h2>
            {walletTransactions.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
                title="Belum ada transaksi dompet"
                description="Selesaikan proyek Escrow pertama Anda untuk menerima pembayaran bersih 90%."
                actionLabel="Cari Proyek Tersedia"
                onAction={() => (window.location.href = '/talent/opportunities')}
              />
            ) : (
              <div className="space-y-2.5">
                {walletTransactions.map((tx) => {
                  const isIn = tx.type === 'escrow_release';
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-line-subtle bg-canvas p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            isIn
                              ? 'bg-emerald-soft text-emerald-accent'
                              : 'bg-gold-soft text-gold-soft-fg'
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {tx.description}
                          </p>
                          <p className="text-xs text-muted">
                            {tx.payoutDestination ? `${tx.payoutDestination} · ` : ''}
                            {tx.status}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono-num shrink-0 text-sm font-bold ${
                          isIn ? 'text-emerald-accent' : 'text-ink'
                        }`}
                      >
                        {isIn ? '+' : '-'} {formatMoney(tx.amountMinor, tx.currency, locale)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
