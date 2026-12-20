import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import { AdminShell } from './AdminShell';
import { fetchAdminUsers } from '../../lib/adminApi';
import type { AdminUserItem } from '../../types/timu';
import { DataTable, type AdminColumnDef } from '../../components/ui/data-table';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';

export const AdminUsersPage: React.FC = () => {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await fetchAdminUsers());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = useMemo<AdminColumnDef<AdminUserItem>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: 'Pengguna',
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-ink">{row.original.fullName}</p>
            <p className="tabular-nums text-[11px] text-muted">{row.original.id}</p>
          </div>
        ),
      },
      {
        accessorKey: 'email',
        header: 'Email',
        cell: ({ row }) => (
          <span className="text-xs text-muted">{row.original.email || '-'}</span>
        ),
      },
      {
        accessorKey: 'platformRole',
        header: 'Izin Sistem',
        cell: ({ row }) => (
          <Badge variant={row.original.platformRole === 'user' ? 'default' : 'brand'}>
            {row.original.platformRole}
          </Badge>
        ),
      },
      {
        accessorKey: 'activeMode',
        header: 'Peran Aktif',
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.hasEmployerProfile && <Badge variant="info">UMKM</Badge>}
            {row.original.hasTalentProfile && <Badge variant="success">Talenta</Badge>}
          </div>
        ),
      },
      {
        accessorKey: 'city',
        header: 'Kota',
        cell: ({ row }) => <span className="text-xs text-muted">{row.original.city}</span>,
      },
      {
        accessorKey: 'tokenBalance',
        header: 'Saldo Token',
        cell: ({ row }) => (
          <span className="tabular-nums font-bold text-ink">
            {row.original.tokenBalance} T
          </span>
        ),
      },
    ],
    []
  );

  return (
    <AdminShell
      title="Direktori Pengguna"
      description="Daftar akun terdaftar tanpa membuka PII sensitif (nomor WhatsApp/KTP tetap terenkripsi di vault)."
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
        <DataTable
          columns={columns}
          data={users}
          searchPlaceholder="Cari nama, email, ID, atau kota..."
          emptyTitle="Belum ada pengguna terdaftar"
          emptyDescription="Pengguna baru yang mendaftar lewat /signup akan muncul di sini."
        />
      )}
    </AdminShell>
  );
};
