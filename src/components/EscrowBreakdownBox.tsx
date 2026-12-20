import React from 'react';
import { Coins, Info, ShieldCheck } from '@phosphor-icons/react';
import type { CurrencyCode } from '../types/timu';
import { calculateEscrowBreakdown, formatMoney } from '../lib/domain';
import { useWorkspace } from '../context/WorkspaceContext';

interface EscrowBreakdownBoxProps {
  grossAmountMinor: number;
  currency: CurrencyCode;
  providerLabel?: string;
  tokenCost?: number;
}

export const EscrowBreakdownBox: React.FC<EscrowBreakdownBoxProps> = ({
  grossAmountMinor,
  currency,
  providerLabel,
  tokenCost,
}) => {
  const { dict, locale } = useWorkspace();
  const safeGross = Math.max(0, Math.round(grossAmountMinor || 0));
  const { platformFeeMinor, netTalentMinor } = calculateEscrowBreakdown(safeGross);

  return (
    <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-normal text-brand">
          <Info className="h-4 w-4" weight="duotone" aria-hidden="true" />
          Rincian Transparan Biaya Escrow
        </span>
        <span className="rounded-[var(--radius-sm)] bg-emerald-soft px-2.5 py-0.5 text-[11px] font-bold text-emerald-ink">
          0% Biaya Tambahan UMKM
        </span>
      </div>

      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted">Dana Proyek Dikunci UMKM (100%)</span>
          <span className="font-bold text-ink tabular-nums text-right">
            {formatMoney(safeGross, currency, locale)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-muted">Biaya Layanan Escrow untuk UMKM</span>
          <span className="font-bold text-emerald-accent tabular-nums text-right">
            Rp0 (Gratis)
          </span>
        </div>

        {typeof tokenCost === 'number' && tokenCost > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1 text-muted">
              <Coins className="h-3.5 w-3.5 text-gold" weight="duotone" aria-hidden="true" />
              Biaya Tayang Proyek (Kuota Token)
            </span>
            <span className="tabular-nums font-bold text-gold-ink text-right">
              {tokenCost} Token
            </span>
          </div>
        )}

        <div className="border-t border-dashed border-line pt-2 space-y-1.5 text-xs">
          <p className="font-semibold text-caption tracking-normal">
            Skema Pencairan Saat Proyek Selesai
          </p>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted">
              {dict.escrow.platformFee} (dipotong saat dana cair)
            </span>
            <span className="font-semibold text-muted tabular-nums text-right">
              - {formatMoney(platformFeeMinor, currency, locale)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm pt-0.5">
            <span className="font-bold text-ink">{dict.escrow.netPayout}</span>
            <span className="text-base font-extrabold text-brand tabular-nums text-right">
              {formatMoney(netTalentMinor, currency, locale)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-subtle px-3 py-2.5 text-xs text-muted leading-relaxed">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="duotone" aria-hidden="true" />
        <div className="space-y-0.5">
          {providerLabel && <p className="font-semibold text-ink">{providerLabel}</p>}
          <p>
            UMKM hanya menyetor <strong>100% nominal anggaran proyek</strong> di atas ke Rekening
            Bersama (QRIS / Virtual Account). Biaya kanal pembayaran mengikuti ketentuan resmi PJP
            Midtrans, dan dana kembali 100% bila proyek dibatalkan sebelum ada talenta aktif.
          </p>
        </div>
      </div>
    </div>
  );
};
