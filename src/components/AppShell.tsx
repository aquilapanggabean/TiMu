import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowsLeftRight,
  Briefcase,
  ChatCircle,
  Compass,
  Eye,
  House,
  Lock,
  MagnifyingGlass,
  Moon,
  PlusCircle,
  ShieldCheck,
  SignOut,
  Sun,
  User,
  UserCircle,
  Wallet,
  WifiSlash,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  canAccessWorkspaceMode,
  formatMoney,
  getMissingWorkspaceMode,
  isDualModeAccount,
} from '../lib/domain';
import type { WorkspaceMode } from '../types/timu';
import { TimuLogo } from './TimuLogo';
import { RoleActivationModal } from './RoleActivationModal';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Button } from './ui/button';

interface AppShellProps {
  children: React.ReactNode;
}

/**
 * TiMu v2 App Shell (Figma P4–P8 & Mobile 390px)
 * - Topbar: 64px standard / 72px Mode Sederhana, bg-surface (#FFFFFF), border-line-subtle (#E6E2DA)
 * - Controls: Mode Sederhana switch, Mode UMKM ⇄ Mode Talenta role switcher, Token / Dompet balance chip, theme & avatar menu
 * - Mobile (< 768px): 64px bottom navigation bar with >= 48px touch targets
 */
export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const {
    accountEmail,
    authReady,
    locale,
    setLocale,
    currency,
    theme,
    toggleTheme,
    easyMode,
    toggleEasyMode,
    profile,
    employerProfile,
    walletTransactions,
    blindTalents,
    contracts,
    switchMode,
    logout,
  } = useWorkspace();

  const [addRoleTarget, setAddRoleTarget] = useState<WorkspaceMode | null>(null);

  // Support Figma P5 deep link (/umkm/dashboard?easy=1)
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get('easy') === '1' && !easyMode) {
      toggleEasyMode();
    }
  }, [search, easyMode, toggleEasyMode]);

  const isWorkspaceRoute = pathname.startsWith('/workspace');
  const isEmployerRoute =
    pathname.startsWith('/employer') ||
    pathname.startsWith('/umkm') ||
    (isWorkspaceRoute && profile?.activeMode === 'employer');

  const requiredRouteMode: WorkspaceMode = isEmployerRoute ? 'employer' : 'talent';
  const lacksRouteRole = Boolean(
    !isWorkspaceRoute && profile && !canAccessWorkspaceMode(profile, requiredRouteMode)
  );
  const effectiveIsEmployerNav = lacksRouteRole
    ? Boolean(profile?.hasEmployerProfile && !profile?.hasTalentProfile)
    : isEmployerRoute;
  const isId = locale === 'id';
  const isAdminOrMediator =
    profile?.platformRole === 'admin' || profile?.platformRole === 'mediator';

  const unlockedEmployerCount = useMemo(
    () => blindTalents.filter((c) => c.isUnlocked).length,
    [blindTalents]
  );

  const pendingApprovalCount = useMemo(
    () =>
      contracts.filter(
        (c) => c.employerId === profile?.id && c.escrowStatus === 'deliverable_submitted'
      ).length,
    [contracts, profile?.id]
  );

  const talentActiveContractCount = useMemo(
    () =>
      contracts.filter(
        (c) =>
          c.talentId === profile?.id &&
          c.escrowStatus !== 'released' &&
          c.escrowStatus !== 'refunded'
      ).length,
    [contracts, profile?.id]
  );

  const availableWalletMinor = useMemo(() => {
    return walletTransactions.reduce((sum, tx) => {
      if (tx.type === 'escrow_release') return sum + tx.amountMinor;
      if (tx.type === 'withdrawal' && tx.status !== 'failed') return sum - tx.amountMinor;
      return sum;
    }, 0);
  }, [walletTransactions]);

  // Login-First Gateway enforcement for all protected routes
  if (authReady && !accountEmail) {
    return <Navigate to={`/login?next=${encodeURIComponent(`${pathname}${search}`)}`} replace />;
  }

  const handleModeChange = async (nextMode: WorkspaceMode) => {
    const ok = await switchMode(nextMode);
    if (!ok) {
      setAddRoleTarget(nextMode);
      return;
    }
    if (nextMode === 'employer') {
      navigate('/umkm/dashboard');
    } else {
      navigate('/talent/dashboard');
    }
  };

  const handleRoleActivated = (activated: WorkspaceMode) => {
    setAddRoleTarget(null);
    if (activated === 'employer') {
      navigate('/umkm/dashboard');
    } else {
      navigate('/talent/first-quest');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const dualMode = isDualModeAccount(profile);
  const missingRole = getMissingWorkspaceMode(profile);

  const displayOwnerName = effectiveIsEmployerNav
    ? employerProfile?.businessName || profile?.fullName
    : profile?.fullName;

  const initials = displayOwnerName
    ? displayOwnerName
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'TM';

  const navItems = effectiveIsEmployerNav
    ? [
        {
          to: '/umkm/dashboard',
          label: isId ? 'Beranda' : 'Dashboard',
          mobileLabel: isId ? 'Beranda' : 'Home',
          icon: House,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/umkm/talents',
          label: easyMode ? 'Cari Pekerja' : isId ? 'Cari Talenta' : 'Discover',
          mobileLabel: easyMode ? 'Pekerja' : isId ? 'Talenta' : 'Talent',
          icon: Compass,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/employer/projects',
          label: easyMode ? 'Pekerjaan' : isId ? 'Proyek' : 'Projects',
          mobileLabel: easyMode ? 'Pekerjaan' : isId ? 'Proyek' : 'Projects',
          icon: Briefcase,
          lockedBadge: false,
          countBadge: pendingApprovalCount,
        },
        {
          to: '/employer/chat',
          label: isId ? 'Pesan' : 'Chat',
          mobileLabel: isId ? 'Pesan' : 'Chat',
          icon: ChatCircle,
          lockedBadge: unlockedEmployerCount === 0,
          countBadge: 0,
        },
      ]
    : [
        {
          to: '/talent/dashboard',
          label: isId ? 'Beranda' : 'Dashboard',
          mobileLabel: isId ? 'Beranda' : 'Home',
          icon: House,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/talent/opportunities',
          label: easyMode ? 'Cari Kerja' : isId ? 'Cari Proyek' : 'Find Projects',
          mobileLabel: isId ? 'Cari' : 'Explore',
          icon: MagnifyingGlass,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/talent/my-projects',
          label: easyMode ? 'Kerjaan' : isId ? 'Proyek Saya' : 'My Projects',
          mobileLabel: isId ? 'Proyek' : 'Projects',
          icon: Briefcase,
          lockedBadge: false,
          countBadge: talentActiveContractCount,
        },
        {
          to: '/talent/wallet',
          label: isId ? 'Dompet' : 'Wallet',
          mobileLabel: isId ? 'Dompet' : 'Wallet',
          icon: Wallet,
          lockedBadge: false,
          countBadge: 0,
        },
      ];

  const isNavActive = (to: string) => {
    if (pathname === to) return true;
    if (to === '/umkm/talents' && pathname === '/employer/discover') return true;
    if (
      to === '/employer/projects' &&
      (pathname === '/umkm/projects/new' ||
        (pathname.startsWith('/workspace') && effectiveIsEmployerNav))
    ) {
      return true;
    }
    if (to === '/talent/opportunities' && pathname === '/talent/projects') return true;
    if (
      to === '/talent/my-projects' &&
      (pathname === '/talent/chat' ||
        (pathname.startsWith('/workspace') && !effectiveIsEmployerNav))
    ) {
      return true;
    }
    return false;
  };

  return (
    <div className="min-h-screen w-full bg-canvas text-ink flex flex-col">
      {/* Sticky Topbar (64px standard / 72px Mode Sederhana — Figma P4 13:193 & P5 13:266) */}
      <header
        className={`sticky top-0 z-[1000] w-full border-b border-line-subtle bg-surface safe-top transition-colors ${
          easyMode ? 'min-h-[72px]' : 'min-h-[64px]'
        }`}
      >
        <div className="mx-auto flex h-full min-h-[inherit] max-w-[1280px] items-center justify-between gap-1.5 sm:gap-4 px-3 sm:px-6 lg:px-8">
          {/* Left: Brand Logo + Primary Navigation */}
          <div className="flex items-center gap-3 xl:gap-7 shrink-0">
            <Link
              to={effectiveIsEmployerNav ? '/umkm/dashboard' : '/talent/dashboard'}
              aria-label="TiMu Titik Temu Beranda Ruang Kerja"
              className="shrink-0 focus-visible:rounded-lg"
            >
              <span className="sm:hidden">
                <TimuLogo size="sm" showTagline={false} />
              </span>
              <span className="hidden sm:inline-flex">
                <TimuLogo size="sm" showTagline />
              </span>
            </Link>

            <nav
              aria-label={isId ? 'Navigasi Utama' : 'Primary Navigation'}
              className="hidden lg:flex items-center gap-1.5"
            >
              {navItems.map((item) => {
                const active = isNavActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] px-3.5 py-2 type-label-ui whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-brand-soft text-brand'
                        : 'text-muted hover:bg-subtle hover:text-ink'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.countBadge > 0 && (
                      <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-brand px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-brand-fg">
                        {item.countBadge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Mode Sederhana Switch, Role Switcher (Mode UMKM ⇄ Mode Talenta), Balance Chip, Theme, Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleEasyMode}
              aria-pressed={easyMode}
              aria-label={easyMode ? 'Mode Sederhana: AKTIF' : 'Mode Sederhana'}
              data-testid="easy-mode-toggle"
              className={`inline-flex h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 sm:px-3 font-sans text-[12px] font-semibold tracking-[0.02em] transition-colors whitespace-nowrap ${
                easyMode
                  ? 'bg-brand-soft text-brand'
                  : 'bg-subtle text-muted hover:text-ink'
              }`}
            >
              <Eye className="h-[16px] w-[16px] shrink-0" weight="bold" aria-hidden="true" />
              <span className="sm:hidden">{easyMode ? 'Sederhana ✓' : 'Sederhana'}</span>
              <span className="hidden sm:inline">
                {easyMode ? 'Mode Sederhana: AKTIF' : 'Mode Sederhana'}
              </span>
            </button>

            {/* Role Switcher: Mode UMKM ⇄ Mode Talenta (Figma P4 13:218 & P8 13:567) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-testid="role-switcher-trigger"
                  className="hidden md:inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] bg-brand-soft px-3 py-2 font-sans text-[11px] sm:text-[12px] font-semibold tracking-[0.02em] text-brand hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  <span>{effectiveIsEmployerNav ? 'Mode UMKM' : 'Mode Talenta'}</span>
                  <ArrowsLeftRight className="h-3.5 w-3.5 shrink-0" weight="bold" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-64">
                <DropdownMenuLabel>
                  {isId ? 'Beralih Peran Ruang Kerja' : 'Switch Workspace Role'}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => void handleModeChange('employer')}
                  className={effectiveIsEmployerNav ? 'bg-brand-soft text-brand' : undefined}
                >
                  <Briefcase className="h-4 w-4 shrink-0" weight="duotone" aria-hidden="true" />
                  <span className="flex-1">Mode UMKM</span>
                  <span className="text-[11px] font-semibold text-caption">
                    {profile?.hasEmployerProfile
                      ? effectiveIsEmployerNav
                        ? 'Aktif'
                        : 'Beralih'
                      : 'Aktifkan'}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => void handleModeChange('talent')}
                  className={!effectiveIsEmployerNav ? 'bg-brand-soft text-brand' : undefined}
                >
                  <UserCircle className="h-4 w-4 shrink-0" weight="duotone" aria-hidden="true" />
                  <span className="flex-1">Mode Talenta</span>
                  <span className="text-[11px] font-semibold text-caption">
                    {profile?.hasTalentProfile
                      ? !effectiveIsEmployerNav
                        ? 'Aktif'
                        : 'Beralih'
                      : 'Aktifkan'}
                  </span>
                </DropdownMenuItem>
                {!dualMode && missingRole && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setAddRoleTarget(missingRole)}
                      className="text-brand"
                    >
                      <PlusCircle className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                      <span>
                        {missingRole === 'employer' ? 'Tambah Mode UMKM' : 'Tambah Mode Talenta'}
                      </span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Balance Chip: Gold Token for UMKM / Emerald Dompet for Talenta (no box-in-box borders) */}
            {effectiveIsEmployerNav ? (
              <Link
                to="/umkm/billing"
                className="hidden sm:inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] bg-gold-soft px-3 py-2 font-mono-num text-[12px] font-bold text-gold-ink hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                {employerProfile?.tokenBalance ?? 0} Token
              </Link>
            ) : (
              <Link
                to="/talent/wallet"
                className="hidden sm:inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] bg-emerald-soft px-3 py-2 text-[12px] font-semibold text-emerald-ink hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Dompet:{' '}
                <span className="ml-1 font-mono-num font-bold">
                  {formatMoney(Math.max(0, availableWalletMinor), currency, locale)}
                </span>
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-subtle text-ink hover:opacity-90 transition-opacity"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" weight="bold" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" weight="bold" aria-hidden="true" />
              )}
            </button>

            {/* Profile Avatar Menu (Figma node 13:222) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={isId ? 'Menu Profil Pengguna' : 'User Profile Menu'}
                  className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-brand font-sans text-[12px] font-semibold tracking-[0.02em] text-brand-fg hover:bg-brand-hover transition-colors"
                >
                  {initials}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-64">
                <div className="px-3 py-2">
                  <p className="truncate text-xs font-bold text-ink">
                    {displayOwnerName || 'Pengguna TiMu'}
                  </p>
                  <p className="truncate text-[11px] text-caption">{accountEmail}</p>
                </div>
                <DropdownMenuSeparator />

                {isAdminOrMediator && (
                  <DropdownMenuItem
                    onSelect={() => navigate('/admin')}
                    className="text-brand"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" weight="duotone" aria-hidden="true" />
                    <span>Konsol Admin &amp; Mediasi</span>
                  </DropdownMenuItem>
                )}

                <DropdownMenuItem
                  onSelect={() =>
                    navigate(effectiveIsEmployerNav ? '/umkm/billing' : '/talent/profile')
                  }
                >
                  <User className="h-4 w-4 shrink-0 text-caption" weight="duotone" aria-hidden="true" />
                  <span>{effectiveIsEmployerNav ? 'Profil & Token UMKM' : 'Profil Talenta'}</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onSelect={() =>
                    void handleModeChange(effectiveIsEmployerNav ? 'talent' : 'employer')
                  }
                >
                  <ArrowsLeftRight
                    className="h-4 w-4 shrink-0 text-brand"
                    weight="bold"
                    aria-hidden="true"
                  />
                  <span>
                    {effectiveIsEmployerNav
                      ? 'Beralih ke Mode Talenta'
                      : 'Beralih ke Mode UMKM'}
                  </span>
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={() => setLocale(isId ? 'en' : 'id')}>
                  <span className="font-mono-num text-xs font-bold text-caption">
                    {isId ? 'EN' : 'ID'}
                  </span>
                  <span>{isId ? 'Bahasa Inggris (EN)' : 'Bahasa Indonesia (ID)'}</span>
                </DropdownMenuItem>

                <DropdownMenuItem onSelect={() => navigate('/')}>
                  <House className="h-4 w-4 shrink-0 text-caption" weight="duotone" aria-hidden="true" />
                  <span>Halaman Utama TiMu</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void handleLogout()}
                  className="text-status-error-text hover:bg-status-error-bg focus:bg-status-error-bg"
                >
                  <SignOut className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                  <span>{isId ? 'Keluar Akun' : 'Sign Out'}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* PWA Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          data-testid="pwa-offline-banner"
          className="w-full border-b border-line-subtle bg-gold-soft px-4 py-2.5 text-center type-body-sm font-semibold text-gold-ink"
        >
          <span className="inline-flex items-center justify-center gap-2">
            <WifiSlash className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
            <span>Anda sedang dalam mode offline. Menampilkan data cache terakhir.</span>
          </span>
        </div>
      )}

      {/* Main Content Container */}
      <main
        className={`mx-auto w-full max-w-[1200px] flex-1 px-4 pb-24 md:pb-12 sm:px-6 lg:px-6 ${
          easyMode ? 'py-7 lg:py-9 space-y-6' : 'py-6 lg:py-8'
        }`}
      >
        {lacksRouteRole ? (
          <section
            data-testid="role-gate-card"
            className="mx-auto my-10 max-w-lg rounded-[var(--radius-xl)] border border-line-subtle bg-surface p-6 sm:p-8 text-center shadow-card space-y-5"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-gold-soft text-gold-ink">
              {requiredRouteMode === 'employer' ? (
                <Briefcase className="h-7 w-7" weight="duotone" aria-hidden="true" />
              ) : (
                <UserCircle className="h-7 w-7" weight="duotone" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-2">
              <h1 className="type-h2 text-ink">
                {requiredRouteMode === 'employer'
                  ? 'Mode Pemberi Kerja (UMKM) Belum Aktif'
                  : 'Mode Pencari Kerja (Talenta) Belum Aktif'}
              </h1>
              <p className="type-body-sm text-muted">
                {requiredRouteMode === 'employer'
                  ? 'Akun Anda saat ini hanya menggunakan mode Pencari Kerja. Tambahkan mode UMKM untuk mencari talenta dan menerbitkan proyek.'
                  : 'Akun Anda saat ini hanya menggunakan mode UMKM. Tambahkan mode Pencari Kerja untuk mengisi First Quest dan melamar proyek.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button
                type="button"
                variant="brand"
                size="lg"
                data-testid="role-gate-activate-btn"
                onClick={() => setAddRoleTarget(requiredRouteMode)}
              >
                <PlusCircle className="h-4 w-4" weight="bold" aria-hidden="true" />
                {requiredRouteMode === 'employer'
                  ? 'Tambah Mode UMKM'
                  : 'Tambah Mode Pencari Kerja'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() =>
                  navigate(
                    requiredRouteMode === 'employer' ? '/talent/dashboard' : '/umkm/dashboard'
                  )
                }
              >
                {requiredRouteMode === 'employer'
                  ? 'Kembali ke Mode Talenta'
                  : 'Kembali ke Mode UMKM'}
              </Button>
            </div>
          </section>
        ) : (
          children
        )}
      </main>

      <RoleActivationModal
        targetRole={addRoleTarget}
        onClose={() => setAddRoleTarget(null)}
        onActivated={handleRoleActivated}
      />

      {/* Mobile Bottom Navigation Bar (64px height, < 768px — Figma 4:504) */}
      <nav
        aria-label={isId ? 'Navigasi Mobile' : 'Mobile Navigation'}
        className="md:hidden fixed right-0 bottom-0 left-0 z-40 h-[64px] border-t border-line-subtle bg-surface px-2 pb-[env(safe-area-inset-bottom)] shadow-nav"
      >
        <div className="grid h-full grid-cols-4 gap-1">
          {navItems.map((item) => {
            const active = isNavActive(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] focus-visible:rounded-[var(--radius-md)]"
              >
                <span
                  className={`relative flex h-[28px] w-[44px] items-center justify-center rounded-[var(--radius-sm)] transition-colors ${
                    active ? 'bg-brand-soft text-brand' : 'text-caption'
                  }`}
                >
                  <Icon
                    className="h-[20px] w-[20px]"
                    weight={active ? 'fill' : 'regular'}
                    aria-hidden="true"
                  />
                  {item.lockedBadge && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-ink text-surface"
                    >
                      <Lock className="h-2.5 w-2.5" weight="bold" />
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] leading-tight whitespace-nowrap ${
                    active ? 'font-semibold text-brand' : 'font-medium text-caption'
                  }`}
                >
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
