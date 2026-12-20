import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, WarningCircle, X } from '@phosphor-icons/react';
import { AdminShell } from './AdminShell';
import { fetchAdminWithdrawals, processAdminWithdrawal } from '../../lib/adminApi';
import type { AdminWithdrawalItem } from '../../types/timu';
import { DataTable, type AdminColumnDef } from '../../components/ui/data-table';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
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

export const AdminFinancePage: React.FC = () => {
  const [items, setItems] = useState<AdminWithdrawalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{
    item: AdminWithdrawalItem;
    action: 'approve' | 'reject';
  } | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await fetchAdminWithdrawals());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean penarikan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirm = async () => {
    if (!target) return;
    setSubmitting(true);
    try {
      const updated = await processAdminWithdrawal(target.item.id, {
        action: target.action,
        note: note.trim() || undefined,
      });
      setItems((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      toast.success(
        target.action === 'approve'
          ? 'Penarikan dana talenta disetujui.'
          : 'Penarikan dana ditolak.'
      );
      setTarget(null);
      setNote('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memproses penarikan dana.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = useMemo<AdminColumnDef<AdminWithdrawalItem>[]>(
    () => [
      {
        accessorKey: 'talentName',
        header: 'Talenta',
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-ink">{row.original.talentName}</p>
            <p className="text-xs text-muted">{row.original.description}</p>
          </div>
        ),
      },
      {
        accessorKey: 'amountMinor',
        header: 'Nominal',
        cell: ({ row }) => (
          <span className="tabular-nums font-bold text-ink">
            {formatIdr(row.original.amountMinor)}
          </span>
        ),
      },
      {
        accessorKey: 'payoutDestination',
        header: 'Tujuan Rekening',
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-muted">
            {row.original.payoutDestination || 'Belum dicantumkan'}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const st = row.original.status;
          if (st === 'pending') return <Badge variant="warning">Menunggu Proses</Badge>;
          if (st === 'completed') return <Badge variant="success">Selesai</Badge>;
          return <Badge variant="danger">{st}</Badge>;
        },
      },
      {
        id: 'actions',
        header: 'Aksi',
        cell: ({ row }) =>
          row.original.status === 'pending' ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="emerald"
                size="sm"
                onClick={() => setTarget({ item: row.original, action: 'approve' })}
              >
                <Check className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                Setujui
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setTarget({ item: row.original, action: 'reject' })}
              >
                <X className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                Tolak
              </Button>
            </div>
          ) : (
            <span className="text-xs text-muted">Tercatat</span>
          ),
      },
    ],
    []
  );

  return (
    <AdminShell
      title="Keuangan & Pencairan Dana Talenta"
      description="Mode Direct Payout PJP berizin (PBI 10/2025) aktif untuk pencairan otomatis tanpa saldo mengendap."
    >
      <div className="mb-4 rounded-[var(--radius-lg)] border border-brand/30 bg-brand-soft/60 p-4 text-xs sm:text-sm text-ink">
        <p className="font-bold text-brand">Kepatuhan PBI 10/2025 &amp; PADG 32/2025 (Direct Payout)</p>
        <p className="mt-1 text-muted">
          Persetujuan pencairan manual oleh Admin dinonaktifkan di produksi. Setiap kontrak selesai
          otomatis disalurkan melalui adapter Direct Payout PJP berizin langsung ke rekening Talenta
          (90%) dan biaya layanan ke PT TiMu (10%). Antrean di bawah hanya untuk catatan historis/penolakan.
        </p>
      </div>
      {loading ? (
        <div className="h-64 rounded-[var(--radius-lg)] border border-line skeleton-block" />
      ) : error ? (
        <Card className="p-6 text-center space-y-3">
          <WarningCircle className="h-8 w-8 mx-auto text-status-error-text" weight="bold" />
          <p className="text-sm text-muted">{error}</p>
          <Button type="button" variant="outline" onClick={() => void load()}>
            Muat Ulang
          </Button>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={items}
          searchPlaceholder="Cari nama talenta atau rekening tujuan..."
          emptyTitle="Belum ada permintaan penarikan dana"
          emptyDescription="Antrean penarikan dompet talenta akan tampil di sini saat diajukan."
        />
      )}

      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div>
              <DialogTitle>
                {target?.action === 'approve' ? 'Setujui Pencairan Dana' : 'Tolak Pencairan Dana'}
              </DialogTitle>
              <DialogDescription>
                {target
                  ? `${target.item.talentName} · ${formatIdr(target.item.amountMinor)} (${
                      target.item.payoutDestination || 'Rekening default'
                    })`
                  : ''}
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </DialogHeader>
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="withdrawal-note" className="block text-xs font-bold text-ink">
                Catatan Operator (opsional, dicatat di audit log)
              </label>
              <Input
                id="withdrawal-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nomor referensi transfer atau alasan penolakan..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTarget(null)}
                disabled={submitting}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant={target?.action === 'approve' ? 'emerald' : 'destructive'}
                onClick={() => void handleConfirm()}
                disabled={submitting}
              >
                {submitting ? 'Menyimpan...' : 'Konfirmasi'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AdminShell>
  );
};
