import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { WarningCircle } from '@phosphor-icons/react';
import { AdminShell } from './AdminShell';
import {
  fetchAdminAuditLogs,
  fetchAdminCertificates,
  revokeAdminCertificate,
} from '../../lib/adminApi';
import type { AdminAuditLogItem, VerifiableCertificate } from '../../types/timu';
import { DataTable, type AdminColumnDef } from '../../components/ui/data-table';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

export const AdminAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [certs, setCerts] = useState<VerifiableCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<VerifiableCertificate | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [l, c] = await Promise.all([fetchAdminAuditLogs(100), fetchAdminCertificates()]);
      setLogs(l);
      setCerts(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audit log dan sertifikat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    if (reason.trim().length < 5) {
      toast.error('Alasan pencabutan minimal 5 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await revokeAdminCertificate(revokeTarget.id, reason.trim());
      setCerts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setRevokeTarget(null);
      setReason('');
      toast.success('Sertifikat dicabut dan dicatat ke audit log.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mencabut sertifikat.');
    } finally {
      setSubmitting(false);
    }
  };

  const logColumns = useMemo<AdminColumnDef<AdminAuditLogItem>[]>(
    () => [
      {
        accessorKey: 'seqId',
        header: 'Seq',
        cell: ({ row }) => (
          <span className="tabular-nums font-bold text-ink">#{row.original.seqId}</span>
        ),
      },
      {
        accessorKey: 'action',
        header: 'Aksi & Entitas',
        cell: ({ row }) => (
          <div>
            <p className="tabular-nums text-xs font-bold text-brand">{row.original.action}</p>
            <p className="text-xs text-muted">
              {row.original.entityType}: {row.original.entityId}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'actorRole',
        header: 'Aktor',
        cell: ({ row }) => (
          <span className="text-xs text-ink">
            {row.original.actorRole || 'system'} ({row.original.actorUserId || '-'})
          </span>
        ),
      },
      {
        accessorKey: 'entryHash',
        header: 'Hash SHA-256',
        cell: ({ row }) => (
          <span className="tabular-nums text-[11px] text-muted">
            {row.original.entryHash.slice(0, 16)}...
          </span>
        ),
      },
      {
        accessorKey: 'occurredAtWib',
        header: 'Waktu (WIB)',
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-muted">{row.original.occurredAtWib}</span>
        ),
      },
    ],
    []
  );

  const certColumns = useMemo<AdminColumnDef<VerifiableCertificate>[]>(
    () => [
      {
        accessorKey: 'verificationCode',
        header: 'Kode Sertifikat',
        cell: ({ row }) => (
          <Link
            to={`/verify/${row.original.verificationCode}`}
            className="tabular-nums text-xs font-bold text-brand hover:underline"
          >
            {row.original.verificationCode}
          </Link>
        ),
      },
      {
        accessorKey: 'projectTitle',
        header: 'Proyek & Pihak',
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-ink">{row.original.projectTitle}</p>
            <p className="text-xs text-muted">
              {row.original.talentName} · {row.original.businessName}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'revokedAt',
        header: 'Status',
        cell: ({ row }) =>
          row.original.revokedAt ? (
            <Badge variant="danger">Dicabut</Badge>
          ) : (
            <Badge variant="success">Sah / Aktif</Badge>
          ),
      },
      {
        id: 'actions',
        header: 'Tindakan',
        cell: ({ row }) =>
          row.original.revokedAt ? (
            <span className="text-xs text-muted">{row.original.revocationReason}</span>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setRevokeTarget(row.original)}
            >
              Cabut
            </Button>
          ),
      },
    ],
    []
  );

  return (
    <AdminShell
      title="Audit Log Hash-Chain & Registri Sertifikat"
      description="Pemeriksaan integritas log append-only (UTC+7) serta kontrol pencabutan sertifikat."
    >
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
        <Tabs defaultValue="audit" className="space-y-4">
          <TabsList>
            <TabsTrigger value="audit">Audit Log ({logs.length})</TabsTrigger>
            <TabsTrigger value="certs">Sertifikat ({certs.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="audit">
            <DataTable
              columns={logColumns}
              data={logs}
              searchPlaceholder="Cari aksi atau ID entitas..."
              emptyTitle="Belum ada catatan audit"
              emptyDescription="Mutasi akun, pembayaran, dan escrow akan tercatat permanen di sini."
            />
          </TabsContent>

          <TabsContent value="certs">
            <DataTable
              columns={certColumns}
              data={certs}
              searchPlaceholder="Cari kode TIMU-YYYY-XXXXXX atau judul proyek..."
              emptyTitle="Belum ada sertifikat diterbitkan"
              emptyDescription="Sertifikat terverifikasi akan terbit otomatis saat dana kontrak cair."
            />
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div>
              <DialogTitle>Cabut Sertifikat {revokeTarget?.verificationCode}</DialogTitle>
              <DialogDescription>
                Tindakan ini menandai sertifikat sebagai dicabut dan tercatat di audit log.
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </DialogHeader>
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="revoke-reason" className="block text-xs font-bold text-ink">
                Alasan Pencabutan (min. 5 karakter)
              </label>
              <Input
                id="revoke-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Ditemukan manipulasi hasil kerja"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRevokeTarget(null)}
                disabled={submitting}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void handleRevoke()}
                disabled={submitting}
              >
                {submitting ? 'Memproses...' : 'Cabut Sertifikat'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AdminShell>
  );
};
