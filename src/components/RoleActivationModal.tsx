import React, { useEffect, useState } from 'react';
import { Briefcase, PlusCircle, UserCircle } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { CAREER_FIELD_OPTIONS, STARTER_EMPLOYER_TOKENS } from '../lib/domain';
import type { WorkspaceMode } from '../types/timu';
import { Modal } from './Modal';

interface RoleActivationModalProps {
  targetRole: WorkspaceMode | null;
  onClose: () => void;
  onActivated: (role: WorkspaceMode) => void;
}

const INDUSTRY_PRESETS = [
  'Kuliner & F&B (UMKM)',
  'Fesyen & Kecantikan',
  'Jasa Kreatif & Digital',
  'Retail & Toko Online',
  'Event & Hospitality',
  'Pendidikan & Jasa Umum',
];

const TALENT_CATEGORIES = [
  'Mahasiswa',
  'Fresh Graduate',
  'Freelancer / Profesional',
  'Pelajar / Umum',
];

export const RoleActivationModal: React.FC<RoleActivationModalProps> = ({
  targetRole,
  onClose,
  onActivated,
}) => {
  const { locale, profile, talentProfile, employerProfile, activateRole } = useWorkspace();
  const isId = locale === 'id';

  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState(INDUSTRY_PRESETS[0]);
  const [fullName, setFullName] = useState('');
  const [category, setCategory] = useState(TALENT_CATEGORIES[0]);
  const [careerField, setCareerField] = useState<string>(CAREER_FIELD_OPTIONS[1]);
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!targetRole) return;
    setErrorMsg(null);
    setSubmitting(false);
    if (targetRole === 'employer') {
      setBusinessName('');
      setIndustry(employerProfile?.industry || INDUSTRY_PRESETS[0]);
      setCity(profile?.city || employerProfile?.city || 'Bandung');
    } else {
      setFullName(profile?.fullName || '');
      setCategory(talentProfile?.category || TALENT_CATEGORIES[0]);
      setCareerField(talentProfile?.careerField || CAREER_FIELD_OPTIONS[1]);
      setCity(employerProfile?.city || profile?.city || 'Bandung');
    }
  }, [targetRole, profile, talentProfile, employerProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetRole) return;
    setErrorMsg(null);

    if (targetRole === 'employer') {
      if (businessName.trim().length < 2) {
        setErrorMsg(
          isId
            ? 'Masukkan nama usaha / UMKM Anda minimal 2 karakter.'
            : 'Please enter your business name (at least 2 characters).'
        );
        return;
      }
      if (city.trim().length < 2) {
        setErrorMsg(isId ? 'Masukkan kota domisili usaha.' : 'Please enter your business city.');
        return;
      }
      setSubmitting(true);
      const res = await activateRole({
        role: 'employer',
        businessName: businessName.trim(),
        industry: industry.trim(),
        city: city.trim(),
        timezone: profile?.timezone || 'UTC+7',
      });
      setSubmitting(false);
      if (res.ok) {
        onActivated('employer');
      } else {
        setErrorMsg(res.error || (isId ? 'Gagal mengaktifkan mode UMKM.' : 'Failed to activate SME mode.'));
      }
      return;
    }

    // Activate Talent (Pencari Kerja) mode
    if (fullName.trim().length < 2) {
      setErrorMsg(
        isId
          ? 'Masukkan nama lengkap Anda minimal 2 karakter.'
          : 'Please enter your full name (at least 2 characters).'
      );
      return;
    }
    setSubmitting(true);
    const res = await activateRole({
      role: 'talent',
      fullName: fullName.trim(),
      category,
      careerField,
      city: city.trim() || 'Bandung',
    });
    setSubmitting(false);
    if (res.ok) {
      onActivated('talent');
    } else {
      setErrorMsg(
        res.error || (isId ? 'Gagal mengaktifkan mode Pencari Kerja.' : 'Failed to activate Talent mode.')
      );
    }
  };

  const isEmployerTarget = targetRole === 'employer';

  return (
    <Modal
      open={Boolean(targetRole)}
      onClose={onClose}
      title={
        isEmployerTarget
          ? isId
            ? 'Tambah Mode Pemberi Kerja (UMKM)'
            : 'Add Employer (SME) Mode'
          : isId
          ? 'Tambah Mode Pencari Kerja (Talenta)'
          : 'Add Job Seeker (Talent) Mode'
      }
      description={
        isEmployerTarget
          ? isId
            ? `Aktifkan ruang kerja UMKM di akun yang sama, langsung dapat ${STARTER_EMPLOYER_TOKENS} Token awal untuk cari talenta atau posting proyek.`
            : `Enable the SME workspace on this same account, including ${STARTER_EMPLOYER_TOKENS} starter Tokens.`
          : isId
          ? 'Aktifkan profil Pencari Kerja di akun yang sama untuk mengisi First Quest, melamar proyek ber-Escrow, dan meraih sertifikat.'
          : 'Enable the Talent workspace on this same account to complete First Quest, apply for Escrow projects, and earn certificates.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="role-activation-form">
        <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-line bg-subtle p-3.5 text-xs text-muted">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand text-brand-fg">
            {isEmployerTarget ? (
              <Briefcase className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserCircle className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <p className="leading-relaxed">
            {isEmployerTarget
              ? isId
                ? 'Setelah aktif, Anda bisa beralih bebas antara mode Pencari Kerja dan UMKM tanpa perlu keluar akun.'
                : 'Once activated, you can freely switch between Talent and SME modes on this account.'
              : isId
              ? 'Setelah aktif, akun Anda mendukung mode ganda (UMKM & Pencari Kerja) sehingga Anda bisa melamar proyek kapan saja.'
              : 'Once activated, your account unlocks dual mode (SME & Talent) so you can switch workspaces anytime.'}
          </p>
        </div>

        {isEmployerTarget ? (
          <>
            <div>
              <label htmlFor="activate-business-name" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Nama Usaha / UMKM' : 'Business / SME Name'}
              </label>
              <input
                id="activate-business-name"
                data-testid="activate-business-name"
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder={isId ? 'Contoh: Kedai Kopi Nusantara' : 'e.g. Nusantara Coffee Shop'}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="activate-industry" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Bidang Usaha' : 'Industry'}
              </label>
              <select
                id="activate-industry"
                data-testid="activate-industry"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              >
                {INDUSTRY_PRESETS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="activate-city" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Kota Lokasi Usaha' : 'Business City'}
              </label>
              <input
                id="activate-city"
                data-testid="activate-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={isId ? 'Contoh: Bandung' : 'e.g. Bandung'}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>
          </>
        ) : (
          <>
            <div>
              <label htmlFor="activate-fullname" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Nama Lengkap Talenta' : 'Full Name'}
              </label>
              <input
                id="activate-fullname"
                data-testid="activate-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isId ? 'Contoh: Aldi Pratama' : 'e.g. Aldi Pratama'}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="activate-category" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Status / Kategori' : 'Status / Category'}
              </label>
              <select
                id="activate-category"
                data-testid="activate-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              >
                {TALENT_CATEGORIES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="activate-career-field" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Bidang Karier Utama' : 'Primary Career Field'}
              </label>
              <select
                id="activate-career-field"
                data-testid="activate-career-field"
                value={careerField}
                onChange={(e) => setCareerField(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              >
                {CAREER_FIELD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="activate-talent-city" className="block text-sm font-semibold text-ink mb-1">
                {isId ? 'Kota Domisili' : 'City'}
              </label>
              <input
                id="activate-talent-city"
                data-testid="activate-talent-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={isId ? 'Contoh: Bandung' : 'e.g. Bandung'}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
              />
            </div>
          </>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 text-xs font-semibold text-status-error-text"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-line-subtle">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-4 text-sm font-semibold text-ink hover:bg-subtle"
          >
            {isId ? 'Batal' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            data-testid="confirm-activate-role-btn"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] bg-brand px-5 text-sm font-bold text-brand-fg hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            {submitting
              ? isId
                ? 'Mengaktifkan...'
                : 'Activating...'
              : isEmployerTarget
              ? isId
                ? 'Aktifkan Mode UMKM'
                : 'Activate SME Mode'
              : isId
              ? 'Aktifkan & Mulai First Quest'
              : 'Activate & Start First Quest'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
