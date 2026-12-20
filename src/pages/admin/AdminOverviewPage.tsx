import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowClockwise, Bank, Scales, Users, WarningCircle } from '@phosphor-icons/react';
import { AdminShell } from './AdminShell';
import { fetchAdminOverview } from '../../lib/adminApi';
import type { AdminOverviewStats } from '../../types/timu';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

function formatIdr(minor: number): string {
  return `Rp${Math.round(minor).toLocaleString('id-ID')}`;
}

export const AdminOverviewPage: React.FC = () => {
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan operasional.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AdminShell
      title="Ringkasan Operasional & Escrow"
      description="Data langsung dari database production untuk memantau sengketa, dana terkunci, dan pencairan."
    >
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-32 rounded-[var(--radius-lg)] border border-line skeleton-block" />
          ))}
        </div>
      ) : error ? (
        <Card className="p-6 text-center space-y-3">
          <WarningCircle className="h-8 w-8 mx-auto text-status-error-text" weight="bold" />
          <p className="font-display font-bold text-ink">Gagal Memuat Data Operasional</p>
          <p className="text-sm text-muted">{error}</p>
          <Button type="button" variant="outline" onClick={() => void load()}>
            <ArrowClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
            Muat Ulang
          </Button>
        </Card>
      ) : stats ? (
        <div className="space-y-6">
          {(stats.openDisputesCount > 0 || stats.pendingWithdrawalsCount > 0) && (
            <Card className="border-brand/40 bg-primary-soft p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="font-display text-sm font-extrabold text-ink">
                  Antrean tindakan operator memerlukan keputusan
                </p>
                <p className="mt-0.5 text-xs text-muted tabular-nums">
                  {stats.openDisputesCount} sengketa aktif · {stats.pendingWithdrawalsCount}{' '}
                  permintaan pencairan ({formatIdr(stats.pendingWithdrawalsMinor)})
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {stats.openDisputesCount > 0 && (
                  <Button asChild variant="brand" size="sm">
                    <Link to="/admin/disputes">Meja Mediasi</Link>
                  </Button>
                )}
                {stats.pendingWithdrawalsCount > 0 && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/admin/finance">Proses Pencairan</Link>
                  </Button>
                )}
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line rounded-[var(--radius-lg)] border border-line bg-surface overflow-hidden">
            <div className="p-5 space-y-1.5">
              <p className="text-xs font-semibold text-muted">Total Dana Escrow Terkunci</p>
              <p className="tabular-nums text-2xl font-bold text-ink">
                {formatIdr(stats.lockedEscrowMinor)}
              </p>
              <p className="text-xs text-muted">
                <span className="tabular-nums font-bold text-ink">
                  {stats.fundedContractsCount}
                </span>{' '}
                kontrak aktif berjalan
              </p>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-semibold text-muted">Antrean Mediasi Sengketa</p>
              <p className="tabular-nums text-2xl font-bold text-ink">
                {stats.openDisputesCount}
              </p>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                <Badge variant={stats.openDisputesCount > 0 ? 'warning' : 'success'}>
                  {stats.openDisputesCount > 0 ? 'Perlu Tindakan' : 'Tidak Ada Antrean'}
                </Badge>
                <Link to="/admin/disputes" className="font-bold text-brand hover:underline">
                  Mediasi
                </Link>
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-semibold text-muted">Permintaan Pencairan Talenta</p>
              <p className="tabular-nums text-2xl font-bold text-ink">
                {stats.pendingWithdrawalsCount}
              </p>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted">
                <span className="tabular-nums font-bold text-ink">
                  {formatIdr(stats.pendingWithdrawalsMinor)}
                </span>
                <Link to="/admin/finance" className="font-bold text-brand hover:underline">
                  Proses
                </Link>
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-semibold text-muted">Akun Terdaftar &amp; Webhook</p>
              <p className="tabular-nums text-2xl font-bold text-ink">
                {stats.totalUsers} akun
              </p>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted">
                <span>
                  Lowongan: <strong className="tabular-nums text-ink">{stats.openOpportunities}</strong>
                </span>
                <Badge variant={stats.failedWebhooksCount > 0 ? 'danger' : 'default'}>
                  {stats.failedWebhooksCount} gagal
                </Badge>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle>Volume Transaksi &amp; Escrow Harian (7 Hari Terakhir)</CardTitle>
                <CardDescription>
                  Berapa total pembayaran Midtrans settled dan nilai kontrak escrow baru per hari (WIB)?
                </CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                <ArrowClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                Segarkan
              </Button>
            </CardHeader>
            <CardContent>
              {stats.dailyVolume7d.every(
                (d) => d.settledMinor === 0 && d.escrowLockedMinor === 0
              ) ? (
                <div className="rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-8 text-center space-y-2">
                  <p className="font-display text-sm font-bold text-ink">
                    Belum ada transaksi pada 7 hari terakhir
                  </p>
                  <p className="text-xs text-muted">
                    Grafik akan terisi otomatis begitu pembayaran Midtrans masuk atau kontrak escrow
                    baru didanai.
                  </p>
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.dailyVolume7d}
                      margin={{ top: 8, right: 12, left: 12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748B' }} />
                      <YAxis
                        tick={{ fontSize: 12, fill: '#64748B' }}
                        tickFormatter={(val: number) => `${Math.round(val / 1000)}rb`}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          formatIdr(Number(value) || 0),
                          name === 'settledMinor' ? 'Midtrans Settled' : 'Escrow Dikunci',
                        ]}
                      />
                      <Bar
                        dataKey="settledMinor"
                        name="settledMinor"
                        fill="#4338CA"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="escrowLockedMinor"
                        name="escrowLockedMinor"
                        fill="#047857"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-brand">
                  <Scales className="h-5 w-5" weight="duotone" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-ink">Meja Mediasi Sengketa</p>
                  <p className="text-xs text-muted">Putuskan pencairan, refund, atau split</p>
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/disputes">Buka</Link>
              </Button>
            </Card>

            <Card className="p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-gold-soft text-gold-soft-fg">
                  <Bank className="h-5 w-5" weight="duotone" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-ink">Pencairan Dana Talenta</p>
                  <p className="text-xs text-muted">Verifikasi tujuan rekening &amp; setujui</p>
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/finance">Buka</Link>
              </Button>
            </Card>

            <Card className="p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-emerald-soft text-emerald-accent">
                  <Users className="h-5 w-5" weight="duotone" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-ink">Pengguna &amp; Audit</p>
                  <p className="text-xs text-muted">Inspeksi hash-chain log &amp; sertifikat</p>
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/audit">Buka</Link>
              </Button>
            </Card>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
};
