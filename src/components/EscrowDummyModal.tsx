import React, { useEffect, useMemo, useState } from 'react';
import {
  Bank,
  CheckCircle,
  Copy,
  LockKey,
  QrCode,
  ShieldCheck,
  Wallet,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { formatMoney } from '../lib/domain';
import { EscrowBreakdownBox } from './EscrowBreakdownBox';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

export type DummyPaymentChannel = 'QRIS' | 'VA_BCA' | 'VA_BRI' | 'VA_MANDIRI' | 'EWALLET';

interface EscrowDummyModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  amountMinor: number;
  showEscrowSplit?: boolean;
  defaultChannel?: DummyPaymentChannel;
  confirmLabel?: string;
  onConfirm: (channel: DummyPaymentChannel) => Promise<{ ok: boolean; error?: string }>;
}

const CHANNELS: Array<{
  id: DummyPaymentChannel;
  label: string;
  shortLabel: string;
  vaNumber?: string;
  note: string;
}> = [
  {
    id: 'QRIS',
    label: 'QRIS Instan',
    shortLabel: 'QRIS',
    note: 'Pindai QRIS simulasi dari aplikasi e-wallet atau mobile banking mana saja.',
  },
  {
    id: 'VA_BCA',
    label: 'VA BCA',
    shortLabel: 'VA BCA',
    vaNumber: '8808 0812 2026 1042',
    note: 'Transfer ke nomor Virtual Account BCA simulasi di bawah ini.',
  },
  {
    id: 'VA_BRI',
    label: 'VA BRI',
    shortLabel: 'VA BRI',
    vaNumber: '8881 0812 2026 1042',
    note: 'Transfer ke nomor BRIVA simulasi di bawah ini.',
  },
  {
    id: 'VA_MANDIRI',
    label: 'VA Mandiri',
    shortLabel: 'VA Mandiri',
    vaNumber: '8950 0812 2026 1042',
    note: 'Transfer ke nomor Virtual Account Mandiri simulasi di bawah ini.',
  },
  {
    id: 'EWALLET',
    label: 'E-Wallet',
    shortLabel: 'E-Wallet',
    vaNumber: '0812-2026-1042',
    note: 'Pembayaran instan simulasi GoPay / OVO / DANA tanpa keluar aplikasi.',
  },
];

export const EscrowDummyModal: React.FC<EscrowDummyModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  amountMinor,
  showEscrowSplit = true,
  defaultChannel = 'QRIS',
  confirmLabel = 'Konfirmasi Pembayaran (Simulasi Escrow)',
  onConfirm,
}) => {
  const [channel, setChannel] = useState<DummyPaymentChannel>(defaultChannel);
  const [phase, setPhase] = useState<'ready' | 'verifying' | 'verified'>('ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const invoiceId = useMemo(() => {
    const suffix = Math.floor(100000 + (Math.abs(amountMinor) % 899999));
    return `INV-TIMU-${suffix}`;
  }, [amountMinor]);

  useEffect(() => {
    if (open) {
      setChannel(defaultChannel);
      setPhase('ready');
      setErrorMsg(null);
    }
  }, [open, defaultChannel]);

  const activeChannel = CHANNELS.find((c) => c.id === channel) || CHANNELS[0];

  const handleCopyVa = async () => {
    if (!activeChannel.vaNumber) return;
    try {
      await navigator.clipboard.writeText(activeChannel.vaNumber.replace(/\s+/g, ''));
      toast.success('Nomor simulasi disalin.');
    } catch {
      toast.info(`Nomor VA: ${activeChannel.vaNumber}`);
    }
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    setPhase('verifying');
    await new Promise((resolve) => window.setTimeout(resolve, 550));
    const res = await onConfirm(channel);
    if (!res.ok) {
      setPhase('ready');
      setErrorMsg(res.error || 'Gagal memproses transaksi simulasi Escrow.');
      return;
    }
    setPhase('verified');
    toast.success('Pembayaran terverifikasi · Dana aman di Rekening Bersama TiMu.');
    window.setTimeout(() => {
      onClose();
    }, 650);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && phase !== 'verifying') {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-6 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="emerald">Sistem Escrow Dummy · Dalam Aplikasi</Badge>
              <span className="tabular-nums text-[11px] font-semibold text-muted">
                {invoiceId}
              </span>
            </div>
            <DialogTitle className="pt-1">{title}</DialogTitle>
            {subtitle && <DialogDescription>{subtitle}</DialogDescription>}
          </div>
          <DialogCloseButton onClick={phase === 'verifying' ? undefined : onClose} />
        </DialogHeader>

        <div className="overflow-y-auto px-6 py-5 space-y-4">
          {/* Navy Amount Banner */}
          <div className="rounded-[var(--radius-lg)] bg-[var(--bg-navy)] p-4 text-white flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold tracking-normal text-white/70">
                Total Setoran Rekening Bersama
              </p>
              <p className="tabular-nums text-2xl font-extrabold text-white">
                {formatMoney(amountMinor, 'IDR', 'id')}
              </p>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-white/10 text-[#34D399]">
              <LockKey className="h-5 w-5" weight="bold" aria-hidden="true" />
            </span>
          </div>

          {showEscrowSplit && (
            <EscrowBreakdownBox
              grossAmountMinor={amountMinor}
              currency="IDR"
              providerLabel="Rekening Bersama TiMu (Simulasi Escrow Lokal)"
            />
          )}

          {/* Channel Selector */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-ink">Pilih Metode Pembayaran Simulasi</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CHANNELS.map((item) => {
                const active = item.id === channel;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={phase !== 'ready'}
                    onClick={() => setChannel(item.id)}
                    className={`min-h-[44px] rounded-[var(--radius-md)] border px-3 py-2 text-xs font-bold transition-colors text-left flex items-center gap-2 ${
                      active
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-line bg-canvas text-ink hover:bg-subtle'
                    }`}
                  >
                    {item.id === 'QRIS' ? (
                      <QrCode className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                    ) : item.id === 'EWALLET' ? (
                      <Wallet className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                    ) : (
                      <Bank className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Channel Instructions / QR or VA Box */}
          <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-3">
            <p className="text-xs text-muted">{activeChannel.note}</p>

            {channel === 'QRIS' ? (
              <div className="flex items-center gap-4 rounded-[var(--radius-md)] border border-line-subtle bg-surface p-3.5">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-line bg-white p-2 text-ink">
                  <QrCode className="h-14 w-14" weight="regular" aria-hidden="true" />
                </div>
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-ink">QRIS Simulasi TiMu Escrow</p>
                  <p className="text-muted">NMID: ID1026000010420 · PJP Simulasi</p>
                  <Badge variant="brand">Otomatis Terverifikasi Saat Konfirmasi</Badge>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface px-4 py-3">
                <div>
                  <p className="text-[11px] font-semibold text-muted">{activeChannel.label}</p>
                  <p className="tabular-nums text-base font-extrabold text-ink">
                    {activeChannel.vaNumber}
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyVa()}>
                  <Copy className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  Salin
                </Button>
              </div>
            )}
          </div>

          {phase === 'verified' && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-emerald-accent/30 bg-emerald-soft px-4 py-3 text-xs font-bold text-emerald-ink"
            >
              <CheckCircle className="h-5 w-5 shrink-0 text-emerald-accent" weight="fill" aria-hidden="true" />
              <span>Dana berhasil diverifikasi dan dikunci di Rekening Bersama TiMu!</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg px-3.5 py-2.5 text-xs font-semibold text-status-error-text"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-line">
            <Button
              type="button"
              variant="outline"
              disabled={phase !== 'ready'}
              onClick={onClose}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="brand"
              disabled={phase !== 'ready'}
              data-testid="confirm-dummy-escrow-btn"
              onClick={() => void handleConfirm()}
            >
              <ShieldCheck className="h-4 w-4" weight="bold" aria-hidden="true" />
              {phase === 'verifying'
                ? 'Memverifikasi Dana Escrow...'
                : phase === 'verified'
                ? 'Dana Terkunci!'
                : confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
