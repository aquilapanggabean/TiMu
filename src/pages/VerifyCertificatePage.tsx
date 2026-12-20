import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileMagnifyingGlass, MagnifyingGlass, ShieldCheck } from '@phosphor-icons/react';
import { localWorkspaceEngine } from '../lib/localWorkspaceEngine';
import { CertificateCard } from '../components/CertificateCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateBlocks';
import { useWorkspace } from '../context/WorkspaceContext';
import type { VerifiableCertificate } from '../types/timu';

export const VerifyCertificatePage: React.FC = () => {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { dict, profile } = useWorkspace();

  const [lookupInput, setLookupInput] = useState(code);
  const [certificate, setCertificate] = useState<VerifiableCertificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const fetchCertificate = useCallback(
    async (targetCode: string) => {
      const cleaned = targetCode.trim().toUpperCase();
      if (!cleaned) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      setNotFound(false);

      try {
        const res = await fetch(`/api/certificates/${encodeURIComponent(cleaned)}`);
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const rawText = await res.text();
        if (
          res.ok &&
          contentType.includes('application/json') &&
          rawText.trim() &&
          !rawText.trim().startsWith('<')
        ) {
          const data = JSON.parse(rawText);
          if (data?.certificate) {
            setCertificate(data.certificate);
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fall through to local registry
      }

      const localCert = localWorkspaceEngine.findCertificateByCode(
        profile?.id || 'demo_default',
        cleaned
      );
      if (localCert) {
        setCertificate(localCert);
        setLoading(false);
        return;
      }

      setCertificate(null);
      setNotFound(true);
      setLoading(false);
    },
    [profile?.id]
  );

  useEffect(() => {
    setLookupInput(code);
    void fetchCertificate(code);
  }, [code, fetchCertificate]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().toUpperCase();
    if (cleaned) {
      navigate(`/verify/${encodeURIComponent(cleaned)}`);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="no-print border-b border-line bg-surface safe-top">
        <div className="mx-auto flex h-16 max-w-[960px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Beranda TiMu</span>
          </Link>
          <span className="font-display text-sm sm:text-base font-extrabold text-ink">
            Registri Sertifikat Publik
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] px-4 py-8 sm:px-6 space-y-6">
        <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="type-h1 text-ink">{dict.certificate.pageTitle}</h1>
            <p className="mt-1 text-sm text-muted">
              Verifikasi publik untuk proyek selesai lewat Rekening Bersama Escrow TiMu (PJP
              berizin Bank Indonesia). Tanpa perlu login.
            </p>
          </div>

          <form onSubmit={handleLookup} className="flex items-center gap-2">
            <label htmlFor="verify-search" className="sr-only">
              Kode Verifikasi Sertifikat
            </label>
            <input
              id="verify-search"
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="TIMU-2026-A84K2P"
              className="min-h-[44px] w-48 rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 tabular-nums text-sm text-ink"
            />
            <button
              type="submit"
              aria-label="Verifikasi kode sertifikat"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-brand px-4 text-sm font-semibold text-brand-fg hover:bg-brand-hover"
            >
              <MagnifyingGlass className="h-4 w-4" aria-hidden="true" />
              Verifikasi
            </button>
          </form>
        </div>

        {loading && <LoadingSkeleton label="Memverifikasi catatan sertifikat..." variant="list" />}

        {!loading && error && (
          <ErrorState
            title="Verifikasi sementara tidak tersedia"
            message={error}
            onRetry={() => void fetchCertificate(code)}
          />
        )}

        {!loading && !error && notFound && (
          <EmptyState
            icon={<FileMagnifyingGlass className="h-6 w-6" aria-hidden="true" />}
            title="Kode sertifikat tidak ditemukan"
            description={`Tidak ada catatan penyelesaian TiMu dengan kode "${code.toUpperCase()}". Periksa kembali kode atau lihat contoh sertifikat terverifikasi.`}
            actionLabel="Lihat Contoh (TIMU-2026-A84K2P)"
            onAction={() => navigate('/verify/TIMU-2026-A84K2P')}
          />
        )}

        {!loading && !error && certificate && (
          <div className="space-y-4">
            <div className="no-print flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[#86EFAC] bg-status-success-bg px-4 py-3 text-sm font-semibold text-status-success-text">
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{dict.certificate.authenticBanner}</span>
            </div>
            <CertificateCard certificate={certificate} showActions />
          </div>
        )}
      </main>
    </div>
  );
};
