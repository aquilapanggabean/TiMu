export interface MidtransCheckoutResult {
  settled: boolean;
  pending: boolean;
  error?: string;
}

/**
 * In-app Escrow Dummy checkout handler.
 * External redirects (e.g. simulator.sandbox.midtrans.com / snap.js external popups)
 * are intentionally disabled so all Escrow & Token payments remain inside TiMu.
 */
export async function runMidtransCheckout(params: {
  snapToken?: string;
  redirectUrl?: string;
  orderId?: string;
  clientKey?: string;
  isSandbox: boolean;
  pollStatus: (orderId: string) => Promise<{ status: string } | null>;
}): Promise<MidtransCheckoutResult> {
  const { orderId, pollStatus } = params;

  if (orderId) {
    try {
      const statusRes = await pollStatus(orderId);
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
    } catch {
      // Fall through cleanly to local dummy settlement
    }
  }

  return { settled: true, pending: false };
}
