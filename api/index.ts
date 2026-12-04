import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleVercelApi } from '../server/vercelApiRouter';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  return handleVercelApi(req, res);
}
