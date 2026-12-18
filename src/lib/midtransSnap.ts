export interface MidtransCheckoutResult {
  settled: boolean;
  pending: boolean;
  error?: string;
}

interface MidtransSnapCallbacks {
  onSuccess?: (result: unknown) => void;
  onPending?: (result: unknown) => void;
  onError?: (result: unknown) => void;
  onClose?: () => void;
}

interface MidtransSnapGlobal {
  pay: (snapToken: string, callbacks?: MidtransSnapCallbacks) => void;
}

declare global {
  interface Window {
    snap?: MidtransSnapGlobal;
  }
}

let snapLoadPromise: Promise<MidtransSnapGlobal> | null = null;
let loadedSnapKey = '';

/**
 * Warms up Midtrans Snap JS in the background before the user clicks Pay,
 * eliminating cold script download latency during checkout.
 */
export function preloadMidtransSnapScript(clientKey?: string, isSandbox = true): void {
  if (!clientKey || typeof window === 'undefined' || typeof document === 'undefined') return;
  void loadMidtransSnapScript(clientKey, isSandbox).catch(() => {
    // Silent warm-up failure; actual checkout will surface any actionable error
  });
}

function loadMidtransSnapScript(
  clientKey: string,
  isSandbox: boolean
): Promise<MidtransSnapGlobal> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Midtrans Snap hanya dapat dijalankan di browser.'));
  }

  const scriptSrc = isSandbox
    ? 'https://app.sandbox.midtrans.com/snap/snap.js'
    : 'https://app.midtrans.com/snap/snap.js';
  const cacheKey = `${scriptSrc}::${clientKey}`;

  if (window.snap && loadedSnapKey === cacheKey) {
    return Promise.resolve(window.snap);
  }
  if (snapLoadPromise && loadedSnapKey === cacheKey) {
    return snapLoadPromise;
  }

  loadedSnapKey = cacheKey;
  snapLoadPromise = new Promise<MidtransSnapGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-timu-midtrans-snap]');
    if (existing) {
      if (existing.src === scriptSrc && existing.getAttribute('data-client-key') === clientKey && window.snap) {
        resolve(window.snap);
        return;
      }
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = scriptSrc;
    script.async = true;
    script.setAttribute('data-client-key', clientKey);
    script.setAttribute('data-timu-midtrans-snap', 'true');

    const timeoutId = window.setTimeout(() => {
      snapLoadPromise = null;
      reject(new Error('Waktu muat Midtrans Snap habis. Periksa koneksi internet Anda.'));
    }, 15000);

    script.onload = () => {
      window.clearTimeout(timeoutId);
      if (window.snap) {
        resolve(window.snap);
      } else {
        snapLoadPromise = null;
        reject(new Error('Midtrans Snap gagal diinisialisasi.'));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timeoutId);
      snapLoadPromise = null;
      reject(new Error('Gagal memuat skrip Midtrans Snap. Pastikan tidak diblokir ad-blocker.'));
    };

    document.head.appendChild(script);
  });

  return snapLoadPromise;
}

async function pollPaymentSettlement(
  orderId: string | undefined,
  pollStatus: (orderId: string) => Promise<{ status: string } | null>,
  maxAttempts: number,
  intervalMs: number
): Promise<MidtransCheckoutResult> {
  if (!orderId) {
    return { settled: false, pending: true };
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const statusRes = await pollStatus(orderId);
      const st = statusRes?.status?.toLowerCase();
      if (st === 'settled' || st === 'captured') {
        return { settled: true, pending: false };
      }
      if (st === 'failed' || st === 'expired' || st === 'cancelled') {
        return {
          settled: false,
          pending: false,
          error: 'Pembayaran Midtrans dibatalkan atau kedaluwarsa.',
        };
      }
    } catch {
      // retry until attempts exhausted
    }
    if (attempt < maxAttempts - 1) {
      const delayMs = attempt === 0 ? Math.min(600, intervalMs) : attempt === 1 ? Math.min(900, intervalMs) : intervalMs;
      await new Promise((r) => window.setTimeout(r, delayMs));
    }
  }

  return { settled: false, pending: true };
}

function isAllowedMidtransRedirect(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'app.sandbox.midtrans.com' || parsed.hostname === 'app.midtrans.com')
    );
  } catch {
    return false;
  }
}

/**
 * Opens the real Midtrans Snap popup (Sandbox or Production) and reconciles settlement
 * with `/api/payments/:orderId/status` (which verifies live status with Midtrans Core API).
 */
export async function runMidtransCheckout(params: {
  snapToken?: string;
  redirectUrl?: string;
  orderId?: string;
  clientKey?: string;
  isSandbox: boolean;
  pollStatus: (orderId: string) => Promise<{ status: string } | null>;
}): Promise<MidtransCheckoutResult> {
  const { snapToken, redirectUrl, orderId, clientKey, isSandbox, pollStatus } = params;

  if (snapToken && clientKey) {
    try {
      const snap = await loadMidtransSnapScript(clientKey, isSandbox);
      // Ensure any recently-closed Radix Dialog has not left body pointer-events locked
      if (document.body?.style?.pointerEvents === 'none') {
        document.body.style.pointerEvents = '';
      }

      const snapOutcome = await new Promise<'success' | 'pending' | 'error' | 'closed' | 'fallback'>((resolve) => {
        let settled = false;
        let mountWatchdogId: number | undefined;
        let domPollId: number | undefined;

        const finish = (outcome: 'success' | 'pending' | 'error' | 'closed' | 'fallback') => {
          if (settled) return;
          settled = true;
          if (mountWatchdogId !== undefined) window.clearTimeout(mountWatchdogId);
          if (domPollId !== undefined) window.clearInterval(domPollId);
          resolve(outcome);
        };

        const hasSnapDom = () =>
          Boolean(document.querySelector('iframe[src*="midtrans"], #snap-midtrans'));

        domPollId = window.setInterval(() => {
          if (hasSnapDom()) {
            if (mountWatchdogId !== undefined) {
              window.clearTimeout(mountWatchdogId);
              mountWatchdogId = undefined;
            }
            if (domPollId !== undefined) {
              window.clearInterval(domPollId);
              domPollId = undefined;
            }
          }
        }, 250);

        mountWatchdogId = window.setTimeout(() => {
          if (!hasSnapDom()) {
            finish('fallback');
          }
        }, 5000);

        try {
          snap.pay(snapToken, {
            onSuccess: () => finish('success'),
            onPending: () => finish('pending'),
            onError: () => finish('error'),
            onClose: () => finish('closed'),
          });
        } catch {
          finish('error');
        }
      });

      if (snapOutcome === 'fallback') {
        if (redirectUrl && isAllowedMidtransRedirect(redirectUrl)) {
          window.open(redirectUrl, '_blank', 'noopener,noreferrer');
          return {
            settled: false,
            pending: true,
            error: 'Jendela popup pembayaran tidak merespons dan dialihkan ke tab baru Midtrans.',
          };
        }
        return {
          settled: false,
          pending: false,
          error: 'Popup Midtrans Snap tidak merespons dalam 6 detik. Pastikan pop-up dan skrip tidak diblokir.',
        };
      }

      if (snapOutcome === 'error') {
        return {
          settled: false,
          pending: false,
          error: 'Pembayaran Midtrans gagal diproses. Silakan coba kembali.',
        };
      }

      if (snapOutcome === 'success') {
        return pollPaymentSettlement(orderId, pollStatus, 10, 1500);
      }

      if (snapOutcome === 'pending') {
        const pendingRes = await pollPaymentSettlement(orderId, pollStatus, 2, 1000);
        if (pendingRes.settled || pendingRes.error) {
          return pendingRes;
        }
        return {
          settled: false,
          pending: true,
          error: isSandbox
            ? 'Pembayaran Midtrans masih menunggu penyelesaian (selesaikan melalui Midtrans Sandbox Simulator lalu muat ulang).'
            : 'Pembayaran Midtrans masih menunggu konfirmasi.',
        };
      }

      // User closed Snap popup — check once in case payment already went through
      const closedCheck = await pollPaymentSettlement(orderId, pollStatus, 1, 0);
      if (closedCheck.settled) {
        return closedCheck;
      }
      return {
        settled: false,
        pending: false,
        error: 'Jendela pembayaran Midtrans ditutup sebelum pembayaran selesai.',
      };
    } catch (err) {
      if (redirectUrl && isAllowedMidtransRedirect(redirectUrl)) {
        window.open(redirectUrl, '_blank', 'noopener,noreferrer');
        return { settled: false, pending: true };
      }
      return {
        settled: false,
        pending: false,
        error: err instanceof Error ? err.message : 'Gagal membuka jendela Midtrans Snap.',
      };
    }
  }

  if (redirectUrl && isAllowedMidtransRedirect(redirectUrl)) {
    window.open(redirectUrl, '_blank', 'noopener,noreferrer');
    return { settled: false, pending: true };
  }

  return pollPaymentSettlement(orderId, pollStatus, 3, 1000);
}
