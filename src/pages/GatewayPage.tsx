import React, { useEffect, useMemo, useRef, useState } from 'react';
import { animate, stagger } from 'animejs';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  CheckCircle,
  Coins,
  Compass,
  Gavel,
  HandCoins,
  Handshake,
  List,
  LockKey,
  Seal,
  ShieldCheck,
  UserCircle,
  Ghost,
  EyeSlash,
  Receipt,
  Scales,
  Clock,
  Check,
  XCircle,
  Lightning,
  Users,
} from '@phosphor-icons/react';
import {
  animateCounterValue,
  animateHoverElevation,
  animateStaggerBatch,
  prefersReducedMotion,
  useScrollReveal,
} from '../lib/motion';
import { useWorkspace } from '../context/WorkspaceContext';
import { IS_DEMO_MODE } from '../lib/env';
import { TimuLogo } from '../components/TimuLogo';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Progress } from '../components/ui/progress';
import { Separator } from '../components/ui/separator';
import { Label } from '../components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../components/ui/accordion';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../components/ui/sheet';

function formatIdr(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

const NAV_LINKS = [
  { href: '#katalog-publik', label: 'Jelajah Publik' },
  { href: '#alur-kerja', label: 'Cara Kerja' },
  { href: '#dua-peran', label: 'UMKM & Talenta' },
  { href: '#biaya-token', label: 'Transparansi Biaya' },
] as const;

interface PublicOpportunityPreview {
  id: string;
  title: string;
  businessName: string;
  careerField: string;
  opportunityType: string;
  workMode: string;
  city: string;
  budgetMinor: number;
  currency: string;
  isPriority: boolean;
  quotaTotal: number;
}

interface PublicTalentPreview {
  candidateCode: string;
  careerField: string;
  category: string;
  city: string;
  topSkills: string[];
  tierLevel: number;
  isVerified: boolean;
  completedGigsCount: number;
}

interface PublicShowcaseData {
  openProjectsCount: number;
  activeTalentsCount: number;
  completedContractsCount: number;
  opportunities: PublicOpportunityPreview[];
  talents: PublicTalentPreview[];
}

const FALLBACK_PUBLIC_SHOWCASE: PublicShowcaseData = {
  openProjectsCount: 12,
  activeTalentsCount: 28,
  completedContractsCount: 19,
  opportunities: [
    {
      id: 'pub_1',
      title: 'Desain Menu Cetak & QR Table Tent Kedai Kopi',
      businessName: 'Kopi Senja Bandung',
      careerField: 'Art, Desain & Kreatif',
      opportunityType: 'escrow_gig',
      workMode: 'hybrid',
      city: 'Bandung',
      budgetMinor: 350000,
      currency: 'IDR',
      isPriority: true,
      quotaTotal: 1,
    },
    {
      id: 'pub_2',
      title: 'Produksi 12 Konten Feed IG & Video Reels UMKM Kuliner',
      businessName: 'Dapur Nusantara',
      careerField: 'Marketing & Media Sosial',
      opportunityType: 'escrow_gig',
      workMode: 'remote',
      city: 'Jakarta',
      budgetMinor: 600000,
      currency: 'IDR',
      isPriority: false,
      quotaTotal: 1,
    },
    {
      id: 'pub_3',
      title: 'Landing Page Katalog Produk Terhubung WhatsApp',
      businessName: 'Tenun Lokal Studio',
      careerField: 'IT, Web & Digital',
      opportunityType: 'escrow_gig',
      workMode: 'remote',
      city: 'Yogyakarta',
      budgetMinor: 900000,
      currency: 'IDR',
      isPriority: true,
      quotaTotal: 1,
    },
  ],
  talents: [
    {
      candidateCode: 'TM-5190',
      careerField: 'Art, Desain & Kreatif',
      category: 'Mahasiswa',
      city: 'Bandung',
      topSkills: ['Desain Kemasan & Menu', 'Canva', 'Foto Produk'],
      tierLevel: 3,
      isVerified: true,
      completedGigsCount: 4,
    },
    {
      candidateCode: 'TM-2841',
      careerField: 'Marketing & Media Sosial',
      category: 'Fresh Graduate',
      city: 'Jakarta',
      topSkills: ['Edit Video TikTok/Reels', 'Copywriting', 'Meta Ads'],
      tierLevel: 2,
      isVerified: true,
      completedGigsCount: 2,
    },
    {
      candidateCode: 'TM-7312',
      careerField: 'IT, Web & Digital',
      category: 'Mahasiswa',
      city: 'Surabaya',
      topSkills: ['Pembuatan Website UMKM', 'React / TypeScript', 'Integrasi WhatsApp Web'],
      tierLevel: 4,
      isVerified: true,
      completedGigsCount: 6,
    },
  ],
};

const PROJECT_TYPES = ['Desain Grafis', 'Foto Produk', 'Konten Media Sosial', 'Penulisan Copy', 'Admin & Data', 'Web Sederhana', 'Terjemahan', 'Video Pendek', 'Katalog Digital', 'Riset Pasar'] as const;

const SIM_PRESETS = ['250000', '500000', '1500000'] as const;

const FLOW_STEPS = [
  {
    icon: Briefcase,
    title: 'Brief & Setor Dana',
    body: 'UMKM menulis brief dan menyetor dana lewat QRIS atau Virtual Account. Dana langsung terkunci di rekening bersama.',
  },
  {
    icon: UserCircle,
    title: 'Pengerjaan Anonim',
    body: 'Talenta bekerja dengan kode TM-XXXX. Identitas baru terbuka setelah UMKM membuka kontak dengan Token.',
  },
  {
    icon: Gavel,
    title: 'Review 3×24 Jam',
    body: 'UMKM punya 3×24 jam untuk menyetujui atau meminta revisi. Tidak ada respons berarti dana otomatis cair.',
  },
  {
    icon: Seal,
    title: 'Cair & Sertifikat',
    body: 'Talenta menerima 90% dana dan sertifikat publik TIMU-YYYY-XXXXXX yang bisa diverifikasi siapa saja.',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Kapan dana talenta cair?',
    a: 'Setelah UMKM menekan Setujui & Cairkan, atau otomatis bila UMKM tidak merespons dalam 3×24 jam sejak hasil kerja dikirim.',
  },
  {
    q: 'Apa yang terjadi bila terjadi sengketa?',
    a: 'Dana dibekukan dan masuk mediasi dua arah dengan batas waktu 3×24 jam. Dana tidak bisa dicairkan sepihak.',
  },
  {
    q: 'Apakah identitas talenta terlihat sebelum Token dipakai?',
    a: 'Tidak. Sebelum UMKM membuka kontak dengan 1 Token, UMKM hanya melihat kode kandidat TM-XXXX dan keahlian.',
  },
  {
    q: 'Bagaimana jika kandidat tidak merespons?',
    a: 'Token otomatis kembali 100% bila kandidat tidak merespons dalam 2×24 jam atau proyek tanpa pelamar selama 7 hari kerja.',
  },
] as const;

export const GatewayPage: React.FC = () => {
  const { accountEmail, activeMode } = useWorkspace();

  const workspaceHomePath =
    activeMode === 'employer' ? '/umkm/dashboard' : '/talent/dashboard';
  const startAuthPath = accountEmail
    ? workspaceHomePath
    : IS_DEMO_MODE
    ? '/login?mode=demo'
    : '/signup';
  const employerEntryPath = accountEmail ? '/umkm/dashboard' : '/login?role=employer';
  const employerTalentPath = accountEmail ? '/umkm/talents' : '/login?role=employer';
  const talentEntryPath = accountEmail ? '/talent/dashboard' : '/login?role=talent';

  const [roleTab, setRoleTab] = useState<'umkm' | 'talent'>('umkm');
  const [showcaseTab, setShowcaseTab] = useState<'projects' | 'talents'>('projects');
  const [publicShowcase, setPublicShowcase] = useState<PublicShowcaseData>(FALLBACK_PUBLIC_SHOWCASE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [simAmount, setSimAmount] = useState<number>(250000);

  useEffect(() => {
    let active = true;
    void fetch('/api/public/showcase')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicShowcaseData | null) => {
        if (!active || !data) return;
        setPublicShowcase({
          openProjectsCount: data.openProjectsCount || FALLBACK_PUBLIC_SHOWCASE.openProjectsCount,
          activeTalentsCount: data.activeTalentsCount || FALLBACK_PUBLIC_SHOWCASE.activeTalentsCount,
          completedContractsCount:
            data.completedContractsCount || FALLBACK_PUBLIC_SHOWCASE.completedContractsCount,
          opportunities:
            Array.isArray(data.opportunities) && data.opportunities.length > 0
              ? data.opportunities
              : FALLBACK_PUBLIC_SHOWCASE.opportunities,
          talents:
            Array.isArray(data.talents) && data.talents.length > 0
              ? data.talents
              : FALLBACK_PUBLIC_SHOWCASE.talents,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const safeSimAmount =
    Number.isFinite(simAmount) && simAmount >= 10000 ? simAmount : 250000;

  const heroRef = useRef<HTMLElement | null>(null);
  const flowRef = useRef<HTMLElement | null>(null);
  const roleRef = useRef<HTMLElement | null>(null);
  const costRef = useRef<HTMLElement | null>(null);
  const faqRef = useRef<HTMLElement | null>(null);
  const problemRef = useRef<HTMLElement | null>(null);
  const solutionRef = useRef<HTMLElement | null>(null);
  const fitRef = useRef<HTMLElement | null>(null);
  const marqueeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const track = marqueeRef.current?.querySelector<HTMLElement>('[data-marquee-track]');
    if (!track || prefersReducedMotion()) return;
    const half = track.scrollWidth / 2;
    const anim = animate(track, { translateX: [0, -half - 6], duration: 38000, ease: 'linear', loop: true });
    const pause = () => anim.pause();
    const resume = () => anim.play();
    const root = marqueeRef.current!;
    root.addEventListener('mouseenter', pause);
    root.addEventListener('mouseleave', resume);
    return () => {
      root.removeEventListener('mouseenter', pause);
      root.removeEventListener('mouseleave', resume);
      anim.revert();
    };
  }, []);
  const roleFirstRun = useRef(true);

  const [displayAmount, setDisplayAmount] = useState<number>(safeSimAmount);
  const displayAmountRef = useRef<number>(safeSimAmount);
  const displayNet = useMemo(() => Math.round(displayAmount * 0.9), [displayAmount]);
  const displayFee = displayAmount - displayNet;

  useEffect(() => {
    const root = heroRef.current;
    if (!root || prefersReducedMotion()) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[data-hero-item]'));
    const anim = animate(items, {
      opacity: [0, 1],
      translateY: [22, 0],
      duration: 760,
      delay: stagger(95),
      ease: 'outExpo',
      onComplete: () => {
        for (const el of items) {
          el.style.opacity = '';
          el.style.transform = '';
        }
      },
    });
    return () => {
      anim.revert();
      for (const el of items) {
        el.style.opacity = '';
        el.style.transform = '';
      }
    };
  }, []);

  useScrollReveal(flowRef, '[data-reveal]', { translateY: 24, staggerMs: 100 });
  useScrollReveal(roleRef, '[data-reveal]', { translateY: 20, staggerMs: 90 });
  useScrollReveal(costRef, '[data-reveal]', { translateY: 22, staggerMs: 110 });
  useScrollReveal(problemRef, '[data-reveal]', { translateY: 22, staggerMs: 80 });
  useScrollReveal(solutionRef, '[data-reveal]', { translateY: 22, staggerMs: 100 });
  useScrollReveal(fitRef, '[data-reveal]', { translateY: 22, staggerMs: 100 });
  useScrollReveal(faqRef, '[data-reveal]', { translateY: 20, staggerMs: 90 });

  useEffect(() => {
    if (roleFirstRun.current) {
      roleFirstRun.current = false;
      return;
    }
    const root = roleRef.current;
    if (!root || prefersReducedMotion()) return;
    const cancel = animateStaggerBatch(
      root,
      '[data-testid="landing-umkm-preview"] a, [data-testid="landing-talent-preview"] li',
      { translateY: 14, staggerMs: 70 }
    );
    return cancel;
  }, [roleTab]);

  useEffect(() => {
    const root = flowRef.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-step-card]'));
    const cleanups = cards.map((card) => {
      const enter = () => animateHoverElevation(card, true);
      const leave = () => animateHoverElevation(card, false);
      card.addEventListener('mouseenter', enter);
      card.addEventListener('mouseleave', leave);
      return () => {
        card.removeEventListener('mouseenter', enter);
        card.removeEventListener('mouseleave', leave);
      };
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  useEffect(() => {
    return animateCounterValue(
      displayAmountRef.current,
      safeSimAmount,
      (v) => {
        displayAmountRef.current = v;
        setDisplayAmount(v);
      },
      650
    );
  }, [safeSimAmount]);

  const navLinkClass =
    'inline-flex min-h-[44px] items-center px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground';

  return (
    <div id="top" className="flex min-h-screen w-full flex-col bg-background text-foreground">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background safe-top">
        <div className="mx-auto flex h-[68px] max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-6">
          <a href="#top" aria-label="TiMu Titik Temu kembali ke atas" className="shrink-0">
            <TimuLogo showTagline />
          </a>

          <nav aria-label="Navigasi Halaman Utama" className="hidden items-center gap-2 md:flex">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} className={navLinkClass}>
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {accountEmail ? (
              <Button asChild variant="brand" className="hidden sm:inline-flex">
                <Link to={workspaceHomePath}>Buka Ruang Kerja</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" className="hidden sm:inline-flex">
                  <Link to="/login">Masuk</Link>
                </Button>
                <Button asChild variant="brand">
                  <Link to={startAuthPath}>
                    <span className="sm:hidden">Masuk</span>
                    <span className="hidden sm:inline">Mulai Gratis</span>
                  </Link>
                </Button>
              </>
            )}

            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="md:hidden"
                  aria-label="Buka menu navigasi"
                >
                  <List className="h-[18px] w-[18px]" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px] bg-background">
                <SheetHeader>
                  <SheetTitle>Menu</SheetTitle>
                  <SheetDescription>Navigasi halaman utama TiMu</SheetDescription>
                </SheetHeader>
                <nav aria-label="Navigasi Mobile" className="flex flex-col gap-1 px-4">
                  {NAV_LINKS.map((l) => (
                    <a
                      key={l.href}
                      href={l.href}
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium hover:bg-secondary"
                    >
                      {l.label}
                    </a>
                  ))}
                  {!accountEmail && (
                    <Button asChild variant="outline" className="mt-3 w-full">
                      <Link to="/login" onClick={() => setMenuOpen(false)}>
                        Masuk
                      </Link>
                    </Button>
                  )}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section
          ref={heroRef}
          className="relative mx-3 mt-3 overflow-hidden rounded-[28px] bg-gradient-to-br from-brand-soft via-card to-brand-soft px-5 pb-14 pt-12 sm:px-10 lg:mx-auto lg:max-w-[1280px] lg:px-14 lg:pb-20 lg:pt-20"
        >
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <div className="space-y-8 lg:col-span-6">
              <div className="space-y-5">
                <Badge data-hero-item variant="outline" className="gap-2 rounded-sm px-3 py-1.5 tracking-wide">
                  <ShieldCheck className="h-3.5 w-3.5" weight="fill" aria-hidden="true" />
                  #UMKMNaikTalentaBangkit
                </Badge>
                <h1
                  data-hero-item
                  className="font-display text-[40px] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[60px] sm:leading-[64px]"
                >
                  <span className="text-brand">Rekening Bersama</span> untuk UMKM &amp; Talenta Muda.
                </h1>
                <p data-hero-item className="max-w-[52ch] text-[17px] leading-[27px] text-muted-foreground">
                  Dana proyek dikunci aman sebelum kerja dimulai. Seleksi talenta berbasis keahlian
                  tanpa bias, dengan garansi review{' '}
                  <span className="font-mono-num font-semibold text-foreground">3×24 jam</span>.
                </p>
              </div>

              <div data-hero-item className="flex flex-wrap gap-3">
                <Button asChild variant="brand" size="lg" className="w-full sm:w-auto">
                  <Link to={accountEmail ? workspaceHomePath : '/signup'}>
                    {accountEmail ? 'Buka Ruang Kerja' : 'Mulai Gratis Sekarang'}
                    <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                  <a href="#katalog-publik">Lihat Proyek &amp; Talenta</a>
                </Button>
              </div>

              <div data-hero-item>
                <ul className="mb-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
                  {['Dana dikunci pra-tayang', 'Profil talenta anonim', 'Auto-cair 3×24 jam'].map((c) => (
                    <li key={c} className="flex items-center gap-1.5">
                      <CheckCircle className="h-[18px] w-[18px] text-emerald-accent" weight="fill" aria-hidden="true" />
                      {c}
                    </li>
                  ))}
                </ul>
                <Separator className="mb-6" />
                <dl className="grid grid-cols-3 gap-4">
                  <div>
                    <dt className="text-[13px] text-muted-foreground">Dana pra-tayang</dt>
                    <dd className="mt-1 font-mono-num text-2xl font-bold">100%</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-muted-foreground">Batas review</dt>
                    <dd className="mt-1 font-mono-num text-2xl font-bold">3×24 Jam</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-muted-foreground">Hak talenta</dt>
                    <dd className="mt-1 font-mono-num text-2xl font-bold text-emerald-accent">90%</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="relative lg:col-span-6">
              <div
                data-hero-item
                className="absolute left-8 -top-8 z-10 hidden items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold shadow-card xl:flex"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-fg">
                  <LockKey className="h-4 w-4" weight="bold" aria-hidden="true" />
                </span>
                Dana Terkunci
              </div>
              <div
                data-hero-item
                className="absolute -bottom-8 right-8 z-10 hidden items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold shadow-card xl:flex"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-soft text-emerald-accent">
                  <Clock className="h-4 w-4" weight="bold" aria-hidden="true" />
                </span>
                Review 3×24 Jam
              </div>
              <Card data-hero-item className="shadow-focal">
                <CardHeader className="gap-3 xl:pt-12">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Rekening Bersama · Proyek <span className="font-mono-num">#1042</span>
                    </p>
                    <Badge variant="emerald">Escrow Terkunci</Badge>
                  </div>
                  <CardTitle className="text-xl">Desain Kemasan &amp; Foto Menu Kopi Nusantara</CardTitle>
                  <CardDescription className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono-num text-2xl font-bold text-foreground">Rp1.500.000</span>
                    <span className="font-mono-num text-sm font-semibold text-emerald-accent">
                      Hak talenta 90%: Rp1.350.000
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5 xl:pb-12">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium">Tahap 3 dari 4 · Review</span>
                      <span className="text-muted-foreground">Sisa 71 jam 12 mnt</span>
                    </div>
                    <Progress value={75} className="h-2 bg-subtle [&>*]:bg-emerald-accent" />
                  </div>

                  <ol className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                    {['Setor Dana', 'Pengerjaan', 'Review 3×24j', 'Cair 90%'].map((label, i) => (
                      <li
                        key={label}
                        className={
                          i < 3
                            ? 'flex items-center gap-1.5 font-medium'
                            : 'flex items-center gap-1.5 text-muted-foreground'
                        }
                      >
                        <CheckCircle
                          className={i < 3 ? 'h-4 w-4 text-emerald-accent' : 'h-4 w-4'}
                          weight={i < 3 ? 'fill' : 'regular'}
                          aria-hidden="true"
                        />
                        {label}
                      </li>
                    ))}
                  </ol>

                  <Separator />

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand">
                        <LockKey className="h-5 w-5" weight="bold" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">
                          Kandidat <span className="font-mono-num">TM-5190</span>
                        </p>
                        <p className="text-[13px] text-muted-foreground">Desain Kemasan · Bandung</p>
                      </div>
                    </div>
                    <Badge variant="emerald">Rotasi Pemula</Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Orientasi Cepat Pengunjung Baru: Anda Masuk Sebagai Siapa? */}
        <section className="mx-auto max-w-[1200px] px-5 pt-12 sm:px-8 lg:px-6 lg:pt-16">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <Badge variant="brand">Panduan Cepat Pengunjung Baru</Badge>
              <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                Baru masuk ke TiMu? Pilih peran Anda dalam 10 detik.
              </h2>
            </div>
            <p className="text-sm text-muted-foreground max-w-md">
              Satu akun email dapat digunakan untuk kedua peran kapan saja. Pilih jalur yang paling
              sesuai dengan kebutuhan Anda hari ini.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="border-brand/30 bg-surface shadow-card">
              <CardHeader className="gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <Briefcase className="h-5 w-5" weight="duotone" aria-hidden="true" />
                  </span>
                  <Badge variant="gold">0% Biaya Escrow UMKM</Badge>
                </div>
                <CardTitle className="text-xl">Saya Pemilik UMKM / Pemberi Kerja</CardTitle>
                <CardDescription>
                  Butuh desain, konten medsos, foto produk, web, atau kru event yang aman dan jelas.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="bold" />
                    <span>
                      <strong className="text-foreground">Posting proyek atau swipe talenta:</strong>{' '}
                      pilih berdasarkan keahlian &amp; portofolio nyata (kode anonim TM-XXXX).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="bold" />
                    <span>
                      <strong className="text-foreground">Chat gratis saat ACC pelamar:</strong>{' '}
                      begitu Anda ACC pelamar proyek, ruang chat langsung terbuka (0 Token tambahan).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" weight="bold" />
                    <span>
                      <strong className="text-foreground">Dana aman sampai hasil sesuai:</strong>{' '}
                      setor 100% anggaran ke Escrow, periksa hasil 3×24 jam, baru cairkan.
                    </span>
                  </li>
                </ol>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button asChild variant="brand" size="sm">
                    <Link to={employerEntryPath}>
                      Masuk / Daftar sebagai UMKM
                      <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="#katalog-publik" onClick={() => setShowcaseTab('talents')}>
                      Intip Talenta Anonim
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-accent/35 bg-surface shadow-card">
              <CardHeader className="gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-soft text-emerald-accent">
                    <UserCircle className="h-5 w-5" weight="duotone" aria-hidden="true" />
                  </span>
                  <Badge variant="emerald">Gratis Daftar · Hak 90% Upah</Badge>
                </div>
                <CardTitle className="text-xl">Saya Talenta Muda / Mahasiswa</CardTitle>
                <CardDescription>
                  Ingin dapat proyek nyata UMKM, kepastian bayaran, dan sertifikat portofolio QR.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" weight="bold" />
                    <span>
                      <strong className="text-foreground">Seleksi adil tanpa bias:</strong> UMKM
                      menilai dari skill &amp; karya Anda, lengkap dengan 30% kuota rotasi pemula.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" weight="bold" />
                    <span>
                      <strong className="text-foreground">Upah dikunci sebelum mulai kerja:</strong>{' '}
                      tidak ada lagi kerja dulu lalu di-ghosting; otomatis cair jika UMKM diam 3×24 jam.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-accent" weight="bold" />
                    <span>
                      <strong className="text-foreground">Bangun CV terverifikasi:</strong> setiap
                      proyek selesai otomatis menerbitkan sertifikat QR +75 EXP.
                    </span>
                  </li>
                </ol>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button asChild variant="emerald" size="sm">
                    <Link to={talentEntryPath}>
                      Masuk / Daftar sebagai Talenta
                      <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href="#katalog-publik" onClick={() => setShowcaseTab('projects')}>
                      Lihat Proyek Terbuka
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Pratinjau Katalog Publik Live (Tanpa Harus Login Dulu) */}
        <section
          id="katalog-publik"
          className="mx-auto max-w-[1200px] px-5 pt-14 pb-4 sm:px-8 lg:px-6 lg:pt-20"
        >
          <div className="rounded-[24px] border border-border bg-subtle/70 p-6 sm:p-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="emerald">Pratinjau Katalog Publik</Badge>
                  <span className="font-mono-num text-xs font-semibold text-muted-foreground">
                    {publicShowcase.openProjectsCount} proyek terbuka · {publicShowcase.activeTalentsCount}{' '}
                    talenta aktif
                  </span>
                </div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Lihat langsung proyek nyata &amp; talenta anonim di TiMu.
                </h2>
                <p className="text-sm text-muted-foreground max-w-2xl">
                  Tidak perlu menebak-nebak isi platform. Intip proyek ber-Escrow yang sedang dibuka
                  UMKM dan kartu keahlian talenta muda sebelum Anda mendaftar.
                </p>
              </div>

              <Tabs
                value={showcaseTab}
                onValueChange={(v) => setShowcaseTab(v as 'projects' | 'talents')}
                className="shrink-0"
              >
                <TabsList>
                  <TabsTrigger value="projects">Proyek Terbuka</TabsTrigger>
                  <TabsTrigger value="talents">Talenta Anonim (TM-XXXX)</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {showcaseTab === 'projects' ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {publicShowcase.opportunities.slice(0, 3).map((opp) => (
                  <Card key={opp.id} className="flex flex-col justify-between bg-surface shadow-card">
                    <CardHeader className="gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant={opp.opportunityType === 'escrow_gig' ? 'emerald' : 'brand'}>
                          {opp.opportunityType === 'escrow_gig'
                            ? 'Escrow Terkunci'
                            : opp.opportunityType === 'part_time'
                            ? 'Part-Time'
                            : 'Full-Time'}
                        </Badge>
                        {opp.isPriority && <Badge variant="gold">Prioritas</Badge>}
                      </div>
                      <CardTitle className="text-base leading-snug">{opp.title}</CardTitle>
                      <CardDescription>
                        {opp.businessName} · {opp.city} · {opp.workMode}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex items-baseline justify-between border-t border-border pt-3">
                        <span className="text-xs text-muted-foreground">Anggaran Proyek</span>
                        <span className="font-mono-num text-base font-extrabold text-brand">
                          {formatIdr(opp.budgetMinor)}
                        </span>
                      </div>
                      <Button asChild variant="outline" size="sm" className="w-full">
                        <Link to={talentEntryPath}>
                          Lamar Proyek Ini
                          <ArrowRight className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {publicShowcase.talents.slice(0, 3).map((tal) => (
                  <Card
                    key={tal.candidateCode}
                    className="flex flex-col justify-between bg-surface shadow-card"
                  >
                    <CardHeader className="gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="brand" className="font-mono-num">
                          {tal.candidateCode}
                        </Badge>
                        <Badge variant="emerald">
                          Lv. {tal.tierLevel}
                          {tal.isVerified ? ' · Terverifikasi' : ''}
                        </Badge>
                      </div>
                      <CardTitle className="text-base">{tal.careerField}</CardTitle>
                      <CardDescription>
                        {tal.category} · {tal.city} · {tal.completedGigsCount} proyek selesai
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {tal.topSkills.slice(0, 3).map((sk) => (
                          <span
                            key={sk}
                            className="rounded-md bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                      <Button asChild variant="outline" size="sm" className="w-full">
                        <Link to={employerTalentPath}>
                          Jelajahi &amp; Buka Kontak
                          <ArrowRight className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Jenis proyek (marquee) */}
        <section className="py-12">
          <p className="mb-6 px-5 text-center text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">
            Jenis proyek yang dikerjakan di TiMu
          </p>
          <div
            ref={marqueeRef}
            className="relative mx-auto max-w-[1200px] overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
          >
            <div data-marquee-track className="flex w-max gap-3 will-change-transform">
              {[...PROJECT_TYPES, ...PROJECT_TYPES].map((x, i) => (
                <Badge
                  key={`${x}-${i}`}
                  variant="outline"
                  aria-hidden={i >= PROJECT_TYPES.length}
                  className="shrink-0 px-5 py-2.5 text-[14px] font-semibold"
                >
                  {x}
                </Badge>
              ))}
            </div>
          </div>
        </section>
        {/* Masalah */}
        <section ref={problemRef} className="mx-auto max-w-[1200px] space-y-10 px-5 py-12 sm:px-8 lg:px-6 lg:py-20">
          <div data-reveal className="max-w-[760px] space-y-3">
            <Badge variant="outline" className="rounded-sm uppercase tracking-wider">Terdengar akrab?</Badge>
            <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-[44px] sm:leading-[50px]">
              Kerja sama freelance seharusnya tidak serumit dan seberisiko ini.
            </h2>
            <p className="text-[17px] leading-[27px] text-muted-foreground">
              UMKM takut membayar di muka, talenta muda takut tidak dibayar. Akhirnya proyek sering
              berhenti sebelum dimulai.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: HandCoins, t: 'Takut bayar di muka.', d: 'Dana sudah ditransfer, hasil kerja tidak sesuai, dan tidak ada tempat mengadu.' },
              { icon: Ghost, t: 'Talenta menghilang.', d: 'Chat tidak dibalas di tengah proyek, tenggat lewat, dan UMKM kehilangan waktu.' },
              { icon: EyeSlash, t: 'Seleksi bias.', d: 'Pilihan jatuh ke nama atau kampus yang dikenal, bukan ke keahlian yang tepat.' },
              { icon: Receipt, t: 'Upah tidak pasti.', d: 'Talenta pemula bekerja dulu, baru tahu dibayar atau tidak setelah selesai.' },
              { icon: Scales, t: 'Sengketa tanpa aturan.', d: 'Revisi tak berujung dan perselisihan diselesaikan sepihak lewat chat pribadi.' },
              { icon: Lightning, t: 'Proses terlalu manual.', d: 'Brief, invoice, dan bukti pengerjaan tersebar di banyak aplikasi.' },
            ].map((p) => {
              const Icon = p.icon;
              return (
                <Card key={p.t} data-reveal className="h-full">
                  <CardHeader className="gap-4">
                    <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-soft text-brand">
                      <Icon className="h-5 w-5" weight="duotone" aria-hidden="true" />
                    </span>
                    <CardTitle className="text-lg">{p.t}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-[15px] leading-[23px] text-muted-foreground">{p.d}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <p data-reveal className="text-lg font-semibold text-brand">Tidak harus begitu.</p>
        </section>

        {/* Solusi */}
        <section ref={solutionRef} className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8 lg:px-6 lg:pb-24">
          <div className="grid grid-cols-1 gap-10 rounded-[28px] bg-[var(--bg-navy)] px-6 py-12 text-white sm:px-10 lg:grid-cols-12 lg:gap-14 lg:px-14 lg:py-16">
            <div data-reveal className="space-y-5 lg:col-span-6">
              <p className="text-[13px] font-semibold uppercase tracking-wider text-emerald-accent">Kenalan dengan TiMu</p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-[40px] sm:leading-[46px]">
                Jalur yang jelas dari brief sampai uang cair.
              </h2>
              <p className="text-[17px] leading-[27px] text-white/70">
                TiMu mempertemukan UMKM dan talenta muda lewat rekening bersama berizin PJP Bank
                Indonesia: dana aman, identitas anonim sampai cocok, dan aturan main yang sama untuk
                kedua pihak.
              </p>
              <Button asChild variant="emerald" size="lg">
                <Link to={startAuthPath}>Mulai dengan TiMu</Link>
              </Button>
            </div>
            <div className="space-y-4 lg:col-span-6">
              {[
                { icon: ShieldCheck, t: 'Rekening Bersama', d: 'Dana dikunci sebelum kerja dimulai dan hanya cair sesuai kesepakatan.' },
                { icon: UserCircle, t: 'Profil Anonim TM-XXXX', d: 'Seleksi berdasarkan keahlian. Identitas terbuka setelah kontak dibuka dengan Token.' },
                { icon: Seal, t: 'Sertifikat Publik', d: 'Setiap proyek selesai menghasilkan sertifikat TIMU-YYYY-XXXXXX yang dapat diverifikasi.' },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div key={s.t} data-reveal className="flex gap-4 rounded-2xl bg-white/[0.06] p-5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-accent">
                      <Icon className="h-5 w-5" weight="duotone" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">{s.t}</h3>
                      <p className="mt-1 text-[15px] leading-[23px] text-white/65">{s.d}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Alur Kerja */}        <section ref={flowRef} id="alur-kerja" className="border-y border-border bg-subtle py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] space-y-10 px-5 sm:px-8 lg:px-6">
            <div data-reveal className="max-w-[720px] space-y-3">
              <Badge variant="brand">Alur Kerja</Badge>
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Empat tahap aman dari brief hingga sertifikat publik.
              </h2>
              <p className="text-[17px] leading-[27px] text-muted-foreground">
                UMKM hanya membayar hasil sesuai kesepakatan, talenta punya kepastian upah sebelum
                mulai bekerja.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {FLOW_STEPS.map((step, i) => {
                const Icon = step.icon;
                return (
                  <Card key={step.title} data-reveal data-step-card className="h-full">
                    <CardHeader className="gap-4">
                      <div className="flex items-center justify-between">
                        <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-soft text-brand">
                          <Icon className="h-5 w-5" weight="duotone" aria-hidden="true" />
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-muted-foreground">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <CardTitle className="text-lg">{step.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-[15px] leading-[23px] text-muted-foreground">{step.body}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Dua Peran */}
        <section ref={roleRef} id="dua-peran" className="py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-6">
            <Tabs
              value={roleTab}
              onValueChange={(v) => setRoleTab(v as 'umkm' | 'talent')}
              className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-14"
            >
              <div data-reveal className="space-y-6 lg:col-span-5">
                <div className="space-y-3">
                  <Badge variant="brand">Dua Peran Terpadu</Badge>
                  <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                    Satu platform, dua cara kerja.
                  </h2>
                </div>

                <TabsList aria-label="Pilih pratinjau peran UMKM atau Talenta">
                  <TabsTrigger value="umkm" id="tab-umkm">
                    Untuk UMKM
                  </TabsTrigger>
                  <TabsTrigger value="talent" id="tab-talent">
                    Untuk Talenta
                  </TabsTrigger>
                </TabsList>

                <p className="text-[15px] leading-[23px] text-muted-foreground">
                  {roleTab === 'umkm'
                    ? 'Mode Sederhana memperbesar tipografi +20% dan merangkum navigasi menjadi empat aksi langsung untuk pemilik usaha, serta mendukung peralihan peran Dual-Role.'
                    : 'Talenta memulai dari First Quest 5 Langkah (+100 EXP) untuk membuka Profil Anonim (TM-XXXX) berbasis keahlian, dengan kuota tampil adil 30% Rookie Rotation.'}
                </p>

                <ul className="space-y-3 text-sm font-medium">
                  <li className="flex items-center gap-2.5">
                    <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-accent" weight="fill" aria-hidden="true" />
                    Rekening Bersama PJP Berizin Bank Indonesia
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Handshake className="h-5 w-5 shrink-0 text-emerald-accent" weight="fill" aria-hidden="true" />
                    Sengketa dua arah: dana beku &amp; mediasi 3×24 jam
                  </li>
                </ul>
              </div>

              <div data-reveal className="lg:col-span-7">
                <TabsContent value="umkm">
                  <Card data-testid="landing-umkm-preview" className="overflow-hidden py-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle px-6 py-4">
                      <span className="text-sm font-semibold">Pratinjau Dasbor UMKM · Mode Sederhana</span>
                      <Badge variant="brand">Mode Sederhana: AKTIF</Badge>
                    </div>
                    <div className="divide-y divide-border">
                      {[
                        {
                          to: employerTalentPath,
                          icon: Compass,
                          title: 'Cari Pekerja',
                          desc: 'Tinjau keahlian kandidat anonim sebelum membuka kontak (1 Token)',
                          cta: 'Buka',
                        },
                        {
                          to: employerEntryPath,
                          icon: HandCoins,
                          title: 'Buat Pekerjaan Baru',
                          desc: 'Panduan 3 langkah dengan template brief 1-klik & setoran QRIS/VA',
                          cta: 'Mulai',
                        },
                        {
                          to: employerEntryPath,
                          icon: Briefcase,
                          title: 'Pekerjaan Berjalan',
                          desc: 'Periksa hasil kerja talenta dalam jendela waktu 3×24 jam',
                          cta: 'Pantau',
                        },
                        {
                          to: employerEntryPath,
                          icon: Coins,
                          title: 'Isi Token Usaha',
                          desc: 'Mulai Rp10.000 per Token, paket 15 Token hemat 7%',
                          cta: 'Isi',
                        },
                      ].map((row) => {
                        const Icon = row.icon;
                        return (
                          <Link
                            key={row.title}
                            to={row.to}
                            className="flex min-h-[76px] items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-subtle"
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                                <Icon className="h-5 w-5" weight="duotone" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-base font-semibold">{row.title}</p>
                                <p className="text-[13px] text-muted-foreground">{row.desc}</p>
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-brand">
                              {row.cta}
                              <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </Card>
                </TabsContent>

                <TabsContent value="talent">
                  <Card data-testid="landing-talent-preview" className="overflow-hidden py-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle px-6 py-4">
                      <span className="text-sm font-semibold">First Quest · 5 Langkah</span>
                      <Badge variant="emerald">
                        <span className="font-mono-num">+100 EXP</span>
                      </Badge>
                    </div>
                    <div className="space-y-5 p-6">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="font-medium">Progres profil</span>
                          <span className="font-mono-num font-semibold">4/5</span>
                        </div>
                        <Progress value={80} className="h-2 bg-subtle [&>*]:bg-emerald-accent" />
                      </div>
                      <ul className="space-y-3">
                        {[
                          'Lengkapi profil & bidang keahlian',
                          'Unggah portofolio atau ceritakan proyek kuliah',
                          'Pilih mode kerja remote / onsite',
                          'Selesaikan kuis keahlian dasar',
                          'Aktifkan Profil Anonim TM-XXXX',
                        ].map((s, i) => (
                          <li key={s} className="flex items-center gap-3 text-sm">
                            <CheckCircle
                              className={i < 4 ? 'h-5 w-5 text-emerald-accent' : 'h-5 w-5 text-muted-foreground'}
                              weight={i < 4 ? 'fill' : 'regular'}
                              aria-hidden="true"
                            />
                            <span className={i < 4 ? '' : 'text-muted-foreground'}>{s}</span>
                          </li>
                        ))}
                      </ul>
                      <Button asChild variant="brand" className="w-full sm:w-auto">
                        <Link to={talentEntryPath}>Mulai First Quest</Link>
                      </Button>
                    </div>
                  </Card>
                </TabsContent>
              </div>
            </Tabs>
          </div>
        </section>

        {/* Biaya & Token */}
        <section ref={costRef} id="biaya-token" className="border-y border-border bg-subtle py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] space-y-10 px-5 sm:px-8 lg:px-6">
            <div data-reveal className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-3">
                <Badge variant="brand">Transparansi Tarif</Badge>
                <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Biaya &amp; ekonomi Token yang jelas.
                </h2>
              </div>
              <Badge variant="gold" className="self-start sm:self-auto">
                Bonus 3 Token Gratis UMKM Baru
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card data-reveal>
                <CardHeader>
                  <CardTitle className="text-lg">Skema Rekening Bersama 90% / 10%</CardTitle>
                  <CardDescription>Simulasikan nilai kontrak proyek.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-3">
                    <Label htmlFor="landing-escrow-sim">Nilai kontrak (Rp)</Label>
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      value={String(safeSimAmount)}
                      onValueChange={(v) => v && setSimAmount(Number(v))}
                      className="flex-wrap justify-start"
                    >
                      {SIM_PRESETS.map((p) => (
                        <ToggleGroupItem
                          key={p}
                          value={p}
                          className="min-h-[44px] font-mono-num px-4 data-[state=on]:bg-brand data-[state=on]:text-brand-fg"
                        >
                          {formatIdr(Number(p))}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                    <Input
                      id="landing-escrow-sim"
                      type="number"
                      min={10000}
                      step={10000}
                      value={simAmount}
                      onChange={(e) => setSimAmount(Number(e.target.value) || 0)}
                      className="font-mono-num font-bold"
                    />
                  </div>

                  <div className="space-y-2">
                    <Progress value={90} className="h-3 bg-brand/30 [&>*]:bg-emerald-accent" />
                    <div className="flex justify-between text-[13px] text-muted-foreground">
                      <span>90% Hak Talenta</span>
                      <span>10% Biaya Platform</span>
                    </div>
                  </div>

                  <dl className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <dt className="text-muted-foreground">Nilai kontrak</dt>
                      <dd className="font-mono-num font-semibold">{formatIdr(displayAmount)}</dd>
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <dt className="text-muted-foreground">Diterima talenta (90%)</dt>
                      <dd className="font-mono-num font-bold text-emerald-accent">{formatIdr(displayNet)}</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-muted-foreground">Biaya platform (10%)</dt>
                      <dd className="font-mono-num font-semibold">{formatIdr(displayFee)}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card data-reveal>
                <CardHeader>
                  <CardTitle className="text-lg">Tarif Token UMKM</CardTitle>
                  <CardDescription>
                    Wujud komitmen keseriusan UMKM dalam merekrut talenta dengan tarif bertingkat.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="space-y-2">
                    {[
                      { label: 'Jemput Bola / Buka Kontak Kandidat', cost: '1 Token / talenta' },
                      { label: 'Menayangkan Proyek Individu (Kuota 1 Orang)', cost: '5 Token / proyek' },
                      { label: 'Menayangkan Proyek Tim (Kuota > 1 Orang)', cost: '10 Token / proyek' },
                    ].map((tier) => (
                      <div
                        key={tier.label}
                        className="flex items-center justify-between gap-3 rounded-lg bg-subtle px-4 py-3"
                      >
                        <span className="text-sm font-medium">{tier.label}</span>
                        <Badge variant="brand" className="shrink-0 font-mono-num">
                          {tier.cost}
                        </Badge>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      { label: '1T', price: 'Rp10.000', note: 'Satuan' },
                      { label: '5T', price: 'Rp50.000', note: 'Proyek Individu' },
                      { label: '15T', price: 'Rp150.000', note: 'Proyek Tim', featured: true },
                    ].map((b) => (
                      <Link
                        key={b.label}
                        to={employerEntryPath}
                        className={
                          b.featured
                            ? 'flex min-h-[84px] flex-col justify-between rounded-lg border border-brand bg-brand-soft p-3.5 transition-opacity hover:opacity-90'
                            : 'flex min-h-[84px] flex-col justify-between rounded-lg border border-border p-3.5 transition-colors hover:bg-subtle'
                        }
                      >
                        <span className="text-[13px] text-muted-foreground">
                          {b.note} · <span className="font-mono-num font-semibold text-foreground">{b.label}</span>
                        </span>
                        <span className="font-mono-num text-base font-bold">{b.price}</span>
                      </Link>
                    ))}
                  </div>

                  <p className="rounded-lg bg-gold-soft px-4 py-3 text-[13px] leading-[19px] text-gold-ink">
                    Auto-Refund Token <span className="font-mono-num font-semibold">100%</span> bila
                    kandidat tidak merespons dalam{' '}
                    <span className="font-mono-num font-semibold">2×24 jam</span>, tidak terjadi
                    kesepakatan kerja (sebelum Escrow dibuat), atau proyek tanpa pelamar{' '}
                    <span className="font-mono-num font-semibold">7</span> hari kerja.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Cocok / Belum cocok */}
        <section ref={fitRef} className="mx-auto max-w-[1200px] space-y-10 px-5 py-16 sm:px-8 lg:px-6 lg:py-24">
          <div data-reveal className="max-w-[720px] space-y-3">
            <Badge variant="outline" className="rounded-sm uppercase tracking-wider">Kecocokan</Badge>
            <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-[40px] sm:leading-[46px]">
              Cocok untuk yang siap bekerja dengan aturan yang adil.
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Card data-reveal>
              <CardHeader><CardTitle className="text-lg">TiMu cocok untuk Anda jika…</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-3 text-[15px]">
                  {['Pemilik UMKM yang butuh bantuan kreatif atau digital dengan anggaran terukur', 'Mahasiswa atau lulusan baru yang ingin membangun portofolio berbayar', 'Anda ingin dana dan hasil kerja dilindungi aturan yang jelas', 'Anda terbuka bekerja lewat profil anonim berbasis keahlian'].map((x) => (
                    <li key={x} className="flex gap-2.5"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-accent" weight="bold" aria-hidden="true" />{x}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
            <Card data-reveal>
              <CardHeader><CardTitle className="text-lg">TiMu belum cocok jika…</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-3 text-[15px] text-muted-foreground">
                  {['Anda mencari kontrak karyawan tetap jangka panjang', 'Anda ingin bertransaksi di luar rekening bersama', 'Proyek membutuhkan tim besar dengan manajemen khusus', 'Anda tidak ingin ada batas waktu review dan mediasi'].map((x) => (
                    <li key={x} className="flex gap-2.5"><XCircle className="mt-0.5 h-5 w-5 shrink-0" weight="bold" aria-hidden="true" />{x}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* FAQ */}        <section ref={faqRef} className="py-16 lg:py-24">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-14 lg:px-6">
            <div data-reveal className="space-y-3 lg:col-span-4">
              <Badge variant="brand">Pertanyaan Umum</Badge>
              <h2 className="font-display text-3xl font-extrabold tracking-tight">
                Hal yang sering ditanyakan.
              </h2>
              <p className="text-[15px] leading-[23px] text-muted-foreground">
                Aturan dana, sengketa, dan privasi dijelaskan lengkap di halaman kebijakan.
              </p>
              <Button asChild variant="outline">
                <Link to="/legal/escrow-policy">Baca Aturan Escrow</Link>
              </Button>
            </div>
            <div data-reveal className="lg:col-span-8">
              <Accordion type="single" collapsible defaultValue="item-0">
                {FAQ_ITEMS.map((f, i) => (
                  <AccordionItem key={f.q} value={`item-${i}`}>
                    <AccordionTrigger className="min-h-[56px] text-left text-base font-semibold">
                      {f.q}
                    </AccordionTrigger>
                    <AccordionContent className="text-[15px] leading-[23px] text-muted-foreground">
                      {f.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8 lg:px-6 lg:pb-24">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-brand px-6 py-12 text-brand-fg sm:px-10 lg:flex-row lg:items-center lg:px-14 lg:py-16">
            <h2 className="max-w-[640px] font-display text-3xl font-extrabold tracking-tight sm:text-[40px] sm:leading-[46px]">
              Ubah niat baik jadi kerja sama yang aman untuk kedua pihak.
            </h2>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button asChild variant="secondary" size="lg">
                <Link to={startAuthPath}>Mulai Gratis</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="border-white/40 bg-transparent text-white hover:bg-white/10">
                <Link to={employerTalentPath}>Lihat Talenta Anonim</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-6">
          <p className="text-[13px] text-muted-foreground">TiMu (Titik Temu) · © 2026 TiMu Indonesia</p>
          <nav aria-label="Tautan Legal" className="flex flex-wrap items-center gap-4 text-[13px] text-muted-foreground">
            <Link to="/legal/escrow-policy" className="inline-flex min-h-[44px] items-center hover:text-foreground">
              Aturan Escrow
            </Link>
            <Link to="/legal/privacy" className="inline-flex min-h-[44px] items-center hover:text-foreground">
              Kebijakan Privasi
            </Link>
            <Link to="/legal/terms" className="inline-flex min-h-[44px] items-center hover:text-foreground">
              Syarat &amp; Ketentuan
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
};

