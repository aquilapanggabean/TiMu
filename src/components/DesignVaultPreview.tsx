import React, { useEffect, useState } from 'react';
import { DownloadSimple, Lock, ShieldCheck } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button } from './ui/button';

interface DesignVaultPreviewProps {
  contractId: string;
  escrowStatus: string;
}

export const DesignVaultPreview: React.FC<DesignVaultPreviewProps> = ({
  contractId,
  escrowStatus,
}) => {
  const { getDeliverableVaultPreview, getDeliverableVaultDownload } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [hasMasterFile, setHasMasterFile] = useState(false);
  const [masterUnlocked, setMasterUnlocked] = useState(false);
  const [isWatermarked, setIsWatermarked] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void getDeliverableVaultPreview(contractId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setPreviewUrl(res.previewUrl || null);
        setHasMasterFile(Boolean(res.hasMasterFile));
        setMasterUnlocked(Boolean(res.masterUnlocked));
        setIsWatermarked(Boolean(res.isWatermarked));
      }
    });
    return () => {
      active = false;
    };
  }, [contractId, escrowStatus, getDeliverableVaultPreview]);

  if (loading || (!previewUrl && !hasMasterFile)) {
    return null;
  }

  const handleDownloadMaster = async () => {
    setDownloading(true);
    setErrMsg(null);
    const res = await getDeliverableVaultDownload(contractId);
    setDownloading(false);
    if (res.ok && res.downloadUrl) {
      window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
    } else {
      setErrMsg(res.error || 'File master belum dapat diunduh.');
    }
  };

  return (
    <div className="rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          {masterUnlocked ? (
            <ShieldCheck className="h-4 w-4 text-emerald-accent" weight="bold" aria-hidden="true" />
          ) : (
            <Lock className="h-4 w-4 text-muted" weight="bold" aria-hidden="true" />
          )}
          <span>
            {masterUnlocked
              ? 'Design Vault · File Master HD Terbuka'
              : 'Design Vault · Pratinjau Ber-Watermark'}
          </span>
        </div>

        {hasMasterFile && masterUnlocked && (
          <Button
            type="button"
            variant="brand"
            size="sm"
            disabled={downloading}
            onClick={() => void handleDownloadMaster()}
          >
            <DownloadSimple className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>{downloading ? 'Menyiapkan...' : 'Unduh File Master HD'}</span>
          </Button>
        )}
      </div>

      {previewUrl && (
        <div
          className="relative overflow-hidden rounded-[var(--radius-sm)] border border-line-subtle bg-surface select-none"
          onContextMenu={(e) => {
            if (!masterUnlocked) e.preventDefault();
          }}
        >
          <img
            src={previewUrl}
            alt="Pratinjau hasil desain ber-watermark TiMu"
            draggable={false}
            className="max-h-[380px] w-full object-contain bg-subtle/40"
          />
        </div>
      )}

      {!masterUnlocked && (
        <p className="text-xs text-muted">
          {isWatermarked
            ? 'Gambar di atas beresolusi pratinjau dengan watermark server. File master HD otomatis terbuka untuk diunduh setelah Anda menyetujui hasil & mencairkan dana Escrow.'
            : 'File master terkunci di Design Vault hingga dana Escrow dicairkan.'}
        </p>
      )}

      {errMsg && (
        <p role="alert" className="text-xs font-semibold text-status-error-text">
          {errMsg}
        </p>
      )}
    </div>
  );
};
