import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Certificate, DownloadSimple, ShieldCheck, Wallet } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  exportMyPersonalData,
  fetchComplianceProfile,
  fetchPayoutLedgers,
  saveComplianceProfile,
} from '../lib/complianceApi';
import type { ComplianceProfile, LegalEntityType, PayoutLedgerItem } from '../types/timu';
import { formatMoney, getTierFromExp, parseMajorToMinor } from '../lib/domain';
import { EmptyState, PageErrorState, PageSkeleton } from '../components/StateBlocks';

export const TalentWalletPage: React.FC = () => {
  const {
    locale,
    currency,
    loading,
    error,
    retryLoad,
    profile,
    talentProfile,
    walletTransactions,
    skillBadges,
    certificates,
    withdrawWallet,
    sandboxTopUpWallet,
  } = useWorkspace();
  const isTestingTopUpAccount =
    (profile?.email || '').trim().toLowerCase() === 'alwansuryadi25@gmail.com';

  const [amountMajor, setAmountMajor] = useState('100000');
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [compliance, setCompliance] = useState<ComplianceProfile | null>(null);
  const [payoutLedgers, setPayoutLedgers] = useState<PayoutLedgerItem[]>([]);
  const [legalEntityType, setLegalEntityType] = useState<LegalEntityType>('individual');
  const [nikNpwp16, setNikNpwp16] = useState('');
  const [bankCode, setBankCode] = useState('BCA');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankHolderName, setBankHolderName] = useState('');
  const [pmk37Declared, setPmk37Declared] = useState(false);
  const [savingCompliance, setSavingCompliance] = useState(false);
  const [exportingData, setExportingData] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchComplianceProfile().catch(() => null),
      fetchPayoutLedgers().catch(() => []),
    ]).then(([cp, pls]) => {
      if (!active) return;
      if (cp) {
        setCompliance(cp);
        setLegalEntityType(cp.legalEntityType);
        setBankCode(cp.payoutBankCode || 'BCA');
        setBankHolderName(cp.payoutAccountHolderName || '');
        setPmk37Declared(cp.pmk37Under500mDeclared);
      }
      setPayoutLedgers(pls);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveCompliance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompliance(true);
    try {
      const updated = await saveComplianceProfile({
        legalEntityType,
        nikNpwp16: nikNpwp16.trim() || undefined,
        payoutBankCode: bankCode.trim() || undefined,
        payoutAccountNumber: bankAccountNumber.trim() || undefined,
        payoutAccountHolderName: bankHolderName.trim() || undefined,
        pmk37Under500mDeclared: pmk37Declared,
      });
      setCompliance(updated);
      setNikNpwp16('');
      setBankAccountNumber('');
      toast.success('Profil rekening Direct Payout & metadata pajak berhasil dienkripsi dan disimpan.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan profil kepatuhan.');
    } finally {
      setSavingCompliance(false);
    }
  };

  const handleExportPersonalData = async () => {
    setExportingData(true);
    try {
      const data = await exportMyPersonalData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `timu-data-pribadi-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Salinan data pribadi UU PDP berhasil diunduh.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengekspor data pribadi.');
    } finally {
      setExportingData(false);
    }
  };

  const availableMinor = useMemo(() => {
    return walletTransactions.reduce((sum, tx) => {
      if (tx.type === 'escrow_release') return sum + tx.amountMinor;
      if (tx.type === 'withdrawal' && tx.status !== 'failed') return sum - tx.amountMinor;
      return sum;
    }, 0);
  }, [walletTransactions]);

  const handleSandboxTopUp = async () => {
    setSubmitting(true);
    const res = await sandboxTopUpWallet({ amountMinor: 1_000_000 });
    setSubmitting(false);
    if (res.ok) {
      toast.success('Saldo testing +Rp1.000.000 ditambahkan ke Dompet.');
    } else {
      toast.error(res.error || 'Gagal menambah saldo testing.');
    }
  };

  const tierInfo = getTierFromExp(talentProfile?.expPoints ?? 0);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const minor = parseMajorToMinor(amountMajor, currency);

    if (currency === 'IDR' && minor < 50000) {
      const msg = 'Minimal penarikan dana adalah Rp50.000.';
      setFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }
    if (minor <= 0 || minor > availableMinor) {
      const msg = 'Nominal penarikan melebihi saldo tersedia.';
      setFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }
    if (destination.trim().length < 5) {
      const msg = 'Masukkan tujuan rekening bank atau dompet digital Anda.';
      setFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    const res = await withdrawWallet(minor, currency, destination.trim());
    setSubmitting(false);

    if (res.ok) {
      const msg = 'Permintaan tarik dana berhasil dicatat dan diproses ke rekening tujuan.';
      setFeedback({ type: 'success', text: msg });
      toast.success(msg);
      setDestination('');
    } else {
      const msg = res.error || 'Gagal memproses penarikan dana.';
      setFeedback({ type: 'error', text: msg });
      toast.error(msg);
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
          <div className="rounded-[var(--radius-lg)] border border-line-strong bg-subtle p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-normal text-emerald-800">
                Saldo Bersih 90% Tersedia
              </span>
              <Wallet className="h-5 w-5 text-emerald-800" aria-hidden="true" />
            </div>
            <p className="tabular-nums text-3xl font-extrabold text-ink">
              {formatMoney(availableMinor, currency, locale)}
            </p>
            <p className="text-xs text-muted">
              Semua nominal sudah dipotong biaya platform 10%.
            </p>
            {isTestingTopUpAccount && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSandboxTopUp()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line-strong bg-white px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
              >
                + Rp1 Jt (Testing)
              </button>
            )}
          </div>

          <form
            onSubmit={handleWithdraw}
            className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-4 shadow-xs"
          >
            <h2 className="type-h2 text-ink">Tarik Dana (Bank / E-Wallet)</h2>

            {feedback && (
              <div
                role="status"
                className={`rounded-[var(--radius-md)] border p-3 text-xs font-semibold ${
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
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 tabular-nums text-sm font-bold text-ink"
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
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || availableMinor <= 0}
              className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-brand px-4 text-sm font-bold text-brand-fg hover:bg-brand-hover"
            >
              {submitting ? 'Memproses Penarikan...' : 'Ajukan Direct Payout (Saldo Lama)'}
            </button>
          </form>

          {/* Direct Payout Bank & Tax KYC Form (PBI 10/2025, PMK 37/2025, UU PDP Crypto-Shredding) */}
          <form
            onSubmit={handleSaveCompliance}
            className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-3.5 shadow-xs"
          >
            <div>
              <h2 className="type-h2 text-ink">Rekening Direct Payout &amp; Pajak</h2>
              <p className="mt-0.5 text-xs text-muted">
                Bagian 90% proyek langsung dikirim via PJP berizin (PBI 10/2025). Data dienkripsi
                DEK per pengguna (UU PDP / PP 33/2026).
              </p>
            </div>

            {compliance && (
              <div className="rounded-[var(--radius-md)] bg-canvas border border-line-subtle p-3 text-xs space-y-1">
                <p className="text-muted">
                  Status Rekening:{' '}
                  <strong className="text-ink tabular-nums">
                    {compliance.payoutBankCode && compliance.payoutAccountMasked
                      ? `${compliance.payoutBankCode} ${compliance.payoutAccountMasked}`
                      : 'Belum diisi'}
                  </strong>
                </p>
                <p className="text-muted">
                  NIK/NPWP 16 Digit:{' '}
                  <strong className="text-ink tabular-nums">
                    {compliance.nikNpwpMasked || 'Belum diisi'}
                  </strong>
                </p>
                <p className="text-muted">
                  Akumulasi Bruto Tahun Ini:{' '}
                  <strong className="text-ink tabular-nums">
                    {formatMoney(compliance.annualGrossMinor, 'IDR', locale)}
                  </strong>
                </p>
              </div>
            )}

            <div>
              <label htmlFor="tal-entity" className="block text-xs font-bold text-ink mb-1">
                Subjek Hukum Pajak
              </label>
              <select
                id="tal-entity"
                value={legalEntityType}
                onChange={(e) => setLegalEntityType(e.target.value as LegalEntityType)}
                className="w-full min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-sm text-ink"
              >
                <option value="individual">Orang Pribadi (Freelancer)</option>
                <option value="company_cv">Badan Usaha (CV)</option>
                <option value="company_pt">Badan Usaha (PT)</option>
              </select>
            </div>

            <div>
              <label htmlFor="tal-nik" className="block text-xs font-bold text-ink mb-1">
                NIK / NPWP 16 Digit (opsional jika sudah terisi)
              </label>
              <input
                id="tal-nik"
                type="text"
                inputMode="numeric"
                maxLength={16}
                value={nikNpwp16}
                onChange={(e) => setNikNpwp16(e.target.value)}
                placeholder="16 digit angka (contoh: 3273010101010001)"
                className="w-full min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 tabular-nums text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="tal-bank" className="block text-xs font-bold text-ink mb-1">
                  Kode Bank / E-Wallet
                </label>
                <select
                  id="tal-bank"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="w-full min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-sm text-ink"
                >
                  <option value="BCA">BCA</option>
                  <option value="MANDIRI">MANDIRI</option>
                  <option value="BRI">BRI</option>
                  <option value="BNI">BNI</option>
                  <option value="BSI">BSI</option>
                  <option value="PERMATA">PERMATA</option>
                  <option value="GOPAY">GOPAY</option>
                  <option value="OVO">OVO</option>
                  <option value="DANA">DANA</option>
                </select>
              </div>
              <div>
                <label htmlFor="tal-acct" className="block text-xs font-bold text-ink mb-1">
                  No. Rekening / HP
                </label>
                <input
                  id="tal-acct"
                  type="text"
                  inputMode="numeric"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="6-24 digit angka"
                  className="w-full min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 tabular-nums text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tal-holder" className="block text-xs font-bold text-ink mb-1">
                Nama Pemilik Rekening
              </label>
              <input
                id="tal-holder"
                type="text"
                value={bankHolderName}
                onChange={(e) => setBankHolderName(e.target.value)}
                placeholder="Sesuai buku tabungan / e-wallet"
                className="w-full min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-sm text-ink"
              />
            </div>

            {legalEntityType === 'individual' && (
              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-line bg-canvas p-3 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={pmk37Declared}
                  onChange={(e) => setPmk37Declared(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand"
                />
                <span>
                  Surat Pernyataan PMK 37/2025: Peredaran bruto usaha tahun berjalan saya belum melebihi
                  Rp500.000.000.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={savingCompliance}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] bg-brand px-4 text-sm font-bold text-brand-fg hover:bg-brand-hover"
            >
              {savingCompliance ? 'Menyimpan...' : 'Simpan Profil Rekening & Pajak'}
            </button>

            <button
              type="button"
              disabled={exportingData}
              onClick={() => void handleExportPersonalData()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line bg-canvas px-4 text-xs font-bold text-ink hover:bg-subtle"
            >
              <DownloadSimple className="h-4 w-4" aria-hidden="true" />
              {exportingData
                ? 'Menyiapkan Arsip Data...'
                : 'Unduh Salinan Data Pribadi (UU PDP / PP 33/2026)'}
            </button>
          </form>
        </div>

        {/* Right: Mutasi Dompet, Tier & Galeri Skill Badges / Sertifikat */}
        <div className="lg:col-span-7 space-y-6">
          {/* Tier & EXP Card */}
          <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-muted">Level &amp; Progres Talenta</p>
                <h2 className="font-display text-lg font-extrabold text-ink">
                  <span className="tabular-nums">Lv {tierInfo.level}</span> ·{' '}
                  {locale === 'id' ? tierInfo.labelId : tierInfo.labelEn}
                </h2>
              </div>
              <span className="tabular-nums rounded-lg bg-primary-soft px-3 py-1 text-xs font-bold text-brand">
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
                      className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-line bg-primary-soft px-3 py-1 text-xs font-bold text-brand"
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
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-3">
              <h2 className="type-h2 text-ink">Sertifikat Penyelesaian Terverifikasi</h2>
              <div className="space-y-2">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line bg-canvas p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{cert.projectTitle}</p>
                      <p className="tabular-nums text-xs text-muted">
                        {cert.verificationCode} · {cert.businessName}
                      </p>
                    </div>
                    <Link
                      to={`/verify/${encodeURIComponent(cert.verificationCode)}`}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] bg-emerald-soft px-3 text-xs font-bold text-emerald-accent"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Lihat QR
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direct Payout Ledgers (PBI 10/2025) */}
          {payoutLedgers.length > 0 && (
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-h2 text-ink">Riwayat Direct Payout PJP (90%)</h2>
                <span className="rounded-[var(--radius-sm)] bg-emerald-soft px-2.5 py-0.5 text-[11px] font-bold text-emerald-ink">
                  PBI 10/2025
                </span>
              </div>
              <div className="space-y-2">
                {payoutLedgers.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        Kontrak #{pl.contractId} · {pl.provider}
                      </p>
                      <p className="text-xs text-muted">
                        {pl.destinationMasked ? `${pl.destinationMasked} · ` : ''}
                        Status: {pl.status}
                        {pl.pph22WithheldMinor > 0
                          ? ` · PPh 22: ${formatMoney(pl.pph22WithheldMinor, pl.currency, locale)}`
                          : ''}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 text-sm font-bold text-emerald-accent">
                      + {formatMoney(pl.netTalentMinor, pl.currency, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Wallet Ledger */}
          <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-3">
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
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-3.5"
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
                        className={`tabular-nums shrink-0 text-sm font-bold ${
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
