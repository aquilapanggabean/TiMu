import React, { useState } from 'react';
import { FileText, Paperclip, ShieldWarning, Warning, X } from '@phosphor-icons/react';
import { EMPLOYER_REPORT_REASONS, TALENT_REPORT_REASONS } from '../lib/domain';
import type { EscrowContract } from '../types/timu';

interface DisputeReportModalProps {
  contract: EscrowContract;
  role: 'employer' | 'talent';
  conversationId?: string;
  chatMessageCount?: number;
  easyMode?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    reportedByRole: 'employer' | 'talent';
    reason: string;
    chronology: string;
    evidenceFileName?: string;
    evidenceUrl?: string;
    chatTranscriptAttached: boolean;
    conversationId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const DisputeReportModal: React.FC<DisputeReportModalProps> = ({
  contract,
  role,
  conversationId,
  chatMessageCount = 0,
  easyMode = false,
  onClose,
  onSubmit,
}) => {
  const reasons = role === 'employer' ? EMPLOYER_REPORT_REASONS : TALENT_REPORT_REASONS;
  const [reason, setReason] = useState<string>(reasons[0]);
  const [chronology, setChronology] = useState('');
  const [evidenceFileName, setEvidenceFileName] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [attachChat, setAttachChat] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setEvidenceFileName(file.name);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (chronology.trim().length < 10) {
      setError('Mohon jelaskan kronologi kendala minimal 10 karakter agar tim peninjau dapat membantu.');
      return;
    }
    setBusy(true);
    const res = await onSubmit({
      reportedByRole: role,
      reason,
      chronology: chronology.trim(),
      evidenceFileName: evidenceFileName || undefined,
      evidenceUrl: evidenceUrl.trim() || undefined,
      chatTranscriptAttached: attachChat,
      conversationId,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal mengirim laporan.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispute-modal-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-modal">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300">
              <ShieldWarning className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="dispute-modal-title" className="font-display text-lg font-extrabold text-ink">
                {role === 'employer'
                  ? easyMode
                    ? 'Laporkan Masalah / Minta Dana Kembali'
                    : 'Ajukan Pengembalian & Laporkan Masalah'
                  : 'Laporkan Masalah Proyek'}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {contract.title} · {role === 'employer' ? contract.talentName : contract.businessName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela laporan"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-50 p-3.5 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 flex items-start gap-2.5">
          <Warning className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Saat laporan dikirim, status proyek berubah menjadi <strong>Dalam Peninjauan</strong> dan{' '}
            {easyMode ? 'dana di Rekening Bersama Aman' : 'dana Escrow'} akan{' '}
            <strong>dibekukan sementara</strong> hingga peninjauan tim TiMu selesai.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Reason selection */}
          <div>
            <label className="block text-sm font-bold text-ink mb-2">
              Pilih Alasan Utama Laporan
            </label>
            <div className="space-y-2">
              {reasons.map((item) => {
                const checked = reason === item;
                return (
                  <label
                    key={item}
                    className={`flex items-start gap-3 rounded-xl border p-3 text-sm transition-colors cursor-pointer ${
                      checked
                        ? 'border-rose-600 bg-rose-50/70 font-bold text-ink dark:border-rose-400 dark:bg-rose-950/40'
                        : 'border-line bg-canvas text-ink hover:bg-subtle'
                    }`}
                  >
                    <input
                      type="radio"
                      name="dispute-reason"
                      value={item}
                      checked={checked}
                      onChange={() => setReason(item)}
                      className="mt-1 h-4 w-4 accent-rose-600"
                    />
                    <span>{item}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Chronology */}
          <div>
            <label htmlFor="dispute-chronology" className="block text-sm font-bold text-ink mb-1.5">
              Kronologi Kejadian <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="dispute-chronology"
              rows={4}
              value={chronology}
              onChange={(e) => setChronology(e.target.value)}
              placeholder="Jelaskan urutan kejadian, kesepakatan awal, dan kendala yang terjadi secara singkat dan jelas..."
              className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70"
            />
          </div>

          {/* Evidence upload */}
          <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
                <Paperclip className="h-4 w-4 text-muted" aria-hidden="true" />
                Unggah Bukti Pendukung (Screenshot / Dokumen)
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle cursor-pointer">
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>{evidenceFileName ? 'Ganti File Bukti' : 'Pilih Screenshot / File'}</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              <input
                type="url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="Atau tempel tautan bukti (Google Drive / Figma)"
                className="flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
            </div>
            {evidenceFileName && (
              <p className="text-xs font-semibold text-status-success-text">
                Lampiran siap dikirim: {evidenceFileName}
              </p>
            )}
          </div>

          {/* Attach Chat TiMu history toggle */}
          <label className="flex items-start gap-3 rounded-xl border border-brand/30 bg-subtle p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={attachChat}
              onChange={(e) => setAttachChat(e.target.checked)}
              className="mt-1 h-4 w-4 accent-brand"
            />
            <span className="text-xs text-ink leading-relaxed">
              <strong className="block text-sm">
                Tautkan Riwayat Chat TiMu sebagai Bukti Resmi
              </strong>
              Seluruh percakapan dan kesepakatan di dalam Chat TiMu{' '}
              {chatMessageCount > 0 ? `(${chatMessageCount} pesan tercatat)` : ''} akan dilampirkan
              otomatis untuk mempercepat keputusan mediasi.
            </span>
          </label>

          {error && (
            <p className="rounded-xl border border-status-error-text/30 bg-status-error-bg px-3.5 py-2.5 text-xs font-bold text-status-error-text">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl border border-line bg-surface px-5 text-sm font-bold text-ink hover:bg-subtle"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800 transition-colors"
            >
              {busy
                ? 'Mengirim Laporan...'
                : 'Kirim Laporan & Bekukan Dana'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
