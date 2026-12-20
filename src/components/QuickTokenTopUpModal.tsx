import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CircleNotch,
  Coins,
  ShieldCheck,
  Sparkle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatMoney, getTokenPackPriceMinor, TOKEN_PACKS } from '../lib/domain';
import { preloadMidtransSnapScript } from '../lib/midtransSnap';
import { Modal } from './Modal';
import { EscrowDummyModal } from './EscrowDummyModal';
import { Badge } from './ui/badge';

interface QuickTokenTopUpModalProps {
  open: boolean;
  onClose: () => void;
  neededTokens?: number;
}

export const QuickTokenTopUpModal: React.FC<QuickTokenTopUpModalProps> = ({
  open,
  onClose,
  neededTokens,
}) => {
  const {
    locale,
    currency,
    employerProfile,
    paymentProviders,
    isDemoWorkspace,
    buyTokenPack,
  } = useWorkspace();

  const [busyPackId, setBusyPackId] = useState<'pack_1' | 'pack_5' | 'pack_15' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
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
    if (open && paymentProviders?.midtransClientKey) {
      preloadMidtransSnapScript(paymentProviders.midtransClientKey, paymentProviders.isSandbox);
    }
    if (open) {
      setFeedback(null);
    }
  }, [open, paymentProviders?.midtransClientKey, paymentProviders?.isSandbox]);

  const currentBalance = employerProfile?.tokenBalance ?? 0;

  const handleSelectPack = (packId: 'pack_1' | 'pack_5' | 'pack_15') => {
    const pack = TOKEN_PACKS.find((p) => p.id === packId) || TOKEN_PACKS[0];
    const amountMinor = getTokenPackPriceMinor(pack, currency);
    setFeedback(null);

    const runBuy = async () => {
      setBusyPackId(packId);
      try {
        const res = await buyTokenPack(packId, currency);
        if (res.ok) {
          toast.success(`${pack.tokens} Token berhasil ditambahkan ke saldo UMKM.`);
          setFeedback({
            type: 'success',
            text: `+${pack.tokens} Token berhasil masuk ke saldo Anda!`,
          });
          window.setTimeout(() => onClose(), 600);
        } else {
          setFeedback({ type: 'error', text: res.error || 'Gagal membeli paket Token.' });
        }
        return res;
      } finally {
        setBusyPackId(null);
      }
    };

    if (useMidtransSnap) {
      // Close Radix modal before opening Midtrans Snap so focus-trap cannot block Snap iframe
      onClose();
      toast.info('Membuka jendela pembayaran Midtrans untuk isi saldo Token...');
      void runBuy();
      return;
    }

    setDummyCheckout({
      title: `Isi Saldo · ${pack.tokens} Token UMKM`,
      subtitle: 'Pembayaran Token UMKM diproses langsung di dalam aplikasi TiMu.',
      amountMinor,
      run: runBuy,
    });
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => !busyPackId && onClose()}
        title="Beli Paket Token UMKM"
        description="Isi saldo Token langsung dari sini tanpa meninggalkan halaman kerja Anda."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-gold/30 bg-gold-soft/70 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-gold text-gold-fg">
                <Coins className="h-5 w-5" weight="bold" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[11px] font-bold tracking-normal text-gold-ink/80">
                  Saldo Token Anda
                </p>
                <p className="tabular-nums text-xl font-extrabold text-gold-ink">
                  {currentBalance} Token
                </p>
              </div>
            </div>
            {typeof neededTokens === 'number' && neededTokens > currentBalance && (
              <Badge variant="danger">
                Kurang {neededTokens - currentBalance} Token lagi
              </Badge>
            )}
          </div>

          {feedback && (
            <div
              role="status"
              className={`rounded-[var(--radius-md)] px-3.5 py-2.5 text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-soft text-emerald-ink'
                  : 'bg-status-error-bg text-status-error-text'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="space-y-2.5">
            {TOKEN_PACKS.map((pack) => {
              const price = getTokenPackPriceMinor(pack, currency);
              const isPopular = pack.id === 'pack_5';
              const isLoading = busyPackId === pack.id;
              const usageText =
                pack.id === 'pack_1'
                  ? 'Cocok untuk 1× Buka Kontak Talenta di Cari Talenta'
                  : pack.id === 'pack_5'
                  ? 'Cukup untuk 1× Tayang Proyek Individu atau 5× Buka Kontak'
                  : 'Hemat untuk Proyek Tim (10 Token) + Proyek Individu (5 Token)';

              return (
                <button
                  key={pack.id}
                  type="button"
                  disabled={Boolean(busyPackId)}
                  data-testid={`quick-topup-${pack.id}`}
                  onClick={() => handleSelectPack(pack.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-[var(--radius-lg)] border p-4 text-left transition-colors disabled:opacity-60 ${
                    isPopular
                      ? 'border-brand bg-brand-soft/60 hover:bg-brand-soft'
                      : 'border-line bg-canvas hover:border-line-strong hover:bg-subtle/60'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-extrabold text-ink">
                        {pack.tokens} Token
                      </span>
                      {isPopular && (
                        <Badge variant="brand" className="gap-1">
                          <Sparkle className="h-3 w-3" weight="fill" aria-hidden="true" />
                          Paling Dipilih
                        </Badge>
                      )}
                      {pack.savingsLabel && (
                        <Badge variant="emerald">{pack.savingsLabel}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted">{usageText}</p>
                  </div>

                  <div className="shrink-0 text-right">
                    {isLoading ? (
                      <CircleNotch className="h-5 w-5 animate-spin text-brand" weight="bold" />
                    ) : (
                      <>
                        <p className="tabular-nums text-sm font-extrabold text-brand">
                          {formatMoney(price, currency, locale)}
                        </p>
                        <span className="text-[11px] font-bold text-ink">Pilih →</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-subtle px-3 py-2.5 text-[11px] text-muted leading-relaxed">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="duotone" aria-hidden="true" />
            <span>
              Pembayaran via QRIS / Virtual Account Midtrans. Pelamar yang Anda ACC di proyek
              langsung terbuka chatnya <strong>GRATIS (0 Token tambahan)</strong>.
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
            <Link
              to="/umkm/billing"
              onClick={onClose}
              className="inline-flex items-center gap-1 font-bold text-brand hover:underline"
            >
              <span>Lihat Riwayat Token &amp; Profil Usaha</span>
              <ArrowRight className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="font-semibold text-muted hover:text-ink"
            >
              Tutup
            </button>
          </div>
        </div>
      </Modal>

      <EscrowDummyModal
        open={Boolean(dummyCheckout)}
        onClose={() => setDummyCheckout(null)}
        title={dummyCheckout?.title || 'Beli Token UMKM'}
        subtitle={dummyCheckout?.subtitle}
        amountMinor={dummyCheckout?.amountMinor || 0}
        showEscrowSplit={false}
        onConfirm={async () => {
          if (!dummyCheckout) return { ok: false };
          return dummyCheckout.run();
        }}
      />
    </>
  );
};
