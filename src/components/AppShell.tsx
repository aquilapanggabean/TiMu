import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowsLeftRight,
  Briefcase,
  ChatCircle,
  Coins,
  Compass,
  Eye,
  FolderOpen,
  House,
  List,
  Lock,
  MagnifyingGlass,
  Plus,
  PlusCircle,
  ShieldCheck,
  SignOut,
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
import { QuickTokenTopUpModal } from './QuickTokenTopUpModal';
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from './ui/tooltip';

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
    currency,
    easyMode,
    toggleEasyMode,
    profile,
    employerProfile,
    walletTransactions,
    blindTalents,
    conversations,
    contracts,
    switchMode,
    logout,
  } = useWorkspace();

  const [addRoleTarget, setAddRoleTarget] = useState<WorkspaceMode | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [quickTopUpOpen, setQuickTopUpOpen] = useState(false);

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

  const employerConversationCount = useMemo(
    () => conversations.filter((c) => c.employerId === profile?.id).length,
    [conversations, profile?.id]
  );

  const employerActiveWorkspaceCount = useMemo(
    () =>
      contracts.filter(
        (c) =>
          c.employerId === profile?.id &&
          c.escrowStatus !== 'released' &&
          c.escrowStatus !== 'refunded'
      ).length,
    [contracts, profile?.id]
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
          lockedBadge: unlockedEmployerCount === 0 && employerConversationCount === 0,
          countBadge: 0,
        },
        {
          to: '/workspace',
          label: isId ? 'Ruang Kerja' : 'Workspace',
          mobileLabel: isId ? 'Kerja' : 'Work',
          icon: FolderOpen,
          lockedBadge: false,
          countBadge: employerActiveWorkspaceCount,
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
          countBadge: 0,
        },
        {
          to: '/talent/chat',
          label: isId ? 'Pesan' : 'Chat',
          mobileLabel: isId ? 'Pesan' : 'Chat',
          icon: ChatCircle,
          lockedBadge: false,
          countBadge: 0,
        },
        {
          to: '/workspace',
          label: isId ? 'Ruang Kerja' : 'Workspace',
          mobileLabel: isId ? 'Kerja' : 'Work',
          icon: FolderOpen,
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

  const mobileNavItems = effectiveIsEmployerNav ? navItems : navItems.slice(0, 5);

  const isNavActive = (to: string) => {
    if (pathname === to) return true;
    if (to === '/umkm/talents' && pathname === '/employer/discover') return true;
    if (to === '/employer/projects' && pathname === '/umkm/projects/new') {
      return true;
    }
    if (to === '/workspace' && pathname.startsWith('/workspace')) {
      return true;
    }
    if (to === '/talent/opportunities' && pathname === '/talent/projects') return true;
    return false;
  };

  return (
    <TooltipProvider delayDuration={200}>
    <div className="min-h-screen w-full bg-canvas text-ink flex flex-col">
      {/* Sticky Topbar: Completely transforms in Mode Sederhana into a clean, spacious 2-tier guided shell */}
      {easyMode ? (
        <header
          data-testid="easy-mode-helper-bar"
          className="no-print sticky top-0 z-40 w-full border-b-2 border-brand/25 bg-surface shadow-card safe-top animate-fade-slide"
        >
          <div className="mx-auto max-w-[960px] px-4 sm:px-6 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Link
                  to={effectiveIsEmployerNav ? '/umkm/dashboard' : '/talent/dashboard'}
                  aria-label="TiMu Beranda Mode Sederhana"
                  className="shrink-0"
                >
                  <TimuLogo size="sm" showTagline={false} />
                </Link>
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-brand px-3 py-1 text-xs font-extrabold text-brand-fg shadow-xs">
                  <Eye className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  Mode Sederhana
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {effectiveIsEmployerNav ? (
                  <button
                    type="button"
                    data-testid="topbar-buy-token-btn"
                    onClick={() => setQuickTopUpOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] border-2 border-gold/50 bg-gold-soft px-3.5 py-2 text-xs font-extrabold text-gold-ink hover:bg-gold hover:text-gold-fg transition-colors"
                  >
                    <Coins className="h-4 w-4" weight="duotone" aria-hidden="true" />
                    <span className="tabular-nums">{employerProfile?.tokenBalance ?? 0} Token</span>
                    <span className="rounded-md bg-gold px-1.5 py-0.5 text-[10px] text-gold-fg">
                      + Beli
                    </span>
                  </button>
                ) : (
                  <Link
                    to="/talent/wallet"
                    className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border-2 border-emerald-accent/30 bg-emerald-soft px-3.5 py-2 text-xs font-extrabold text-emerald-ink"
                  >
                    Saldo: {formatMoney(Math.max(0, availableWalletMinor), currency, locale)}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={toggleEasyMode}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] border-2 border-line-strong bg-canvas px-3.5 py-2 text-xs font-extrabold text-ink hover:border-brand hover:text-brand transition-colors"
                >
                  <span>Mode Normal</span>
                </button>
              </div>
            </div>

            {/* Big, Unmistakable 4-Button Navigation for Mode Sederhana */}
            <nav
              aria-label="Navigasi Mode Sederhana"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {(effectiveIsEmployerNav
                ? [
                    { to: '/umkm/dashboard', label: 'Beranda', icon: House, badge: 0 },
                    { to: '/employer/projects', label: 'Pekerjaan', icon: Briefcase, badge: pendingApprovalCount },
                    { to: '/employer/chat', label: 'Pesan', icon: ChatCircle, badge: 0 },
                    { to: '/workspace', label: 'Ruang Kerja', icon: FolderOpen, badge: employerActiveWorkspaceCount },
                  ]
                : [
                    { to: '/talent/dashboard', label: 'Beranda', icon: House, badge: 0 },
                    { to: '/talent/opportunities', label: 'Cari Kerja', icon: MagnifyingGlass, badge: 0 },
                    { to: '/talent/chat', label: 'Pesan', icon: ChatCircle, badge: 0 },
                    { to: '/workspace', label: 'Ruang Kerja', icon: FolderOpen, badge: talentActiveContractCount },
                  ]
              ).map((item) => {
                const active = isNavActive(item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={`timu-card-interactive flex min-h-[50px] items-center justify-center gap-2 rounded-[var(--radius-lg)] border-2 px-3 py-2 text-sm font-extrabold transition-colors ${
                      active
                        ? 'border-brand bg-brand text-brand-fg shadow-xs'
                        : 'border-line bg-canvas text-ink hover:border-brand/50 hover:bg-brand-soft/40'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" weight={active ? 'fill' : 'duotone'} aria-hidden="true" />
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span
                        className={`rounded-[var(--radius-sm)] px-2 py-0.5 tabular-nums text-xs font-extrabold ${
                          active ? 'bg-surface text-brand' : 'bg-brand text-brand-fg'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </header>
      ) : (
      <header
        className="sticky top-0 z-40 w-full border-b border-line-subtle bg-surface safe-top transition-colors min-h-[64px]"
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
                      <span className="inline-flex min-w-[20px] items-center justify-center rounded-[var(--radius-sm)] bg-brand px-1.5 py-0.5 tabular-nums text-[11px] font-bold text-brand-fg">
                        {item.countBadge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Role Switcher (Mode UMKM ⇄ Mode Talenta), Balance Chip, Mobile Drawer, Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Role Switcher: Mode UMKM ⇄ Mode Talenta */}
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      data-testid="role-switcher-trigger"
                      className="hidden md:inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] bg-brand-soft px-3 py-2 font-sans text-[12px] font-semibold tracking-[0.02em] text-brand hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      <span>{effectiveIsEmployerNav ? 'Mode UMKM' : 'Mode Talenta'}</span>
                      <ArrowsLeftRight className="h-3.5 w-3.5 shrink-0" weight="bold" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Ganti peran ruang kerja (UMKM / Talenta)</TooltipContent>
              </Tooltip>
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

            {/* Balance Chip: Prominent Buy Token button for UMKM / Emerald Dompet for Talenta */}
            {effectiveIsEmployerNav ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    data-testid="topbar-buy-token-btn"
                    onClick={() => setQuickTopUpOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] border border-gold/40 bg-gold-soft px-3 py-2 text-[12px] font-bold text-gold-ink hover:bg-gold hover:text-gold-fg transition-colors whitespace-nowrap"
                  >
                    <Coins className="h-4 w-4 shrink-0" weight="duotone" aria-hidden="true" />
                    <span className="tabular-nums">{employerProfile?.tokenBalance ?? 0} Token</span>
                    <span className="hidden sm:inline-flex items-center gap-0.5 rounded-md bg-gold px-1.5 py-0.5 text-[10px] font-extrabold text-gold-fg">
                      <Plus className="h-2.5 w-2.5" weight="bold" aria-hidden="true" />
                      Beli
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Isi cepat paket Token UMKM dari mana saja</TooltipContent>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/talent/wallet"
                    className="hidden sm:inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-line-subtle bg-surface px-3 py-1.5 text-[12px] font-medium text-muted hover:border-line-strong hover:text-ink transition-colors whitespace-nowrap"
                  >
                    Dompet:{' '}
                    <span className="ml-1 tabular-nums font-semibold text-ink">
                      {formatMoney(Math.max(0, availableWalletMinor), currency, locale)}
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Buka Dompet Talenta &amp; Tarik Saldo</TooltipContent>
              </Tooltip>
            )}

            {/* Mobile Drawer Menu via shadcn Sheet */}
            <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Buka menu navigasi"
                >
                  <List className="h-[18px] w-[18px]" weight="bold" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] bg-surface text-ink">
                <SheetHeader>
                  <SheetTitle>Menu Ruang Kerja</SheetTitle>
                  <SheetDescription>
                    {effectiveIsEmployerNav ? 'Mode UMKM' : 'Mode Talenta'} · {displayOwnerName || 'TiMu'}
                  </SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-1.5 px-4">
                  {navItems.map((item) => {
                    const active = isNavActive(item.to);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileSheetOpen(false)}
                        className={`flex min-h-[44px] items-center justify-between rounded-[var(--radius-md)] px-3 text-sm font-semibold transition-colors ${
                          active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-subtle'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4" weight="duotone" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {item.countBadge > 0 && (
                          <span className="rounded-[var(--radius-sm)] bg-brand px-2 py-0.5 tabular-nums text-[11px] font-bold text-brand-fg">
                            {item.countBadge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                  <div className="my-2 border-t border-line-subtle pt-3 space-y-2">
                    {effectiveIsEmployerNav && (
                      <Button
                        type="button"
                        variant="brand"
                        className="w-full justify-start"
                        onClick={() => {
                          setMobileSheetOpen(false);
                          setQuickTopUpOpen(true);
                        }}
                      >
                        <Coins className="h-4 w-4" weight="bold" aria-hidden="true" />
                        Beli Paket Token ({employerProfile?.tokenBalance ?? 0} Token)
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => {
                        setMobileSheetOpen(false);
                        void handleModeChange(effectiveIsEmployerNav ? 'talent' : 'employer');
                      }}
                    >
                      <ArrowsLeftRight className="h-4 w-4 text-brand" weight="bold" aria-hidden="true" />
                      {effectiveIsEmployerNav ? 'Beralih ke Mode Talenta' : 'Beralih ke Mode UMKM'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full justify-start text-status-error-text"
                      onClick={() => {
                        setMobileSheetOpen(false);
                        void handleLogout();
                      }}
                    >
                      <SignOut className="h-4 w-4" weight="bold" aria-hidden="true" />
                      Keluar Akun
                    </Button>
                  </div>
                </div>
              </SheetContent>
            </Sheet>

            {/* Profile Avatar Menu (Figma node 13:222) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={isId ? 'Menu Profil Pengguna' : 'User Profile Menu'}
                  className="flex h-[40px] w-[40px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-subtle font-sans text-[12px] font-semibold tracking-[0.02em] text-ink hover:border-ink/30 transition-colors"
                >
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={displayOwnerName || 'Foto profil'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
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
      )}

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
        className={`mx-auto w-full flex-1 px-4 pb-24 md:pb-12 sm:px-6 lg:px-6 ${
          easyMode ? 'max-w-[960px] py-7 lg:py-9 space-y-6 animate-fade-slide' : 'max-w-[1200px] py-6 lg:py-8'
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

      <QuickTokenTopUpModal
        open={quickTopUpOpen}
        onClose={() => setQuickTopUpOpen(false)}
      />

      {/* Floating LMS-style Mode Sederhana pill at bottom-left */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={toggleEasyMode}
            aria-pressed={easyMode}
            aria-label={easyMode ? 'Mode Sederhana: AKTIF' : 'Mode Sederhana'}
            data-testid="easy-mode-toggle"
            className={`no-print fixed left-4 bottom-[76px] md:bottom-5 z-40 inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 text-[11px] font-semibold shadow-card transition-colors ${
              easyMode
                ? 'border-brand bg-brand text-brand-fg'
                : 'border-line-strong bg-surface/95 text-muted hover:text-ink hover:border-brand/50'
            }`}
          >
            <Eye className="h-3.5 w-3.5 shrink-0" weight="bold" aria-hidden="true" />
            <span>{easyMode ? 'Mode Sederhana: AKTIF' : 'Mode Sederhana'}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">
          {easyMode ? 'Nonaktifkan Mode Sederhana' : 'Aktifkan teks lebih besar & tampilan ringkas'}
        </TooltipContent>
      </Tooltip>

      {/* Mobile Bottom Navigation Bar (64px height, < 768px — Figma 4:504) */}
      <nav
        aria-label={isId ? 'Navigasi Mobile' : 'Mobile Navigation'}
        className="md:hidden fixed right-0 bottom-0 left-0 z-40 h-[64px] border-t border-line-subtle bg-surface px-2 pb-[env(safe-area-inset-bottom)] shadow-nav"
      >
        <div className="grid h-full grid-cols-5 gap-1">
          {mobileNavItems.map((item) => {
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
    </TooltipProvider>
  );
};
