import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ShieldWarning, UploadSimple } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';

export const WorkspaceDisputePage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const {
    loading,
    error,
    retryLoad,
    profile,
    contracts,
    conversations,
    messagesByConversation,
    reportDispute,
    presignAndUploadFile,
  } = useWorkspace();

  const contract = useMemo(
    () => contracts.find((c) => c.id === id || c.opportunityId === id),
    [contracts, id]
  );

  const conversation = useMemo(() => {
    if (!contract) return undefined;
    return (
      conversations.find((c) => c.contractId === contract.id) ||
      conversations.find(
        (c) => c.employerId === contract.employerId && c.talentId === contract.talentId
      )
    );
  }, [contract, conversations]);

  const chatMessages = conversation ? messagesByConversation[conversation.id] || [] : [];
  const reportedByRole: 'employer' | 'talent' =
    contract && profile?.id === contract.employerId ? 'employer' : 'talent';

  const [reason, setReason] = useState('Hasil kerja tidak sesuai ruang lingkup brief awal');
  const [chronology, setChronology] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceFileName, setEvidenceFileName] = useState('');
  const [evidenceS3Key, setEvidenceS3Key] = useState<string | undefined>(undefined);
  const [attachChat, setAttachChat] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (loading) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={() => void retryLoad()} />;
  if (!contract) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink">Kontrak tidak ditemukan.</p>
        <Link to="/umkm/dashboard" className="text-sm font-bold text-brand hover:underline">
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFormError(null);
    const res = await presignAndUploadFile(file, 'disputes', contract.id);
    setUploading(false);
    if (res.ok && res.s3Key) {
      setEvidenceFileName(file.name);
      setEvidenceS3Key(res.s3Key);
    } else if (res.error) {
      setEvidenceFileName(file.name);
      setFormError(res.error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (chronology.trim().length < 15) {
      setFormError('Jelaskan kronologi kejadian minimal 15 karakter agar tim mediator objektif.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    const res = await reportDispute(contract.id, {
      reportedByRole,
      reason,
      chronology: chronology.trim(),
      evidenceFileName: evidenceFileName || undefined,
      evidenceUrl: evidenceUrl.trim() || undefined,
      evidenceS3Key,
      chatTranscriptAttached: attachChat,
      conversationId: conversation?.id,
    });
    setSubmitting(false);

    if (res.ok) {
      navigate(`/workspace/${contract.id}`);
    } else {
      setFormError(res.error || 'Gagal mengirim laporan sengketa.');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        to={`/workspace/${contract.id}`}
        className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kembali ke Ruang Kerja
      </Link>

      {/* Escrow Freeze Warning Box */}
      <div
        role="alert"
        className="rounded-[var(--radius-lg)] border-2 border-[#FCA5A5] bg-[#FEF2F2] p-5 text-[#991B1B] space-y-2"
      >
        <div className="flex items-center gap-2 font-display text-base font-extrabold">
          <ShieldWarning className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Dana Escrow Dibekukan Selama Mediasi (Maks. 3x24 Jam)</span>
        </div>
        <p className="text-sm leading-relaxed">
          Mengajukan Sengketa Dua Arah akan menghentikan hitung mundur pencairan otomatis hingga tim
          mediator TiMu meninjau bukti deliverable dan transkrip percakapan resmi kedua pihak.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-7 space-y-5 shadow-card"
      >
        <div>
          <h1 className="type-h1 text-ink">Laporan Sengketa Dua Arah</h1>
          <p className="mt-1 text-sm text-muted">
            Kontrak: <strong className="text-ink">{contract.title}</strong>
          </p>
        </div>

        {formError && (
          <div className="rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg p-3 text-xs font-semibold text-status-error-text">
            {formError}
          </div>
        )}

        <div>
          <label htmlFor="dispute-reason" className="block text-sm font-semibold text-ink mb-1">
            Alasan Utama Sengketa
          </label>
          <select
            id="dispute-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-sm text-ink"
          >
            <option value="Hasil kerja tidak sesuai ruang lingkup brief awal">
              Hasil kerja tidak sesuai ruang lingkup brief awal
            </option>
            <option value="Lawan transaksi tidak merespons lebih dari 2x24 jam">
              Lawan transaksi tidak merespons lebih dari 2x24 jam
            </option>
            <option value="Permintaan revisi di luar kesepakatan awal">
              Permintaan revisi di luar kesepakatan awal
            </option>
            <option value="Kendala teknis atau kualitas hasil kerja">
              Kendala teknis atau kualitas hasil kerja
            </option>
          </select>
        </div>

        <div>
          <label
            htmlFor="dispute-chronology"
            className="block text-sm font-semibold text-ink mb-1"
          >
            Kronologi Lengkap
          </label>
          <textarea
            id="dispute-chronology"
            rows={4}
            required
            value={chronology}
            onChange={(e) => setChronology(e.target.value)}
            placeholder="Ceritakan urutan kejadian beserta poin yang tidak sesuai kesepakatan"
            className="w-full rounded-[var(--radius-md)] border border-line-strong bg-canvas p-3.5 text-sm text-ink"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="dispute-file" className="block text-sm font-semibold text-ink">
            Lampiran Bukti (Opsional)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="dispute-file"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-line-strong bg-canvas px-4 text-xs font-bold text-ink hover:border-brand"
            >
              <UploadSimple className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah File Bukti ke S3'}</span>
            </label>
            <input
              id="dispute-file"
              type="file"
              onChange={(e) => void handleEvidenceUpload(e)}
              className="sr-only"
            />
            {evidenceFileName && (
              <span className="tabular-nums text-xs text-muted">{evidenceFileName}</span>
            )}
          </div>
          <label htmlFor="dispute-url" className="block text-xs font-semibold text-muted pt-1">
            Atau Tautan Bukti Eksternal
          </label>
          <input
            id="dispute-url"
            type="url"
            value={evidenceUrl}
            onChange={(e) => setEvidenceUrl(e.target.value)}
            placeholder="https://..."
            className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3.5 text-sm text-ink"
          />
        </div>

        <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-line bg-canvas p-4 text-sm text-ink">
          <input
            type="checkbox"
            checked={attachChat}
            onChange={(e) => setAttachChat(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#4338CA]"
          />
          <span>
            Lampirkan transkrip chat proyek otomatis (
            <span className="tabular-nums font-bold">{chatMessages.length}</span> pesan terekam)
            sebagai bukti resmi mediasi.
          </span>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            to={`/workspace/${contract.id}`}
            className="inline-flex min-h-[46px] items-center rounded-[var(--radius-md)] border border-line-strong px-5 text-sm font-bold text-ink"
          >
            Batal
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[48px] rounded-[var(--radius-md)] bg-[#DC2626] px-6 text-sm font-bold text-white hover:opacity-95"
          >
            {submitting ? 'Mengirim...' : 'Bekukan Dana & Ajukan Sengketa'}
          </button>
        </div>
      </form>
    </div>
  );
};
