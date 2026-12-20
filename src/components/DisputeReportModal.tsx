import React, { useState } from 'react';
import { FileText, Paperclip, ShieldWarning, Warning } from '@phosphor-icons/react';
import { EMPLOYER_REPORT_REASONS, TALENT_REPORT_REASONS } from '../lib/domain';
import type { EscrowContract } from '../types/timu';
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Textarea } from './ui/input';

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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-6 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-status-error-bg text-status-error-text">
              <ShieldWarning className="h-5 w-5" weight="duotone" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <DialogTitle>
                {role === 'employer'
                  ? easyMode
                    ? 'Laporkan Masalah / Minta Dana Kembali'
                    : 'Ajukan Pengembalian & Laporkan Masalah'
                  : 'Laporkan Masalah Proyek'}
              </DialogTitle>
              <DialogDescription className="truncate">
                {contract.title} · {role === 'employer' ? contract.talentName : contract.businessName}
              </DialogDescription>
            </div>
          </div>
          <DialogCloseButton onClick={onClose} />
        </DialogHeader>

        <div className="overflow-y-auto px-6 py-5 space-y-4">
          <div className="rounded-[var(--radius-md)] border border-status-error-text/25 bg-status-error-bg p-3.5 text-xs font-semibold text-status-error-text flex items-start gap-2.5">
            <Warning className="h-4 w-4 shrink-0 mt-0.5" weight="fill" aria-hidden="true" />
            <p>
              Saat laporan dikirim, status proyek berubah menjadi <strong>Dalam Peninjauan</strong> dan{' '}
              {easyMode ? 'dana di Rekening Bersama Aman' : 'dana Escrow'} akan{' '}
              <strong>dibekukan sementara</strong> hingga peninjauan tim TiMu selesai.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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
                      className={`flex items-start gap-3 rounded-[var(--radius-md)] border p-3 text-sm transition-colors cursor-pointer ${
                        checked
                          ? 'border-status-error-text bg-status-error-bg/70 font-bold text-ink'
                          : 'border-line bg-canvas text-ink hover:bg-subtle'
                      }`}
                    >
                      <input
                        type="radio"
                        name="dispute-reason"
                        value={item}
                        checked={checked}
                        onChange={() => setReason(item)}
                        className="mt-1 h-4 w-4 accent-[var(--semantic-danger)]"
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="dispute-chronology" className="block text-sm font-bold text-ink mb-1.5">
                Kronologi Kejadian <span className="text-status-error-text">*</span>
              </label>
              <Textarea
                id="dispute-chronology"
                rows={4}
                value={chronology}
                onChange={(e) => setChronology(e.target.value)}
                placeholder="Jelaskan urutan kejadian, kesepakatan awal, dan kendala yang terjadi secara singkat dan jelas..."
              />
            </div>

            <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-3.5 space-y-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
                <Paperclip className="h-4 w-4 text-muted" aria-hidden="true" />
                Unggah Bukti Pendukung (Screenshot / Dokumen)
              </span>
              <div className="flex flex-col sm:flex-row gap-2">
                <label className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle cursor-pointer">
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
                  className="flex-1 min-h-[42px] rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2 text-xs text-ink"
                />
              </div>
              {evidenceFileName && (
                <p className="text-xs font-semibold text-status-success-text">
                  Lampiran siap dikirim: {evidenceFileName}
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-brand/25 bg-subtle p-3.5 cursor-pointer">
              <Checkbox
                checked={attachChat}
                onCheckedChange={(checked) => setAttachChat(checked === true)}
                className="mt-0.5"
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
              <p className="rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg px-3.5 py-2.5 text-xs font-bold text-status-error-text">
                {error}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-line">
              <Button type="button" variant="outline" onClick={onClose}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={busy}
                className="bg-[var(--semantic-danger)] text-white hover:opacity-90"
              >
                {busy ? 'Mengirim Laporan...' : 'Kirim Laporan & Bekukan Dana'}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};
