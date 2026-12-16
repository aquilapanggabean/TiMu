import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bank,
  ChartBar,
  List,
  Moon,
  Scales,
  Scroll,
  ShieldCheck,
  SignOut,
  Sun,
  Users,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { TimuLogo } from '../../components/TimuLogo';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Dialog, DialogContent } from '../../components/ui/dialog';
import { cn } from '../../lib/utils';

interface AdminShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

const ADMIN_NAV = [
  { to: '/admin', label: 'Ringkasan', icon: ChartBar, exact: true },
  { to: '/admin/disputes', label: 'Mediasi Sengketa', icon: Scales, exact: false },
  { to: '/admin/finance', label: 'Keuangan & Pencairan', icon: Bank, exact: false },
  { to: '/admin/users', label: 'Pengguna', icon: Users, exact: false },
  { to: '/admin/audit', label: 'Audit & Sertifikat', icon: Scroll, exact: false },
];

export const AdminShell: React.FC<AdminShellProps> = ({ title, description, children }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { accountEmail, authReady, profile, theme, toggleTheme, logout } = useWorkspace();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (authReady && !accountEmail) {
    return <Navigate to={`/login?next=${encodeURIComponent(`${pathname}${search}`)}`} replace />;
  }

  const isPrivileged =
    profile?.platformRole === 'admin' || profile?.platformRole === 'mediator';

  if (authReady && accountEmail && profile && !isPrivileged) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-line bg-surface p-6 sm:p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-status-error-bg text-status-error-text">
            <ShieldCheck className="h-6 w-6" weight="bold" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <Badge variant="danger">403 · Akses Dibatasi</Badge>
            <h1 className="font-display text-xl font-extrabold text-ink">
              Konsol Khusus Administrator TiMu
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              Akun Anda ({accountEmail}) tidak memiliki izin administrator atau mediator untuk
              membuka konsol operasional ini.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild variant="brand">
              <Link to={profile.activeMode === 'employer' ? '/umkm/dashboard' : '/talent/dashboard'}>
                Kembali ke Ruang Kerja
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Halaman Utama</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isActive = (to: string, exact: boolean) =>
    exact ? pathname === to : pathname.startsWith(to);

  const renderSidebarContent = (onItemClick?: () => void) => (
    <div className="flex h-full flex-col justify-between gap-6 p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2 px-1">
          <Link to="/admin" onClick={onItemClick} aria-label="Konsol Admin TiMu">
            <TimuLogo size="sm" showTagline={false} />
          </Link>
          <Badge variant="brand" className="text-[11px]">
            {profile?.platformRole === 'mediator' ? 'Mediator' : 'Admin'}
          </Badge>
        </div>

        <nav aria-label="Navigasi Konsol Admin" className="space-y-1">
          {ADMIN_NAV.map((item) => {
            const active = isActive(item.to, item.exact);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onItemClick}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
                  active
                    ? 'bg-primary-soft text-brand font-bold'
                    : 'text-muted hover:bg-subtle hover:text-ink'
                )}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  weight={active ? 'fill' : 'regular'}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-line-subtle pt-4">
        <Link
          to={profile?.activeMode === 'employer' ? '/umkm/dashboard' : '/talent/dashboard'}
          onClick={onItemClick}
          className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-bold text-ink hover:bg-subtle transition-colors"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
          <span>Kembali ke Workspace</span>
        </Link>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/');
          }}
          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-status-error-text hover:bg-status-error-bg transition-colors"
        >
          <SignOut className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-canvas text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-line bg-surface sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent className="max-w-xs p-0">
          <div className="flex items-center justify-between border-b border-line-subtle px-4 py-3">
            <span className="font-display text-sm font-bold text-ink">Menu Admin</span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup menu admin"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-subtle"
            >
              <X className="h-4 w-4" weight="bold" aria-hidden="true" />
            </button>
          </div>
          {renderSidebarContent(() => setMobileNavOpen(false))}
        </DialogContent>
      </Dialog>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi admin"
              className="lg:hidden shrink-0"
            >
              <List className="h-4 w-4" weight="bold" aria-hidden="true" />
            </Button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-extrabold text-ink truncate">
                {title}
              </h1>
              <p className="hidden sm:block text-xs text-muted truncate">{description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:block text-right">
              <p className="text-xs font-bold text-ink">{profile?.fullName || 'Administrator'}</p>
              <p className="text-[11px] text-muted">{accountEmail}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" weight="bold" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" weight="bold" aria-hidden="true" />
              )}
            </Button>
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1280px] p-4 sm:p-6 lg:p-8 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};
