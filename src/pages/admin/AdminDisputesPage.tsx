import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowSquareOut, CheckCircle, Scales, WarningCircle } from '@phosphor-icons/react';
import { AdminShell } from './AdminShell';
import {
  fetchAdminDisputes,
  fetchPresignedEvidenceUrl,
  resolveAdminDispute,
} from '../../lib/adminApi';
import type { AdminDisputeItem } from '../../types/timu';
import { isSafeExternalUrl } from '../../lib/domain';
import { DataTable, type AdminColumnDef } from '../../components/ui/data-table';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input, Textarea } from '../../components/ui/input';
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

function formatIdr(minor: number): string {
  return `Rp${Math.round(minor).toLocaleString('id-ID')}`;
}

export const AdminDisputesPage: React.FC = () => {
  const [disputes, setDisputes] = useState<AdminDisputeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'under_review' | 'resolved'>('all');

  const [selected, setSelected] = useState<AdminDisputeItem | null>(null);
  const [outcome, setOutcome] = useState<
    'release_to_talent' | 'refund_to_employer' | 'split_settlement'
  >('release_to_talent');
  const [talentSplit, setTalentSplit] = useState<string>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchAdminDisputes();
      setDisputes(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar sengketa.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      statusFilter === 'all' ? disputes : disputes.filter((d) => d.status === statusFilter),
    [disputes, statusFilter]
  );

  const openModal = (item: AdminDisputeItem) => {
    setSelected(item);
    setOutcome('release_to_talent');
    setTalentSplit(String(Math.round(item.grossAmountMinor / 2)));
    setNote('');
  };

  const handleOpenEvidence = async (item: AdminDisputeItem) => {
    if (item.evidenceS3Key) {
      try {
        const url = await fetchPresignedEvidenceUrl(item.evidenceS3Key);
        if (url) {
          if (!isSafeExternalUrl(url)) {
            toast.error('URL bukti S3 tidak valid atau tidak aman.');
            return;
          }
          window.open(url, '_blank', 'noopener,noreferrer');
          return;
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Gagal membuka tautan bukti S3.');
        return;
      }
    }
    if (item.evidenceUrl) {
      if (!isSafeExternalUrl(item.evidenceUrl)) {
        toast.error('URL bukti eksternal tidak valid atau tidak aman.');
        return;
      }
      window.open(item.evidenceUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (note.trim().length < 5) {
      toast.error('Catatan mediasi minimal 5 karakter.');
      return;
    }

    const parsedSplit = Number(talentSplit);
    if (
      outcome === 'split_settlement' &&
      (!Number.isFinite(parsedSplit) ||
        parsedSplit <= 0 ||
        parsedSplit >= selected.grossAmountMinor)
    ) {
      toast.error('Nominal split talenta harus di antara 1 dan total nilai escrow kontrak.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await resolveAdminDispute(selected.id, {
        outcome,
        note: note.trim(),
        talentPayoutMinor: outcome === 'split_settlement' ? Math.round(parsedSplit) : undefined,
      });
      setDisputes((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setSelected(null);
      toast.success('Keputusan mediasi disimpan dan dicatat ke audit log.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyelesaikan sengketa.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = useMemo<AdminColumnDef<AdminDisputeItem>[]>(
    () => [
      {
        accessorKey: 'contractTitle',
        header: 'Proyek & Pihak',
        cell: ({ row }) => (
          <div className="space-y-0.5 max-w-[260px]">
            <p className="font-bold text-ink truncate">{row.original.contractTitle}</p>
            <p className="text-xs text-muted truncate">
              {row.original.businessName} vs {row.original.talentName}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'grossAmountMinor',
        header: 'Nilai Escrow',
        cell: ({ row }) => (
          <span className="tabular-nums font-bold text-ink">
            {formatIdr(row.original.grossAmountMinor)}
          </span>
        ),
      },
      {
        accessorKey: 'reportedByRole',
        header: 'Pelapor & Alasan',
        cell: ({ row }) => (
          <div className="space-y-1 max-w-[240px]">
            <Badge variant="outline">
              {row.original.reportedByRole === 'employer' ? 'UMKM' : 'Talenta'}
            </Badge>
            <p className="text-xs text-muted line-clamp-2">{row.original.reason}</p>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) =>
          row.original.status === 'under_review' ? (
            <Badge variant="warning">Menunggu Mediasi</Badge>
          ) : (
            <Badge variant="success">Selesai ({row.original.resolutionOutcome})</Badge>
          ),
      },
      {
        id: 'actions',
        header: 'Tindakan',
        cell: ({ row }) => (
          <Button
            type="button"
            variant={row.original.status === 'under_review' ? 'brand' : 'outline'}
            size="sm"
            onClick={() => openModal(row.original)}
          >
            {row.original.status === 'under_review' ? 'Putuskan' : 'Detail'}
          </Button>
        ),
      },
    ],
    []
  );

  return (
    <AdminShell
      title="Meja Mediasi Sengketa Escrow"
      description="Tinjau kronologi dan bukti dua arah sebelum mencairkan, mengembalikan, atau membagi dana."
    >
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `Semua (${disputes.length})` },
          {
            id: 'under_review',
            label: `Menunggu Mediasi (${disputes.filter((d) => d.status === 'under_review').length})`,
          },
          {
            id: 'resolved',
            label: `Selesai (${disputes.filter((d) => d.status === 'resolved').length})`,
          },
        ].map((tab) => (
          <Button
            key={tab.id}
            type="button"
            size="sm"
            variant={statusFilter === tab.id ? 'brand' : 'outline'}
            onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="h-64 rounded-[var(--radius-lg)] border border-line skeleton-block" />
      ) : error ? (
        <Card className="p-6 text-center space-y-3">
          <WarningCircle className="h-8 w-8 mx-auto text-status-error-text" weight="bold" />
          <p className="text-sm text-muted">{error}</p>
          <Button type="button" variant="outline" onClick={() => void load()}>
            Coba Lagi
          </Button>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Cari judul proyek, UMKM, atau talenta..."
          emptyTitle="Tidak ada laporan sengketa"
          emptyDescription="Seluruh kontrak berjalan lancar tanpa laporan sengketa yang sesuai filter."
        />
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div>
              <DialogTitle>{selected?.contractTitle || 'Detail Sengketa'}</DialogTitle>
              <DialogDescription>
                {selected ? `${selected.businessName} vs ${selected.talentName} · ${formatIdr(selected.grossAmountMinor)}` : ''}
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </DialogHeader>

          {selected && (
            <div className="p-5 space-y-5">
              <div className="rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Alasan: {selected.reason}</span>
                  <Badge variant={selected.status === 'under_review' ? 'warning' : 'success'}>
                    {selected.status === 'under_review' ? 'Dalam Peninjauan' : 'Selesai'}
                  </Badge>
                </div>
                <p className="text-xs text-muted whitespace-pre-wrap leading-relaxed">
                  {selected.chronology}
                </p>
                {(selected.evidenceS3Key || selected.evidenceUrl) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleOpenEvidence(selected)}
                  >
                    <ArrowSquareOut className="h-4 w-4" weight="bold" aria-hidden="true" />
                    Buka Bukti ({selected.evidenceFileName || 'Lampiran'})
                  </Button>
                )}
              </div>

              {selected.status === 'under_review' ? (
                <form onSubmit={handleResolve} className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold tracking-normal text-muted">
                      Keputusan Mediator
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        { id: 'release_to_talent', label: 'Cairkan ke Talenta (90%)' },
                        { id: 'refund_to_employer', label: 'Refund Penuh ke UMKM' },
                        { id: 'split_settlement', label: 'Split Settlement' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOutcome(opt.id as typeof outcome)}
                          className={`min-h-[44px] rounded-[var(--radius-md)] border px-3 py-2 text-xs font-bold text-left transition-colors ${
                            outcome === opt.id
                              ? 'border-brand bg-primary-soft text-brand'
                              : 'border-line bg-canvas text-ink hover:bg-subtle'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {outcome === 'split_settlement' && (
                    <div className="space-y-1.5">
                      <label htmlFor="split-talent-input" className="block text-xs font-bold text-ink">
                        Hak Talenta (Rp, total dana {formatIdr(selected.grossAmountMinor)})
                      </label>
                      <Input
                        id="split-talent-input"
                        type="number"
                        min={1}
                        max={selected.grossAmountMinor - 1}
                        value={talentSplit}
                        onChange={(e) => setTalentSplit(e.target.value)}
                      />
                      <p className="text-xs text-muted tabular-nums">
                        Sisa refund UMKM:{' '}
                        {formatIdr(
                          Math.max(0, selected.grossAmountMinor - (Number(talentSplit) || 0))
                        )}
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="resolution-note" className="block text-xs font-bold text-ink">
                      Catatan Keputusan Resmi (dicatat di chat &amp; audit log)
                    </label>
                    <Textarea
                      id="resolution-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Tuliskan dasar bukti dan keputusan akhir mediasi..."
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSelected(null)}
                      disabled={submitting}
                    >
                      Batal
                    </Button>
                    <Button type="submit" variant="brand" disabled={submitting}>
                      <Scales className="h-4 w-4" weight="bold" aria-hidden="true" />
                      {submitting ? 'Memproses...' : 'Tetapkan Keputusan'}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="rounded-[var(--radius-md)] border border-[#86EFAC] bg-status-success-bg p-4 text-sm text-status-success-text space-y-1">
                  <p className="font-bold inline-flex items-center gap-1.5">
                    <CheckCircle className="h-4 w-4" weight="fill" aria-hidden="true" />
                    Keputusan: {selected.resolutionOutcome}
                  </p>
                  <p className="text-xs">{selected.resolutionNote}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminShell>
  );
};
