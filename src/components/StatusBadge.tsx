import React from 'react';
import type { EscrowStatus, OpportunityStatus, OpportunityType } from '../types/timu';

interface OpportunityBadgeProps {
  status: OpportunityStatus;
  easyMode?: boolean;
  className?: string;
}

const OPP_STATUS_CONFIG: Record<
  OpportunityStatus,
  { label: string; easyLabel: string; classes: string; dot: string }
> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    easyLabel: 'Belum Bayar Rekening Bersama',
    classes: 'bg-gold-soft text-gold-ink',
    dot: 'bg-gold',
  },
  open: {
    label: 'Terbuka',
    easyLabel: 'Terbuka (Mencari Pekerja)',
    classes: 'bg-info-soft text-info',
    dot: 'bg-info',
  },
  active: {
    label: 'Aktif',
    easyLabel: 'Sedang Dikerjakan',
    classes: 'bg-gold-soft text-gold-ink',
    dot: 'bg-gold',
  },
  awaiting_approval: {
    label: 'Menunggu Persetujuan',
    easyLabel: 'Perlu Diperiksa & Disetujui',
    classes: 'bg-brand-soft text-brand',
    dot: 'bg-brand',
  },
  completed: {
    label: 'Selesai',
    easyLabel: 'Selesai',
    classes: 'bg-emerald-soft text-emerald-ink',
    dot: 'bg-emerald-accent',
  },
  disputed: {
    label: 'Dalam Peninjauan',
    easyLabel: 'Dalam Peninjauan (Dana Dibekukan)',
    classes: 'bg-status-error-bg text-status-error-text',
    dot: 'bg-status-error-text',
  },
  closed: {
    label: 'Tertutup',
    easyLabel: 'Ditutup / Dibatalkan',
    classes: 'bg-subtle text-muted',
    dot: 'bg-caption',
  },
};

export const OpportunityStatusBadge: React.FC<OpportunityBadgeProps> = ({
  status,
  easyMode = false,
  className = '',
}) => {
  const cfg = OPP_STATUS_CONFIG[status] || OPP_STATUS_CONFIG.open;
  return (
    <span
      data-status={status}
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-[5px] font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
      <span>{easyMode ? cfg.easyLabel : cfg.label}</span>
    </span>
  );
};

interface EscrowBadgeProps {
  status: EscrowStatus;
  easyMode?: boolean;
  className?: string;
}

const ESCROW_STATUS_CONFIG: Record<
  EscrowStatus,
  { label: string; easyLabel: string; classes: string; dot: string }
> = {
  awaiting_acceptance: {
    label: 'Menunggu Persetujuan Talenta',
    easyLabel: 'Menunggu Jawaban Pekerja',
    classes: 'bg-brand-soft text-brand',
    dot: 'bg-brand',
  },
  cancelled: {
    label: 'Dibatalkan',
    easyLabel: 'Dibatalkan',
    classes: 'bg-subtle text-muted',
    dot: 'bg-caption',
  },
  pending_funding: {
    label: 'Menunggu Dana Escrow',
    easyLabel: 'Belum Bayar Rekening Bersama',
    classes: 'bg-gold-soft text-gold-ink',
    dot: 'bg-gold',
  },
  funded: {
    label: 'Escrow Terkunci',
    easyLabel: 'Dana Aman di Rekening Bersama',
    classes: 'bg-emerald-soft text-emerald-ink',
    dot: 'bg-emerald-accent',
  },
  deliverable_submitted: {
    label: 'Menunggu Persetujuan',
    easyLabel: 'Hasil Kerja Siap Diperiksa',
    classes: 'bg-brand-soft text-brand',
    dot: 'bg-brand',
  },
  revision_requested: {
    label: 'Aktif · Perlu Revisi',
    easyLabel: 'Sedang Diperbaiki Pekerja',
    classes: 'bg-gold-soft text-gold-ink',
    dot: 'bg-gold',
  },
  released: {
    label: 'Selesai · Dana Cair',
    easyLabel: 'Selesai · Dana Terkirim',
    classes: 'bg-emerald-soft text-emerald-ink',
    dot: 'bg-emerald-accent',
  },
  disputed: {
    label: 'Dalam Peninjauan',
    easyLabel: 'Dalam Peninjauan (Laporan)',
    classes: 'bg-status-error-bg text-status-error-text',
    dot: 'bg-status-error-text',
  },
  refunded: {
    label: 'Dana Dikembalikan',
    easyLabel: 'Uang Dikembalikan ke UMKM',
    classes: 'bg-subtle text-muted',
    dot: 'bg-caption',
  },
};

export const EscrowStatusBadge: React.FC<EscrowBadgeProps> = ({
  status,
  easyMode = false,
  className = '',
}) => {
  const cfg = ESCROW_STATUS_CONFIG[status] || ESCROW_STATUS_CONFIG.funded;
  return (
    <span
      data-escrow-status={status}
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-[5px] font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
      <span>{easyMode ? cfg.easyLabel : cfg.label}</span>
    </span>
  );
};

interface WorkTypeBadgeProps {
  type: OpportunityType;
  easyMode?: boolean;
  className?: string;
}

const WORK_TYPE_LABELS: Record<OpportunityType, { label: string; easyLabel: string; classes: string }> = {
  escrow_gig: {
    label: 'Proyek Escrow',
    easyLabel: 'Pekerjaan Lepas',
    classes: 'bg-subtle text-muted',
  },
  part_time: {
    label: 'Part-Time',
    easyLabel: 'Paruh Waktu (Part-Time)',
    classes: 'bg-info-soft text-info',
  },
  full_time: {
    label: 'Full-Time',
    easyLabel: 'Penuh Waktu (Full-Time)',
    classes: 'bg-brand-soft text-brand',
  },
};

export const WorkTypeBadge: React.FC<WorkTypeBadgeProps> = ({
  type,
  easyMode = false,
  className = '',
}) => {
  const cfg = WORK_TYPE_LABELS[type] || WORK_TYPE_LABELS.escrow_gig;
  return (
    <span
      className={`inline-flex items-center rounded-[var(--radius-sm)] px-2.5 py-[5px] font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] whitespace-nowrap ${cfg.classes} ${className}`}
    >
      {easyMode ? cfg.easyLabel : cfg.label}
    </span>
  );
};
