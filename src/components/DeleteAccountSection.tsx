import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash, Warning } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import { Modal } from './Modal';
import { Button } from './ui/button';
import { Input } from './ui/input';

export const DeleteAccountSection: React.FC = () => {
  const navigate = useNavigate();
  const { profile, deleteAccount, isDemoWorkspace } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canConfirm = confirmText.trim().toUpperCase() === 'HAPUS AKUN';

  const handleConfirmDelete = async () => {
    if (!canConfirm || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await deleteAccount();
    setBusy(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menghapus akun.');
      return;
    }

    setModalOpen(false);
    toast.success(res.message || 'Akun dan data pribadi Anda berhasil dihapus permanen.');
    navigate('/', { replace: true });
  };

  return (
    <>
      <section className="rounded-[var(--radius-lg)] border border-status-error-text/25 bg-surface p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-extrabold text-status-error-text">
              <Warning className="h-5 w-5 shrink-0" weight="duotone" aria-hidden="true" />
              Hapus Akun Permanen (Hak Penghapusan UU PDP)
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              Menghapus akun akan memusnahkan data pribadi (email, profil, kunci enkripsi PII) di
              database TiMu secara permanen dan mencabut seluruh sesi login. Pastikan tidak ada
              kontrak Escrow aktif, proyek terbuka, atau sisa saldo dompet sebelum menghapus akun.
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            data-testid="open-delete-account-btn"
            onClick={() => {
              setConfirmText('');
              setErrorMsg(null);
              setModalOpen(true);
            }}
          >
            <Trash className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>Hapus Akun</span>
          </Button>
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => !busy && setModalOpen(false)}
        title="Konfirmasi Penghapusan Akun Permanen"
        description="Tindakan ini tidak dapat dibatalkan. Data pribadi akun Anda akan dihapus permanen dari database."
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg p-3.5 text-xs text-status-error-text space-y-1.5">
            <p className="font-bold">Yang akan terjadi setelah Anda mengonfirmasi:</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                Akun <strong>{profile?.email || 'Anda'}</strong> akan dihapus &amp; dinonaktifkan
                permanen dari database PostgreSQL TiMu.
              </li>
              <li>Seluruh sesi aktif di semua perangkat langsung dicabut.</li>
              <li>
                Jika masih ada kontrak Escrow aktif, proyek terbuka, atau saldo dompet &gt; Rp0,
                penghapusan akan ditolak otomatis demi keamanan dana.
              </li>
            </ul>
          </div>

          {isDemoWorkspace && (
            <p className="rounded-[var(--radius-md)] border border-line bg-subtle px-3 py-2 text-xs text-muted">
              Catatan: Penghapusan akun database hanya berlaku untuk akun terdaftar (bukan sesi demo lokal).
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="confirm-delete-account" className="block text-xs font-bold text-ink">
              Ketik <span className="tabular-nums text-status-error-text">HAPUS AKUN</span> untuk
              melanjutkan
            </label>
            <Input
              id="confirm-delete-account"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="HAPUS AKUN"
              autoComplete="off"
              className="tabular-nums"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2.5 text-xs font-semibold text-status-error-text"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setModalOpen(false)}
              className="flex-1"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="confirm-delete-account-btn"
              disabled={!canConfirm || busy}
              onClick={() => void handleConfirmDelete()}
              className="flex-1"
            >
              {busy ? 'Menghapus Akun...' : 'Ya, Hapus Permanen'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
};
