import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CheckCircle,
  CircleNotch,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';

export interface HumanVerificationPayload {
  captchaToken?: string;
  challengeId?: string;
  challengeNonce?: string;
  challengeIssuedAtMs?: number;
  challengeExpiresAtMs?: number;
  challengeSignature?: string;
  powNonce?: string;
  website?: string;
}

interface ServerChallenge {
  mode: 'turnstile' | 'pow_interactive';
  challengeId: string;
  nonce: string;
  difficulty: number;
  issuedAtMs: number;
  expiresAtMs: number;
  signature: string;
  turnstileSiteKey?: string;
  googleClientId?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          language?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId: string) => void;
    };
  }
}

function hasLeadingZeroBits(bytes: Uint8Array, difficulty: number): boolean {
  const fullBytes = Math.floor(difficulty / 8);
  const remBits = difficulty % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (bytes[i] !== 0) return false;
  }
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((bytes[fullBytes] & mask) !== 0) return false;
  }
  return true;
}

async function solvePowChallenge(
  challengeId: string,
  nonce: string,
  difficulty: number,
  signal: { cancelled: boolean }
): Promise<string | null> {
  const encoder = new TextEncoder();
  const prefix = `${challengeId}:${nonce}:`;
  let counter = 0;

  while (!signal.cancelled && counter < 2_000_000) {
    const batchEnd = counter + 400;
    for (; counter < batchEnd; counter++) {
      const candidate = String(counter);
      const data = encoder.encode(prefix + candidate);
      const digest = await crypto.subtle.digest('SHA-256', data);
      if (hasLeadingZeroBits(new Uint8Array(digest), difficulty)) {
        return candidate;
      }
    }
    // Yield to browser event loop so the UI stays smooth
    await new Promise((r) => window.setTimeout(r, 0));
  }
  return null;
}

let turnstileScriptPromise: Promise<void> | null = null;
function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-timu-turnstile]');
    if (existing && window.turnstile) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-timu-turnstile', 'true');
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Gagal memuat Cloudflare Turnstile.'));
    };
    document.head.appendChild(script);
  });
  return turnstileScriptPromise;
}

interface HumanVerificationBoxProps {
  resetNonce: number;
  onChange: (payload: HumanVerificationPayload | null) => void;
  onChallengeMeta?: (meta: { googleClientId?: string }) => void;
}

export const HumanVerificationBox: React.FC<HumanVerificationBoxProps> = ({
  resetNonce,
  onChange,
  onChallengeMeta,
}) => {
  const [challenge, setChallenge] = useState<ServerChallenge | null>(null);
  const [status, setStatus] = useState<'loading' | 'idle' | 'verifying' | 'verified' | 'error'>(
    'loading'
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [useTurnstile, setUseTurnstile] = useState(false);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const cancelSignalRef = useRef<{ cancelled: boolean }>({ cancelled: false });

  const envSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();

  const fetchFreshChallenge = useCallback(async () => {
    cancelSignalRef.current.cancelled = true;
    cancelSignalRef.current = { cancelled: false };
    onChange(null);
    setStatus('loading');
    setErrorText(null);

    try {
      const res = await fetch('/api/auth/challenge', { credentials: 'include' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !ct.includes('application/json')) {
        // Offline/dev fallback when Rust backend is not running
        setChallenge(null);
        setUseTurnstile(false);
        setStatus('idle');
        return;
      }
      const data = (await res.json()) as ServerChallenge;
      setChallenge(data);
      onChallengeMeta?.({ googleClientId: data.googleClientId });
      const siteKey = data.turnstileSiteKey || envSiteKey;
      setUseTurnstile(Boolean(siteKey && data.mode === 'turnstile'));
      setStatus('idle');
    } catch {
      setChallenge(null);
      setUseTurnstile(false);
      setStatus('idle');
    }
  }, [envSiteKey, onChange, onChallengeMeta]);

  useEffect(() => {
    void fetchFreshChallenge();
    return () => {
      cancelSignalRef.current.cancelled = true;
    };
  }, [fetchFreshChallenge, resetNonce]);

  // Mount Cloudflare Turnstile if configured (100% Free Tier)
  useEffect(() => {
    const siteKey = challenge?.turnstileSiteKey || envSiteKey;
    if (!useTurnstile || !siteKey || !turnstileContainerRef.current) return;

    let active = true;
    void loadTurnstileScript()
      .then(() => {
        if (!active || !window.turnstile || !turnstileContainerRef.current) return;
        if (turnstileWidgetIdRef.current) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // ignore
          }
        }
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          size: 'flexible',
          language: 'id',
          callback: (token: string) => {
            setStatus('verified');
            setErrorText(null);
            onChange({ captchaToken: token, website: honeypot });
          },
          'expired-callback': () => {
            setStatus('idle');
            onChange(null);
          },
          'error-callback': () => {
            // Fall back gracefully to interactive PoW if Turnstile script blocked
            setUseTurnstile(false);
            setStatus('idle');
          },
        });
      })
      .catch(() => {
        if (active) {
          setUseTurnstile(false);
          setStatus('idle');
        }
      });

    return () => {
      active = false;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [useTurnstile, challenge, envSiteKey, honeypot, onChange]);

  const handleInteractiveCheck = async () => {
    if (status === 'verifying' || status === 'verified') return;

    // If backend challenge didn't load (offline local demo), allow local check
    if (!challenge) {
      setStatus('verified');
      onChange({ website: honeypot });
      return;
    }

    setStatus('verifying');
    setErrorText(null);
    const signal = { cancelled: false };
    cancelSignalRef.current = signal;

    try {
      // Ensure minimum human feel + solve cryptographic Proof-of-Work
      const [powNonce] = await Promise.all([
        solvePowChallenge(challenge.challengeId, challenge.nonce, challenge.difficulty, signal),
        new Promise((r) => window.setTimeout(r, 450)),
      ]);

      if (signal.cancelled) return;
      if (!powNonce) {
        setStatus('error');
        setErrorText('Verifikasi gagal diselesaikan. Klik muat ulang.');
        return;
      }

      setStatus('verified');
      onChange({
        challengeId: challenge.challengeId,
        challengeNonce: challenge.nonce,
        challengeIssuedAtMs: challenge.issuedAtMs,
        challengeExpiresAtMs: challenge.expiresAtMs,
        challengeSignature: challenge.signature,
        powNonce,
        website: honeypot,
      });
    } catch {
      if (!signal.cancelled) {
        setStatus('error');
        setErrorText('Browser tidak mendukung verifikasi keamanan. Coba muat ulang.');
      }
    }
  };

  return (
    <div className="space-y-1.5">
      {/* Hidden Honeypot trap to catch automated DOM-filling agents */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-9999px',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          opacity: 0,
        }}
      >
        <label htmlFor="timu-hp-website">Website</label>
        <input
          id="timu-hp-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      {useTurnstile ? (
        <div
          ref={turnstileContainerRef}
          className="flex min-h-[65px] w-full items-center justify-center"
        />
      ) : (
        <div
          className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-3 transition-colors ${
            status === 'verified'
              ? 'border-emerald-accent/50 bg-emerald-soft/60'
              : status === 'error'
              ? 'border-status-error-text/40 bg-status-error-bg/50'
              : 'border-line-strong bg-canvas'
          }`}
        >
          <button
            type="button"
            data-testid="human-check-checkbox"
            disabled={status === 'loading' || status === 'verifying' || status === 'verified'}
            onClick={() => void handleInteractiveCheck()}
            className="flex flex-1 min-h-[36px] items-center gap-3 text-left focus-visible:outline-none"
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                status === 'verified'
                  ? 'border-emerald-accent bg-emerald-accent text-white'
                  : status === 'verifying' || status === 'loading'
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line-strong bg-surface hover:border-brand'
              }`}
            >
              {status === 'verified' ? (
                <CheckCircle className="h-4 w-4" weight="bold" aria-hidden="true" />
              ) : status === 'verifying' || status === 'loading' ? (
                <CircleNotch className="h-4 w-4 animate-spin" weight="bold" aria-hidden="true" />
              ) : null}
            </span>

            <span className="min-w-0">
              <span className="block text-sm font-bold text-ink leading-tight">
                {status === 'verified'
                  ? 'Terverifikasi · Saya bukan robot'
                  : status === 'verifying'
                  ? 'Memverifikasi keamanan perangkat...'
                  : status === 'loading'
                  ? 'Menyiapkan verifikasi...'
                  : 'Saya bukan robot'}
              </span>
              <span className="block text-[11px] text-caption mt-0.5">
                {status === 'verified'
                  ? 'Verifikasi anti-bot aktif & berlaku sekali pakai'
                  : 'Centang untuk mencegah pendaftaran otomatis & bot'}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <ShieldCheck
              className={`h-5 w-5 ${
                status === 'verified' ? 'text-emerald-accent' : 'text-brand'
              }`}
              weight="duotone"
              aria-hidden="true"
            />
            {(status === 'error' || status === 'verified') && (
              <button
                type="button"
                title="Muat ulang verifikasi"
                aria-label="Muat ulang verifikasi"
                onClick={() => void fetchFreshChallenge()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-caption hover:bg-subtle hover:text-ink"
              >
                <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {errorText && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-status-error-text">
          <WarningCircle className="h-3.5 w-3.5 shrink-0" weight="bold" aria-hidden="true" />
          <span>{errorText}</span>
        </p>
      )}
    </div>
  );
};
