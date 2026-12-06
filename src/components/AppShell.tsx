import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Home,
  Lock,
  MessageCircle,
  Moon,
  PlusCircle,
  Search,
  Sparkles,
  Sun,
  User,
  UserRound,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { canAccessWorkspaceMode } from '../lib/domain';
import type { CurrencyCode, WorkspaceMode } from '../types/timu';
import { TimuLogo } from './TimuLogo';
import { DualModeSwitcher } from './DualModeSwitcher';
import { RoleActivationModal } from './RoleActivationModal';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const {
    locale,
    setLocale,
    currency,
    setCurrency,
    theme,
    toggleTheme,
    easyMode,
    toggleEasyMode,
    profile,
    employerProfile,
    blindTalents,
    contracts,
    isDemoWorkspace,
    demoBannerDismissed,
    dismissDemoBanner,
    switchMode,
  } = useWorkspace();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [addRoleTarget, setAddRoleTarget] = useState<WorkspaceMode | null>(null);
  const isEmployerRoute = pathname.startsWith('/employer');
  const requiredRouteMode: WorkspaceMode = isEmployerRoute ? 'employer' : 'talent';
  const lacksRouteRole = Boolean(profile && !canAccessWorkspaceMode(profile, requiredRouteMode));
  const effectiveIsEmployerNav = lacksRouteRole
    ? Boolean(profile?.hasEmployerProfile && !profile?.hasTalentProfile)
    : isEmployerRoute;
  const isId = locale === 'id';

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

  const handleModeChange = async (nextMode: WorkspaceMode) => {
    const ok = await switchMode(nextMode);
    if (!ok) {
      setAddRoleTarget(nextMode);
      return;
    }
    if (nextMode === 'employer') {
      navigate('/employer/discover');
    } else {
      navigate('/talent/dashboard');
    }
  };

  const handleRoleActivated = (activated: WorkspaceMode) => {
    setAddRoleTarget(null);
    if (activated === 'employer') {
      navigate('/employer/discover');
    } else {
      navigate('/talent/first-quest');
    }
  };

  const navItems = effectiveIsEmployerNav
    ? [
        {
          to: '/employer/discover',
          label: easyMode ? 'Cari Pekerja' : isId ? 'Cari Talenta' : 'Discover',
          mobileLabel: easyMode ? 'Pekerja' : isId ? 'Beranda' : 'Discover',
          icon: Compass,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/employer/projects',
          label: easyMode ? 'Pekerjaan Berjalan' : isId ? 'Proyek Saya' : 'My Projects',
          mobileLabel: easyMode ? 'Pekerjaan' : isId ? 'Proyek' : 'Projects',
          icon: Briefcase,
          lockedBadge: false,
          countBadge: pendingApprovalCount,
        },
        {
          to: '/employer/chat',
          label: easyMode ? 'Pesan' : 'Chat',
          mobileLabel: easyMode ? 'Pesan' : 'Chat',
          icon: MessageCircle,
          lockedBadge: unlockedEmployerCount === 0,
          countBadge: 0,
        },
        {
          to: '/employer/profile',
          label: easyMode ? 'Akun Usaha' : isId ? 'Profil & Token' : 'Profile',
          mobileLabel: easyMode ? 'Akun' : isId ? 'Profil' : 'Profile',
          icon: User,
          lockedBadge: false,
          countBadge: 0,
        },
      ]
    : [
        {
          to: '/talent/dashboard',
          label: isId ? 'Beranda' : 'Dashboard',
          mobileLabel: isId ? 'Beranda' : 'Home',
          icon: Home,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/talent/opportunities',
          label: easyMode ? 'Cari Pekerjaan' : isId ? 'Cari Proyek' : 'Find Projects',
          mobileLabel: easyMode ? 'Cari' : isId ? 'Cari' : 'Explore',
          icon: Search,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/talent/my-projects',
          label: easyMode ? 'Pekerjaan Saya' : isId ? 'Proyek Saya' : 'My Projects',
          mobileLabel: easyMode ? 'Kerjaan' : isId ? 'Proyek Saya' : 'My Projects',
          icon: Briefcase,
          lockedBadge: false,
          countBadge: talentActiveContractCount,
        },
        {
          to: '/talent/profile',
          label: isId ? 'Profil' : 'Profile',
          mobileLabel: isId ? 'Profil' : 'Profile',
          icon: User,
          lockedBadge: false,
          countBadge: 0,
        },
      ];

  const isNavActive = (to: string) => {
    if (pathname === to) return true;
    if (to === '/talent/opportunities' && pathname === '/talent/projects') return true;
    if (to === '/talent/my-projects' && pathname === '/talent/chat') return true;
    if (to === '/employer/profile' && pathname === '/employer/billing') return true;
    return false;
  };

  const currentSectionTitle = useMemo(() => {
    if (pathname === '/talent/first-quest') return 'First Quest';
    const match = navItems.find((n) => isNavActive(n.to));
    return match?.label || 'TIMU';
  }, [pathname, navItems]);

  return (
    <div className="min-h-screen w-full bg-canvas text-ink flex">
      {/* Desktop Collapsible Left Navigation Rail (>= 1024px) */}
      <aside
        aria-label={isId ? 'Navigasi Utama' : 'Primary Navigation'}
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-line bg-surface transition-[width] duration-200 ${
          railCollapsed ? 'w-[80px]' : easyMode ? 'w-[320px]' : 'w-[264px]'
        }`}
      >
        {/* Rail Header */}
        <div className="flex h-16 items-center justify-between border-b border-line px-4">
          <Link
            to="/"
            aria-label="TIMU Titik Temu"
            className="flex items-center overflow-hidden focus-visible:rounded-lg"
          >
            {railCollapsed ? (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand font-display text-base font-extrabold text-brand-fg">
                T
              </span>
            ) : (
              <TimuLogo size="sm" showTagline />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setRailCollapsed((v) => !v)}
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink transition-colors"
          >
            {railCollapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Dual-Mode Switcher / Opt-in Add Role */}
        {!railCollapsed && (
          <div className="px-4 pt-4">
            <DualModeSwitcher
              mode={effectiveIsEmployerNav ? 'employer' : 'talent'}
              onChange={handleModeChange}
              onRequestAddRole={(role) => setAddRoleTarget(role)}
              compact
            />
          </div>
        )}

        {/* Primary Links */}
        <nav className={`flex-1 px-3 py-4 ${easyMode ? 'space-y-2' : 'space-y-1'}`}>
          {navItems.map((item) => {
            const active = isNavActive(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                title={railCollapsed ? item.label : undefined}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 font-semibold transition-colors whitespace-nowrap ${
                  easyMode ? 'min-h-[52px] text-base' : 'min-h-[44px] text-sm'
                } ${
                  active
                    ? 'bg-gold-soft text-gold-soft-fg font-bold'
                    : 'text-muted hover:bg-subtle hover:text-ink'
                } ${railCollapsed ? 'justify-center px-0' : ''}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="relative flex items-center justify-center shrink-0">
                    <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.1 : 1.75} aria-hidden="true" />
                    {item.lockedBadge && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-ink text-surface"
                      >
                        <Lock className="h-2 w-2" strokeWidth={2.5} />
                      </span>
                    )}
                  </span>
                  {!railCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!railCollapsed && item.countBadge > 0 && (
                  <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
                    {item.countBadge}
                  </span>
                )}
              </Link>
            );
          })}

          {!effectiveIsEmployerNav && !railCollapsed && !easyMode && (
            <Link
              to="/talent/first-quest"
              aria-current={pathname === '/talent/first-quest' ? 'page' : undefined}
              className={`mt-2 flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                pathname === '/talent/first-quest'
                  ? 'bg-gold-soft text-gold-soft-fg font-bold'
                  : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              <Sparkles className="h-[19px] w-[19px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">First Quest</span>
            </Link>
          )}
        </nav>

        {/* Bottom Token Summary (Employer) or Quick Theme/Locale Footer */}
        <div className="border-t border-line p-3 space-y-2.5">
          {effectiveIsEmployerNav && !railCollapsed && !easyMode && (
            <Link
              to="/employer/profile"
              className="flex items-center justify-between rounded-xl border border-line bg-gold-soft px-3.5 py-2.5 text-xs font-bold text-gold-soft-fg transition-colors hover:opacity-90"
            >
              <span className="inline-flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold text-[11px] font-extrabold text-gold-fg">
                  T
                </span>
                <span>{isId ? 'Saldo Token' : 'Token Balance'}</span>
              </span>
              <span className="text-sm font-extrabold tabular-nums">
                {employerProfile?.tokenBalance ?? 0}
              </span>
            </Link>
          )}

          {!railCollapsed && (
            <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
              {!easyMode && (
                <>
                  <button
                    type="button"
                    onClick={() => setLocale(isId ? 'en' : 'id')}
                    aria-label={isId ? 'Switch to English' : 'Ubah ke Bahasa Indonesia'}
                    className="min-h-[36px] rounded-lg border border-line bg-canvas px-2.5 font-semibold text-ink hover:bg-subtle"
                  >
                    {isId ? 'ID' : 'EN'}
                  </button>
                  <select
                    aria-label={isId ? 'Mata uang' : 'Currency'}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="min-h-[36px] rounded-lg border border-line bg-canvas px-2 font-semibold text-ink"
                  >
                    <option value="IDR">IDR</option>
                    <option value="USD">USD</option>
                    <option value="SGD">SGD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-canvas text-ink hover:bg-subtle ml-auto"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Main Column (Full-width responsive canvas) */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Top Utility Header: Mobile/Tablet Compact Bar + Desktop Contextual Strip */}
        <header className="sticky top-0 z-30 flex min-h-[56px] lg:min-h-[64px] items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 sm:px-6 lg:px-8 py-2 backdrop-blur-md">
          {/* Left: Brand on Mobile/Tablet, Section Title on Desktop */}
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" aria-label="TIMU Home" className="lg:hidden shrink-0">
              <TimuLogo size="sm" showTagline={false} />
            </Link>
            <span className="hidden lg:inline-block truncate font-display text-base font-bold text-ink">
              {currentSectionTitle}
            </span>
            {isDemoWorkspace && !demoBannerDismissed && !easyMode && (
              <div className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-1 text-xs font-medium text-muted">
                <span>Demo Workspace</span>
                <button
                  type="button"
                  onClick={dismissDemoBanner}
                  aria-label="Dismiss demo workspace notice"
                  className="rounded-full p-0.5 hover:bg-line text-muted hover:text-ink"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Center Tablet Nav Links (640px - 1023px only) */}
          <nav
            aria-label={isId ? 'Navigasi Tablet' : 'Tablet Navigation'}
            className="hidden sm:flex lg:hidden items-center gap-1"
          >
            {navItems.map((item) => {
              const active = isNavActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active ? 'bg-gold-soft text-gold-soft-fg font-bold' : 'text-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Easy Mode Toggle + Employer Token Chip + Quick Utility Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleEasyMode}
              aria-pressed={easyMode}
              data-testid="easy-mode-toggle"
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition-colors whitespace-nowrap ${
                easyMode
                  ? 'border-brand bg-brand text-brand-fg shadow-xs'
                  : 'border-line-strong bg-subtle text-ink hover:border-brand'
              }`}
            >
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{easyMode ? 'Mode Sederhana: AKTIF' : 'Mode Sederhana'}</span>
            </button>

            {isEmployerRoute && !easyMode && (
              <Link
                to="/employer/profile"
                className="hidden sm:inline-flex min-h-[38px] items-center gap-2 rounded-full bg-gold-soft px-3 py-1 text-xs font-bold text-gold-soft-fg transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gold text-[10px] font-extrabold text-gold-fg">
                  T
                </span>
                <span className="tabular-nums">
                  {employerProfile?.tokenBalance ?? 0} {isId ? 'Token' : 'Tokens'}
                </span>
              </Link>
            )}

            {!easyMode && (
              <button
                type="button"
                onClick={() => setLocale(isId ? 'en' : 'id')}
                aria-label={isId ? 'Switch to English' : 'Ubah ke Bahasa Indonesia'}
                className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl border border-line bg-canvas px-2.5 text-xs font-bold text-ink hover:bg-subtle"
              >
                {isId ? 'ID' : 'EN'}
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-line bg-canvas text-ink hover:bg-subtle transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Main Scrollable Content Area */}
        <main
          className={`mx-auto w-full max-w-[1200px] flex-1 px-4 pb-24 sm:px-6 sm:pb-10 lg:px-8 ${
            easyMode ? 'py-6 lg:py-8 space-y-6' : 'py-5 lg:py-7'
          }`}
        >
          {lacksRouteRole ? (
            <section
              data-testid="role-gate-card"
              className="mx-auto my-10 max-w-lg rounded-[24px] border border-line bg-surface p-6 sm:p-8 text-center shadow-card space-y-5"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-soft text-gold-soft-fg">
                {requiredRouteMode === 'employer' ? (
                  <Briefcase className="h-7 w-7" aria-hidden="true" />
                ) : (
                  <UserRound className="h-7 w-7" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-xl font-extrabold text-ink">
                  {requiredRouteMode === 'employer'
                    ? isId
                      ? 'Mode Pemberi Kerja (UMKM) Belum Aktif'
                      : 'Employer (SME) Mode Not Active Yet'
                    : isId
                    ? 'Mode Pencari Kerja (Talenta) Belum Aktif'
                    : 'Job Seeker (Talent) Mode Not Active Yet'}
                </h1>
                <p className="text-sm text-muted leading-relaxed">
                  {requiredRouteMode === 'employer'
                    ? isId
                      ? 'Akun Anda saat ini hanya menggunakan mode Pencari Kerja. Tambahkan mode UMKM untuk mencari talenta dan memposting proyek.'
                      : 'Your account is currently Talent-only. Add SME mode to discover talent and post projects.'
                    : isId
                    ? 'Akun Anda saat ini hanya menggunakan mode UMKM. Tambahkan mode Pencari Kerja untuk mengisi First Quest dan melamar proyek.'
                    : 'Your account is currently SME-only. Add Talent mode to complete First Quest and apply to projects.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  data-testid="role-gate-activate-btn"
                  onClick={() => setAddRoleTarget(requiredRouteMode)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-fg hover:bg-brand-hover transition-colors"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  {requiredRouteMode === 'employer'
                    ? isId
                      ? 'Tambah Mode UMKM'
                      : 'Add SME Mode'
                    : isId
                    ? 'Tambah Mode Pencari Kerja'
                    : 'Add Job Seeker Mode'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(requiredRouteMode === 'employer' ? '/talent/dashboard' : '/employer/discover')
                  }
                  className="inline-flex min-h-[46px] items-center rounded-xl border border-line-strong bg-canvas px-4 text-sm font-semibold text-ink hover:bg-subtle"
                >
                  {requiredRouteMode === 'employer'
                    ? isId
                      ? 'Kembali ke Mode Talenta'
                      : 'Back to Talent Mode'
                    : isId
                    ? 'Kembali ke Mode UMKM'
                    : 'Back to SME Mode'}
                </button>
              </div>
            </section>
          ) : (
            children
          )}
        </main>
      </div>

      <RoleActivationModal
        targetRole={addRoleTarget}
        onClose={() => setAddRoleTarget(null)}
        onActivated={handleRoleActivated}
      />

      {/* Mobile Bottom Navigation Bar (< 640px / PWA only, clean 64px height) */}
      <nav
        aria-label={isId ? 'Navigasi Mobile' : 'Mobile Navigation'}
        className="sm:hidden fixed right-0 bottom-0 left-0 z-40 border-t border-line bg-surface/95 px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md shadow-nav"
      >
        <div className="grid grid-cols-4 gap-1">
          {navItems.map((item) => {
            const active = isNavActive(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl focus-visible:rounded-xl"
              >
                <span
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-gold-soft text-gold-soft-fg' : 'text-muted'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.15 : 1.75} aria-hidden="true" />
                  {item.lockedBadge && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-ink text-surface"
                    >
                      <Lock className="h-2 w-2" strokeWidth={2.5} />
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] leading-tight whitespace-nowrap ${
                    active ? 'font-bold text-ink' : 'font-medium text-muted'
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
