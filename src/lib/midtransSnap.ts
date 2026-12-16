declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

export interface MidtransCheckoutResult {
  settled: boolean;
  pending: boolean;
  error?: string;
}

const SNAP_SCRIPT_ID = 'timu-midtrans-snap-script';

export async function loadMidtransSnap(clientKey: string, isSandbox: boolean): Promise<boolean> {
  if (typeof window === 'undefined' || !clientKey) {
    return false;
  }

  const configuredSnapUrl = (import.meta.env.VITE_MIDTRANS_SNAP_JS_URL || '').trim();
  const desiredSrc = configuredSnapUrl
    ? configuredSnapUrl
    : isSandbox
    ? 'https://app.sandbox.midtrans.com/snap/snap.js'
    : 'https://app.midtrans.com/snap/snap.js';

  const existing = document.getElementById(SNAP_SCRIPT_ID) as HTMLScriptElement | null;
  if (
    existing &&
    existing.src === desiredSrc &&
    existing.getAttribute('data-client-key') === clientKey &&
    typeof window.snap?.pay === 'function'
  ) {
    return true;
  }

  if (existing) {
    existing.remove();
  }

  return new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.id = SNAP_SCRIPT_ID;
    script.src = desiredSrc;
    script.setAttribute('data-client-key', clientKey);
    script.async = true;

    const timer = window.setTimeout(() => {
      resolve(typeof window.snap?.pay === 'function');
    }, 8000);

    script.onload = () => {
      window.clearTimeout(timer);
      resolve(typeof window.snap?.pay === 'function');
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };

    document.head.appendChild(script);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function runMidtransCheckout(params: {
  snapToken?: string;
  redirectUrl?: string;
  orderId?: string;
  clientKey?: string;
  isSandbox: boolean;
  pollStatus: (orderId: string) => Promise<{ status: string } | null>;
}): Promise<MidtransCheckoutResult> {
  const { snapToken, redirectUrl, orderId, clientKey, isSandbox, pollStatus } = params;

  const waitForSettlement = async (oid?: string): Promise<MidtransCheckoutResult> => {
    if (!oid) {
      return { settled: false, pending: true };
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const statusRes = await pollStatus(oid);
      const st = statusRes?.status?.toLowerCase();
      if (st === 'settled') {
        return { settled: true, pending: false };
      }
      if (st === 'failed' || st === 'expired' || st === 'cancelled') {
        return {
          settled: false,
          pending: false,
          error: 'Pembayaran dibatalkan atau kedaluwarsa.',
        };
      }
      if (attempt < 5) {
        await delay(1500);
      }
    }
    return { settled: false, pending: true };
  };

  if (snapToken && clientKey) {
    const loaded = await loadMidtransSnap(clientKey, isSandbox);
    if (loaded && window.snap?.pay) {
      return new Promise<MidtransCheckoutResult>((resolve) => {
        let resolved = false;
        const finish = (res: MidtransCheckoutResult) => {
          if (!resolved) {
            resolved = true;
            resolve(res);
          }
        };

        window.snap!.pay(snapToken, {
          onSuccess: () => {
            void waitForSettlement(orderId).then(finish);
          },
          onPending: () => {
            if (!orderId) {
              finish({ settled: false, pending: true });
              return;
            }
            void pollStatus(orderId).then((res) => {
              if (res?.status?.toLowerCase() === 'settled') {
                finish({ settled: true, pending: false });
              } else {
                finish({ settled: false, pending: true });
              }
            });
          },
          onError: () => {
            finish({
              settled: false,
              pending: false,
              error: 'Pembayaran Midtrans gagal diproses.',
            });
          },
          onClose: () => {
            if (!orderId) {
              finish({
                settled: false,
                pending: false,
                error: 'Jendela pembayaran ditutup sebelum transaksi selesai.',
              });
              return;
            }
            void pollStatus(orderId).then((res) => {
              if (res?.status?.toLowerCase() === 'settled') {
                finish({ settled: true, pending: false });
              } else {
                finish({
                  settled: false,
                  pending: false,
                  error: 'Jendela pembayaran ditutup sebelum transaksi selesai.',
                });
              }
            });
          },
        });
      });
    }
  }

  if (redirectUrl && typeof window !== 'undefined') {
    window.open(redirectUrl, '_blank', 'noopener,noreferrer');
    return { settled: false, pending: true };
  }

  return { settled: false, pending: true };
}
