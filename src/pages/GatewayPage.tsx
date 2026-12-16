import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Check,
  Coins,
  Compass,
  List,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { TimuLogo } from '../components/TimuLogo';
import { EscrowVaultCard } from '../components/EscrowVaultCard';
import { BlindTalentCard } from '../components/BlindTalentCard';
import { IS_DEMO_MODE } from '../lib/env';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import type { BlindTalentCardData } from '../types/timu';

function formatIdr(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

const HERO_SAMPLE_BLIND_CARD: BlindTalentCardData = {
  talent: {
    userId: 'hero_sample_tm5190',
    candidateCode: 'TM-5190',
    category: 'Mahasiswa Tingkat Akhir',
    educationDetail: 'S1 Desain Komunikasi Visual · Bandung',
    experienceSummary: 'Merancang kemasan kopi dan katalog menu untuk UMKM F&B lokal.',
    hasNoFormalExperience: false,
    careerField: 'Desain Kemasan & Foto Produk F&B',
    interests: ['Branding Produk', 'Foto Menu'],
    topSkills: ['Desain Menu', 'Foto Produk', 'Packaging'],
    workModes: ['remote', 'onsite'],
    bootcampHistory: 'Kelas Desain Produk UMKM',
    portfolioUrl: '',
    linkedinUrl: '',
    city: 'Bandung',
    countryCode: 'ID',
    lat: -6.9175,
    lng: 107.6191,
    timezone: 'UTC+7',
    expPoints: 140,
    tierLevel: 1,
    firstQuestCompleted: true,
    isVerified: true,
    isPremium: false,
    completedGigsCount: 2,
    avatarPalette: '#3730A3',
  },
  isUnlocked: false,
  isRookieSpotlight: true,
};

export const GatewayPage: React.FC = () => {
  const { theme, toggleTheme, accountEmail, activeMode } = useWorkspace();

  const workspaceHomePath =
    activeMode === 'employer' ? '/umkm/dashboard' : '/talent/dashboard';
  const startAuthPath = accountEmail
    ? workspaceHomePath
    : IS_DEMO_MODE
    ? '/login?mode=demo'
    : '/signup';
  const employerEntryPath = accountEmail
    ? '/umkm/dashboard'
    : '/login?role=employer';
  const employerTalentPath = accountEmail
    ? '/umkm/talents'
    : '/login?role=employer';
  const talentEntryPath = accountEmail
    ? '/talent/dashboard'
    : '/login?role=talent';

  const [roleTab, setRoleTab] = useState<'umkm' | 'talent'>('umkm');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [simAmount, setSimAmount] = useState<number>(250000);

  const safeSimAmount =
    Number.isFinite(simAmount) && simAmount >= 10000 ? simAmount : 250000;
  const talentNet = useMemo(() => Math.round(safeSimAmount * 0.9), [safeSimAmount]);
  const platformFee = useMemo(() => safeSimAmount - talentNet, [safeSimAmount, talentNet]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div id="top" className="min-h-screen w-full bg-canvas text-ink flex flex-col">
      {/* Full-Width Sticky Warm Stone Navbar (Figma P1 node 10:9 — no narrow pill) */}
      <header className="sticky top-0 z-50 w-full border-b border-line-subtle bg-canvas safe-top">
        <div className="mx-auto flex min-h-[68px] max-w-[1200px] items-center justify-between gap-4 px-5 py-3 sm:px-8 lg:px-6">
          <a
            href="#top"
            aria-label="TiMu Titik Temu kembali ke atas"
            className="shrink-0 focus-visible:rounded-lg"
          >
            <TimuLogo showTagline />
          </a>

          <nav
            aria-label="Navigasi Halaman Utama"
            className="hidden md:flex items-center gap-7"
          >
            <a
              href="#alur-kerja"
              className="inline-flex min-h-[44px] items-center px-2 type-label-ui text-muted hover:text-ink transition-colors whitespace-nowrap"
            >
              Cara Kerja
            </a>
            <a
              href="#dua-peran"
              className="inline-flex min-h-[44px] items-center px-2 type-label-ui text-muted hover:text-ink transition-colors whitespace-nowrap"
            >
              UMKM &amp; Talenta
            </a>
            <a
              href="#biaya-token"
              className="inline-flex min-h-[44px] items-center px-2 type-label-ui text-muted hover:text-ink transition-colors whitespace-nowrap"
            >
              Transparansi Biaya
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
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

            {accountEmail ? (
              <Button asChild variant="brand" className="hidden sm:inline-flex">
                <Link to={workspaceHomePath}>Buka Ruang Kerja</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="hidden sm:inline-flex">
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

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              className="md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" weight="bold" aria-hidden="true" />
              ) : (
                <List className="h-4 w-4" weight="bold" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="landing-mobile-menu"
            aria-label="Navigasi Mobile"
            className="md:hidden border-t border-line-subtle bg-canvas px-5 py-3 space-y-1"
          >
            <a
              href="#alur-kerja"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 type-label-ui text-ink hover:bg-subtle"
            >
              Cara Kerja
            </a>
            <a
              href="#dua-peran"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 type-label-ui text-ink hover:bg-subtle"
            >
              UMKM &amp; Talenta
            </a>
            <a
              href="#biaya-token"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 type-label-ui text-ink hover:bg-subtle"
            >
              Transparansi Biaya
            </a>
            {!accountEmail && (
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-line-subtle">
                <Button asChild variant="outline" className="w-full">
                  <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                    Masuk
                  </Link>
                </Button>
                <Button asChild variant="brand" className="w-full">
                  <Link to={startAuthPath} onClick={() => setMobileMenuOpen(false)}>
                    Mulai Gratis
                  </Link>
                </Button>
              </div>
            )}
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Section 1: Hero 5/7 Editorial & Domain Escrow Showcase (Figma P1 node 10:33) */}
        <section className="mx-auto max-w-[1200px] px-5 pt-9 pb-14 sm:px-8 md:pt-14 md:pb-20 lg:px-6 lg:pt-[72px] lg:pb-[88px]">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            {/* Left Column (5/12): Eyebrow, Display/Hero H1, 2-Line Subcopy, 2 CTAs, Unboxed Metric Strip */}
            <div className="lg:col-span-5 space-y-7">
              <div className="space-y-4">
                <p className="type-label-ui text-brand">
                  #UMKMNaikTalentaBangkit
                </p>

                <h1 className="type-display text-ink">
                  Rekening Bersama untuk UMKM &amp; Talenta Muda.
                </h1>

                <p className="type-body-lg text-muted max-w-[50ch]">
                  Dana proyek dikunci aman pra-tayang sebelum kerja dimulai. Seleksi talenta
                  berbasis keahlian tanpa bias, dengan garansi review{' '}
                  <span className="font-mono-num font-semibold text-ink">3×24 jam</span>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button asChild variant="brand" className="w-full sm:w-auto">
                  <Link to={accountEmail ? workspaceHomePath : '/login'}>
                    {accountEmail ? 'Buka Ruang Kerja' : 'Coba Ruang Kerja'}
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <a href="#alur-kerja">Pelajari Alur Escrow</a>
                </Button>
              </div>

              {/* Unboxed Editorial Metric Strip with Hairline Vertical Dividers (Figma node 10:44) */}
              <div className="flex flex-wrap items-center gap-6 sm:gap-7 pt-3">
                <div className="space-y-1">
                  <p className="type-mono-metric text-ink">100%</p>
                  <p className="type-body-sm text-caption">Dana Escrow Pra-Tayang</p>
                </div>

                <div className="hidden sm:block h-11 w-px bg-line-subtle" aria-hidden="true" />

                <div className="space-y-1">
                  <p className="type-mono-metric text-ink">3×24 Jam</p>
                  <p className="type-body-sm text-caption">Batas Review Hasil</p>
                </div>

                <div className="hidden sm:block h-11 w-px bg-line-subtle" aria-hidden="true" />

                <div className="space-y-1">
                  <p className="type-mono-metric text-emerald-accent">90%</p>
                  <p className="type-body-sm text-caption">Hak Bersih Talenta</p>
                </div>
              </div>
            </div>

            {/* Right Column (7/12): Domain Escrow Vault Card + Blind Talent Card + Zero Ghosting Guarantee */}
            <div className="lg:col-span-7 space-y-4">
              <EscrowVaultCard
                projectCode="#1042"
                title="Desain Kemasan & Foto Menu Kopi Nusantara"
                grossFormatted="Rp1.500.000"
                netTalentFormatted="Rp1.350.000"
                reviewStatusText="Sisa review: 71 jam 12 mnt"
                badgeText="Escrow Terkunci"
                activeStage={3}
              />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-stretch">
                <div className="md:col-span-7 flex">
                  <BlindTalentCard
                    card={HERO_SAMPLE_BLIND_CARD}
                    previewMode
                    badgeOverride="Rotasi Pemula"
                    ctaHref={employerTalentPath}
                    ctaLabel="Buka Kontak"
                    className="w-full"
                  />
                </div>

                <article className="md:col-span-5 flex flex-col justify-between gap-3.5 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5">
                  <div className="space-y-3.5">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-emerald-soft text-emerald-accent">
                      <ShieldCheck className="h-5 w-5" weight="duotone" aria-hidden="true" />
                    </div>
                    <h2 className="type-h3 text-ink">Zero Ghosting Guarantee</h2>
                    <p className="type-body-sm text-muted">
                      Pencairan otomatis jika UMKM tidak merespons{' '}
                      <span className="font-mono-num font-semibold text-ink">3×24 jam</span>, dan
                      auto-refund Token <span className="font-mono-num font-semibold text-ink">100%</span>{' '}
                      jika talenta tidak merespons.
                    </p>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Dua Peran Terpadu (#dua-peran on bg/subtle #F2F0EC — Figma P1 10:115 & P2 10:377) */}
        <section id="dua-peran" className="bg-subtle py-16 sm:py-20 lg:py-[88px]">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-6">
            <Tabs
              value={roleTab}
              onValueChange={(v) => setRoleTab(v as 'umkm' | 'talent')}
              className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14"
            >
              {/* Left 5 Columns: Switch + Role Copy + 2 Escrow BI Guarantees */}
              <div className="lg:col-span-5 space-y-5">
                <div className="space-y-2.5">
                  <p className="type-label-ui text-brand">Dua Peran Terpadu</p>
                  <h2 className="type-h1 text-ink">Satu Platform, Dua Cara Kerja.</h2>
                </div>

                <TabsList aria-label="Pilih pratinjau peran UMKM atau Talenta">
                  <TabsTrigger value="umkm" id="tab-umkm">
                    Untuk UMKM
                  </TabsTrigger>
                  <TabsTrigger value="talent" id="tab-talent">
                    Untuk Talenta
                  </TabsTrigger>
                </TabsList>

                {roleTab === 'umkm' ? (
                  <p className="type-body text-muted">
                    Mode Sederhana memperbesar tipografi +20% dan merangkum navigasi menjadi empat
                    aksi langsung untuk pemilik usaha senior, serta mendukung peralihan peran
                    Dual-Role.
                  </p>
                ) : (
                  <p className="type-body text-muted">
                    Talenta memulai dari First Quest 5 Langkah (
                    <span className="font-mono-num font-semibold text-ink">+100 EXP</span>) untuk
                    membuka Profil Anonim (<span className="font-mono-num font-semibold text-ink">TM-XXXX</span>)
                    berbasis keahlian serta kuota tampil adil{' '}
                    <span className="font-mono-num font-semibold text-ink">30%</span> Rookie
                    Rotation.
                  </p>
                )}

                <ul className="space-y-2.5 pt-2">
                  <li className="flex items-center gap-2.5 type-label-ui text-ink">
                    <Check
                      className="h-5 w-5 shrink-0 text-emerald-accent"
                      weight="bold"
                      aria-hidden="true"
                    />
                    <span>Rekening Bersama PJP Berizin Bank Indonesia</span>
                  </li>
                  <li className="flex items-center gap-2.5 type-label-ui text-ink">
                    <Check
                      className="h-5 w-5 shrink-0 text-emerald-accent"
                      weight="bold"
                      aria-hidden="true"
                    />
                    <span>
                      Sengketa Dua Arah: Dana Beku &amp; Mediasi{' '}
                      <span className="font-mono-num">3×24 Jam</span>
                    </span>
                  </li>
                </ul>
              </div>

              {/* Right 7 Columns: Mode Sederhana Preview (P1) / First Quest Preview (P2) */}
              <div className="lg:col-span-7">
                <TabsContent value="umkm">
                  <div
                    data-testid="landing-umkm-preview"
                    className="overflow-hidden rounded-[var(--radius-xl)] border border-line-subtle bg-surface shadow-card"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-canvas px-6 py-4">
                      <span className="type-label-ui text-ink">
                        Pratinjau Dasbor UMKM · Mode Sederhana
                      </span>
                      <Badge variant="brand">Mode Sederhana: AKTIF</Badge>
                    </div>

                    <div className="divide-y divide-line-subtle">
                      <Link
                        to={employerTalentPath}
                        className="flex min-h-[76px] items-center justify-between gap-4 px-6 py-4 hover:bg-canvas transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-brand">
                            <Compass className="h-5 w-5" weight="duotone" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="type-h3 text-ink">Cari Pekerja</p>
                            <p className="type-body-sm text-caption">
                              Tinjau keahlian kandidat anonim sebelum membuka kontak (
                              <span className="font-mono-num font-semibold text-ink">1 Token</span>)
                            </p>
                          </div>
                        </div>
                        <span className="type-label-ui text-brand shrink-0">Buka</span>
                      </Link>

                      <Link
                        to={employerEntryPath}
                        className="flex min-h-[76px] items-center justify-between gap-4 px-6 py-4 hover:bg-canvas transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-emerald-soft text-emerald-accent">
                            <Check className="h-5 w-5" weight="bold" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="type-h3 text-ink">Buat Pekerjaan Baru</p>
                            <p className="type-body-sm text-caption">
                              Panduan 3 langkah dengan template brief 1-klik &amp; setoran QRIS/VA
                            </p>
                          </div>
                        </div>
                        <span className="type-label-ui text-brand shrink-0">Mulai</span>
                      </Link>

                      <Link
                        to={employerEntryPath}
                        className="flex min-h-[76px] items-center justify-between gap-4 px-6 py-4 hover:bg-canvas transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-brand">
                            <Briefcase className="h-5 w-5" weight="duotone" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="type-h3 text-ink">Pekerjaan Berjalan</p>
                            <p className="type-body-sm text-caption">
                              Periksa hasil kerja talenta dalam jendela waktu{' '}
                              <span className="font-mono-num font-semibold text-ink">3×24 jam</span>
                            </p>
                          </div>
                        </div>
                        <span className="type-label-ui text-brand shrink-0">Pantau</span>
                      </Link>

                      <Link
                        to={employerEntryPath}
                        className="flex min-h-[76px] items-center justify-between gap-4 px-6 py-4 hover:bg-canvas transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-gold-soft text-gold">
                            <Coins className="h-5 w-5" weight="duotone" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="type-h3 text-ink">Isi Token Usaha</p>
                            <p className="type-body-sm text-caption">
                              Top up instan via Midtrans QRIS atau Virtual Account (Sisa{' '}
                              <span className="font-mono-num font-semibold text-ink">3 Token</span>)
                            </p>
                          </div>
                        </div>
                        <span className="type-label-ui text-brand shrink-0">Top Up</span>
                      </Link>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="talent">
                  <div
                    data-testid="landing-talent-preview"
                    className="overflow-hidden rounded-[var(--radius-xl)] border border-line-subtle bg-surface shadow-card"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-canvas px-6 py-4">
                      <span className="type-label-ui text-ink">
                        Pratinjau Ruang Kerja Talenta · First Quest &amp; Escrow
                      </span>
                      <Badge variant="emerald" className="font-mono-num">
                        +100 EXP
                      </Badge>
                    </div>

                    <div className="divide-y divide-line-subtle">
                      <div className="px-6 py-5 space-y-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="type-h3 text-ink">First Quest 5 Langkah</h3>
                          <span className="type-mono-num text-emerald-ink">4 / 5 Selesai</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-[var(--radius-sm)] bg-subtle">
                          <div className="h-full w-4/5 rounded-[var(--radius-sm)] bg-emerald-accent" />
                        </div>
                      </div>

                      <div className="px-6 py-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="type-h3 text-ink">
                              Desain Kemasan &amp; Feed IG Produk Kopi
                            </h3>
                            <p className="mt-0.5 type-body-sm text-caption">
                              Kedai Kopi Senja · Remote / Bandung
                            </p>
                          </div>
                          <Badge variant="brand">Dana Terkunci</Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-8 rounded-[var(--radius-md)] bg-canvas px-4 py-3.5">
                          <div>
                            <span className="type-body-sm text-caption">Nilai Kontrak</span>
                            <p className="type-mono-num mt-0.5 text-ink">Rp300.000</p>
                          </div>
                          <div>
                            <span className="type-body-sm text-caption">
                              Hak Bersih Talenta (90%)
                            </span>
                            <p className="type-mono-num mt-0.5 text-emerald-ink">Rp270.000</p>
                          </div>
                        </div>

                        <Button asChild variant="brand" className="w-full">
                          <Link to={talentEntryPath}>Masuk Sebagai Talenta</Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </div>
            </Tabs>
          </div>
        </section>

        {/* Section 3: Alur Kerja Rekening Bersama (#alur-kerja on bg/canvas #FAF9F6 — Figma 10:185) */}
        <section id="alur-kerja" className="bg-canvas py-16 sm:py-20 lg:py-[88px]">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-6 space-y-10">
            {/* Left-Top Aligned Editorial Section Header */}
            <div className="space-y-2.5 max-w-[760px]">
              <p className="type-label-ui text-brand">Alur Kerja Rekening Bersama</p>
              <h2 className="type-h1 text-ink">
                Empat tahap aman dari brief hingga sertifikat publik.
              </h2>
              <p className="type-body-lg text-muted max-w-[680px]">
                Struktur seimbang memastikan UMKM hanya membayar hasil kerja sesuai kesepakatan,
                sementara talenta memiliki kepastian upah sebelum mulai bekerja.
              </p>
            </div>

            {/* 4 Uniform Equal-Height Cards (01-04, no #BEF264 lime card, no staggered drop) */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
              {/* Tahap 01 */}
              <article className="flex h-full flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5">
                <div className="space-y-4">
                  <div className="flex h-[84px] flex-col justify-center gap-1.5 rounded-[var(--radius-md)] bg-brand-soft px-4 py-3.5">
                    <p className="type-label-micro uppercase text-caption">TAHAP 01</p>
                    <p className="type-mono-num text-ink">Rp1.500.000 Terkunci</p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="type-mono-num text-brand">01</span>
                    <span className="type-label-micro text-caption">
                      <span className="font-mono-num">100%</span> Pra-Tayang
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="type-h3 text-ink">Setor Dana Pra-Tayang</h3>
                    <p className="type-body-sm text-muted">
                      Dana proyek dikunci lewat QRIS atau Virtual Account sebelum brief tayang ke
                      talenta.
                    </p>
                  </div>
                </div>
              </article>

              {/* Tahap 02 */}
              <article className="flex h-full flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5">
                <div className="space-y-4">
                  <div className="flex h-[84px] flex-col justify-center gap-1.5 rounded-[var(--radius-md)] bg-gold-soft px-4 py-3.5">
                    <p className="type-label-micro uppercase text-caption">TAHAP 02</p>
                    <p className="type-mono-num text-ink">Auto-Refund 48 Jam</p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="type-mono-num text-brand">02</span>
                    <span className="font-mono-num text-[11px] font-semibold text-caption">
                      1T · 5T · 10T
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="type-h3 text-ink">Sistem Token Anti-Spam</h3>
                    <p className="type-body-sm text-muted">
                      <span className="font-mono-num font-semibold text-ink">1 Token</span> buka
                      kontak atau <span className="font-mono-num font-semibold text-ink">5/10 Token</span>{' '}
                      terbit proyek. Auto-refund <span className="font-mono-num font-semibold text-ink">100%</span>{' '}
                      jika tanpa respons.
                    </p>
                  </div>
                </div>
              </article>

              {/* Tahap 03 */}
              <article className="flex h-full flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-emerald-accent ring-1 ring-inset ring-emerald-accent/35 bg-surface p-5 shadow-card">
                <div className="space-y-4">
                  <div className="flex h-[84px] flex-col justify-center gap-1.5 rounded-[var(--radius-md)] bg-emerald-soft px-4 py-3.5">
                    <p className="type-label-micro uppercase text-caption">TAHAP 03</p>
                    <p className="type-mono-num text-emerald-ink">Review 72 Jam Aktif</p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="type-mono-num text-brand">03</span>
                    <span className="type-label-micro text-caption">
                      Maks. <span className="font-mono-num">2×</span> Revisi
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="type-h3 text-ink">
                      Verifikasi <span className="font-mono-num">3×24 Jam</span>
                    </h3>
                    <p className="type-body-sm text-muted">
                      UMKM memeriksa deliverable hingga{' '}
                      <span className="font-mono-num font-semibold text-ink">2×</span> revisi
                      sebelum pencairan otomatis dijalankan.
                    </p>
                  </div>
                </div>
              </article>

              {/* Tahap 04 */}
              <article className="flex h-full flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5">
                <div className="space-y-4">
                  <div className="flex h-[84px] flex-col justify-center gap-1.5 rounded-[var(--radius-md)] bg-subtle px-4 py-3.5">
                    <p className="type-label-micro uppercase text-caption">TAHAP 04</p>
                    <p className="type-mono-num text-ink">90% Cair · QR Valid</p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="type-mono-num text-brand">04</span>
                    <span className="font-mono-num text-[11px] font-semibold text-caption">
                      TIMU-2026-X892J1
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="type-h3 text-ink">Cair 90% &amp; Sertifikat QR</h3>
                    <p className="type-body-sm text-muted">
                      Hak bersih <span className="font-mono-num font-semibold text-ink">90%</span>{' '}
                      masuk dompet talenta beserta sertifikat penyelesaian yang terverifikasi publik.
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 4: Biaya & Token (#biaya-token on bg/subtle #F2F0EC — Figma 10:227) */}
        <section id="biaya-token" className="bg-subtle py-16 sm:py-20 lg:py-[88px]">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-6 space-y-9">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <p className="type-label-ui text-brand">Transparansi Tarif</p>
                <h2 className="type-h1 text-ink">Transparansi Biaya &amp; Ekonomi Token.</h2>
              </div>
              <Badge variant="gold" className="self-start sm:self-auto">
                Bonus 3 Token Gratis UMKM Baru
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
              {/* Left Card: 90% / 10% Escrow Calculator (#059669 + #3730A3 proportion bar) */}
              <div className="flex flex-col justify-between gap-5 rounded-[var(--radius-xl)] border border-line-subtle bg-surface p-6 sm:p-7">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="type-h3 text-ink">Skema Rekening Bersama 90% / 10%</h3>
                    <span className="type-mono-num text-brand">{formatIdr(safeSimAmount)}</span>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="landing-escrow-sim"
                      className="block type-body-sm font-medium text-muted"
                    >
                      Simulasikan nilai kontrak proyek (Rp):
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {[250000, 500000, 1500000].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          size="sm"
                          variant={safeSimAmount === preset ? 'brand' : 'outline'}
                          onClick={() => setSimAmount(preset)}
                          className="font-mono-num"
                        >
                          {formatIdr(preset)}
                        </Button>
                      ))}
                      <Input
                        id="landing-escrow-sim"
                        type="number"
                        min={10000}
                        step={10000}
                        value={simAmount}
                        onChange={(e) => setSimAmount(Number(e.target.value) || 0)}
                        className="w-40 min-h-[44px] py-2 font-mono-num font-bold"
                      />
                    </div>
                  </div>

                  {/* Emerald (#059669) 90% + Indigo (#3730A3) 10% Proportion Bar */}
                  <div className="flex h-10 w-full overflow-hidden rounded-[var(--radius-md)]">
                    <div
                      style={{ width: '88%' }}
                      className="flex items-center justify-center bg-[#059669] px-3 type-mono-num text-white"
                    >
                      90% Hak Talenta
                    </div>
                    <div
                      style={{ width: '12%' }}
                      className="flex items-center justify-center bg-[#3730A3] px-2 type-mono-num text-white"
                    >
                      10%
                    </div>
                  </div>

                  {/* Clean Hairline Ledger Rows (no box-in-box) */}
                  <div className="divide-y divide-line-subtle border-y border-line-subtle">
                    <div className="flex items-center justify-between gap-3 py-3">
                      <span className="type-body text-muted">Hak Bersih Talenta (90%)</span>
                      <span className="type-mono-num text-emerald-ink">
                        {formatIdr(talentNet)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-3">
                      <span className="type-body text-muted">
                        Biaya Platform &amp; Mediasi (10%)
                      </span>
                      <span className="type-mono-num text-ink">
                        {formatIdr(platformFee)}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="rounded-[var(--radius-md)] bg-subtle px-4 py-3 type-body-sm text-muted">
                  Garansi pengembalian dana <span className="font-mono-num font-semibold text-ink">100%</span>{' '}
                  (maks. <span className="font-mono-num font-semibold text-ink">1×24 jam</span> kerja) bila
                  proyek dibatalkan sebelum talenta memulai kontrak.
                </p>
              </div>

              {/* Right Card: Token Tariff (1T, 5T, 10T) & Packages (incl. 15 Token -7%) */}
              <div className="flex flex-col justify-between gap-5 rounded-[var(--radius-xl)] border border-line-subtle bg-surface p-6 sm:p-7">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="type-h3 text-ink">Sistem Token Anti-Spam</h3>
                    <span className="type-body-sm text-caption">QRIS &amp; Virtual Account</span>
                  </div>

                  <div className="divide-y divide-line-subtle border-b border-line-subtle">
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <span className="type-body text-ink">Buka Kontak Kandidat</span>
                      <Badge variant="gold" className="font-mono-num">
                        1 Token
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <span className="type-body text-ink">Terbitkan Proyek Individu</span>
                      <Badge variant="brand" className="font-mono-num">
                        5 Token
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <span className="type-body text-ink">Terbitkan Proyek Tim</span>
                      <Badge variant="brand" className="font-mono-num">
                        10 Token
                      </Badge>
                    </div>
                  </div>

                  {/* Surface-contrasted Token Bundles (1T, 5T, 15 Token -7%) */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <Link
                      to={employerEntryPath}
                      className="flex min-h-[72px] flex-col justify-between rounded-[var(--radius-md)] bg-canvas p-3.5 hover:bg-subtle transition-colors"
                    >
                      <span className="type-body-sm text-caption">
                        Satuan · <span className="font-mono-num font-semibold text-ink">1T</span>
                      </span>
                      <span className="type-mono-num mt-1 text-ink">Rp10.000</span>
                    </Link>

                    <Link
                      to={employerEntryPath}
                      className="flex min-h-[72px] flex-col justify-between rounded-[var(--radius-md)] bg-canvas p-3.5 hover:bg-subtle transition-colors"
                    >
                      <span className="type-body-sm text-caption">
                        Standar · <span className="font-mono-num font-semibold text-ink">5T</span>
                      </span>
                      <span className="type-mono-num mt-1 text-ink">Rp50.000</span>
                    </Link>

                    <Link
                      to={employerEntryPath}
                      className="flex min-h-[72px] flex-col justify-between rounded-[var(--radius-md)] bg-brand-soft p-3.5 hover:opacity-92 transition-opacity"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="type-label-ui text-brand">
                          <span className="font-mono-num">15 Token</span>
                        </span>
                        <span className="font-mono-num text-[11px] font-bold text-brand">-7%</span>
                      </div>
                      <span className="type-mono-num mt-1 text-ink">Rp140.000</span>
                    </Link>
                  </div>
                </div>

                <p className="rounded-[var(--radius-md)] bg-gold-soft px-4 py-3 type-body-sm text-gold-ink">
                  Auto-Refund Token <span className="font-mono-num font-semibold">100%</span> kembali
                  otomatis bila kandidat tidak merespons dalam{' '}
                  <span className="font-mono-num font-semibold">2×24 jam</span> atau proyek tanpa
                  pelamar <span className="font-mono-num font-semibold">7</span> hari kerja.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Single-Row Editorial Footer (Figma node 10:266) */}
      <footer className="border-t border-line-subtle bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-6 sm:px-8 lg:px-6">
          <p className="type-body-sm text-caption">
            TiMu (Titik Temu) · © 2026 TiMu Indonesia
          </p>

          <p className="type-label-ui text-ink">#UMKMNaikTalentaBangkit</p>

          <nav
            aria-label="Tautan Legal"
            className="flex flex-wrap items-center gap-4 type-body-sm text-muted"
          >
            <Link
              to="/legal/escrow-policy"
              className="inline-flex min-h-[44px] items-center hover:text-ink transition-colors"
            >
              Aturan Escrow
            </Link>
            <Link
              to="/legal/privacy"
              className="inline-flex min-h-[44px] items-center hover:text-ink transition-colors"
            >
              Kebijakan Privasi
            </Link>
            <Link
              to="/legal/terms"
              className="inline-flex min-h-[44px] items-center hover:text-ink transition-colors"
            >
              Syarat &amp; Ketentuan
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
};
