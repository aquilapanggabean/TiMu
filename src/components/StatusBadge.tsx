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
    classes:
      'border-amber-500/70 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-950/60 dark:text-amber-200',
    dot: 'bg-amber-500',
  },
  open: {
    label: 'Terbuka',
    easyLabel: 'Terbuka (Mencari Pekerja)',
    classes:
      'border-sky-500/60 bg-sky-50 text-sky-900 dark:border-sky-400/50 dark:bg-sky-950/60 dark:text-sky-200',
    dot: 'bg-sky-500',
  },
  active: {
    label: 'Aktif',
    easyLabel: 'Sedang Dikerjakan',
    classes:
      'border-orange-500/70 bg-orange-50 text-orange-950 dark:border-orange-400/60 dark:bg-orange-950/60 dark:text-orange-200',
    dot: 'bg-orange-500',
  },
  awaiting_approval: {
    label: 'Menunggu Persetujuan',
    easyLabel: 'Perlu Diperiksa & Disetujui',
    classes:
      'border-indigo-500/70 bg-indigo-50 text-indigo-950 dark:border-indigo-400/60 dark:bg-indigo-950/70 dark:text-indigo-200',
    dot: 'bg-indigo-600 dark:bg-indigo-400',
  },
  completed: {
    label: 'Selesai',
    easyLabel: 'Selesai',
    classes:
      'border-emerald-700 bg-emerald-800 text-white dark:border-emerald-500 dark:bg-emerald-900 dark:text-emerald-100',
    dot: 'bg-emerald-300',
  },
  disputed: {
    label: 'Dalam Peninjauan',
    easyLabel: 'Dalam Peninjauan (Dana Dibekukan)',
    classes:
      'border-rose-600 bg-rose-700 text-white dark:border-rose-500 dark:bg-rose-900 dark:text-rose-100',
    dot: 'bg-rose-200',
  },
  closed: {
    label: 'Tertutup',
    easyLabel: 'Ditutup / Dibatalkan',
    classes:
      'border-stone-400 bg-stone-200 text-stone-800 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200',
    dot: 'bg-stone-500',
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
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold leading-none whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <span className={`h-2 w-2 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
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
  pending_funding: {
    label: 'Menunggu Dana Escrow',
    easyLabel: 'Belum Bayar Rekening Bersama',
    classes:
      'border-amber-500/70 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-950/60 dark:text-amber-200',
    dot: 'bg-amber-500',
  },
  funded: {
    label: 'Ditahan di Escrow',
    easyLabel: 'Dana Aman di Rekening Bersama',
    classes:
      'border-orange-500/70 bg-orange-50 text-orange-950 dark:border-orange-400/60 dark:bg-orange-950/60 dark:text-orange-200',
    dot: 'bg-orange-500',
  },
  deliverable_submitted: {
    label: 'Menunggu Persetujuan',
    easyLabel: 'Hasil Kerja Siap Diperiksa',
    classes:
      'border-indigo-500/70 bg-indigo-50 text-indigo-950 dark:border-indigo-400/60 dark:bg-indigo-950/70 dark:text-indigo-200',
    dot: 'bg-indigo-600 dark:bg-indigo-400',
  },
  revision_requested: {
    label: 'Aktif · Perlu Revisi',
    easyLabel: 'Sedang Diperbaiki Pekerja',
    classes:
      'border-amber-600/70 bg-amber-100 text-amber-950 dark:border-amber-500/60 dark:bg-amber-950/80 dark:text-amber-200',
    dot: 'bg-amber-600',
  },
  released: {
    label: 'Selesai · Dana Cair',
    easyLabel: 'Selesai · Dana Terkirim',
    classes:
      'border-emerald-700 bg-emerald-800 text-white dark:border-emerald-500 dark:bg-emerald-900 dark:text-emerald-100',
    dot: 'bg-emerald-300',
  },
  disputed: {
    label: 'Dalam Peninjauan',
    easyLabel: 'Dalam Peninjauan (Laporan)',
    classes:
      'border-rose-600 bg-rose-700 text-white dark:border-rose-500 dark:bg-rose-900 dark:text-rose-100',
    dot: 'bg-rose-200',
  },
  refunded: {
    label: 'Dana Dikembalikan',
    easyLabel: 'Uang Dikembalikan ke UMKM',
    classes:
      'border-stone-400 bg-stone-200 text-stone-800 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200',
    dot: 'bg-stone-500',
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
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold leading-none whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <span className={`h-2 w-2 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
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
    label: 'Proyek',
    easyLabel: 'Pekerjaan Lepas',
    classes: 'border-brand/30 bg-subtle text-ink',
  },
  part_time: {
    label: 'Part-Time',
    easyLabel: 'Paruh Waktu (Part-Time)',
    classes: 'border-sky-500/35 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200',
  },
  full_time: {
    label: 'Full-Time',
    easyLabel: 'Penuh Waktu (Full-Time)',
    classes: 'border-purple-500/35 bg-purple-50 text-purple-900 dark:bg-purple-950/50 dark:text-purple-200',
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
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold leading-tight whitespace-nowrap ${cfg.classes} ${className}`}
    >
      {easyMode ? cfg.easyLabel : cfg.label}
    </span>
  );
};
