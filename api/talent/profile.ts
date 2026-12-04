import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  computeProfileCompleteness,
  getTierFromExp,
  isSafeExternalUrl,
  PROFILE_COMPLETION_EXP_REWARD,
} from '../../src/lib/domain';
import { getWorkspace, resolveSessionKey } from '../_store';

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  educationDetail: z.string().trim().min(3).max(200),
  experienceSummary: z.string().trim().max(500),
  bootcampHistory: z.string().trim().max(240),
  portfolioUrl: z.string().trim().max(300).refine(isSafeExternalUrl, 'Invalid URL'),
  linkedinUrl: z.string().trim().max(300).refine(isSafeExternalUrl, 'Invalid URL'),
  city: z.string().trim().min(2).max(80),
  timezone: z.string().trim().min(3).max(32),
  careerField: z.string().trim().min(2).max(100).optional(),
  topSkills: z.array(z.string().trim().min(1).max(60)).min(1).max(6).optional(),
  interests: z.array(z.string().trim().min(1).max(60)).min(1).max(8).optional(),
});

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
  }

  ws.profile.fullName = parsed.data.fullName;
  ws.profile.city = parsed.data.city;
  ws.profile.timezone = parsed.data.timezone;
  Object.assign(ws.talentProfile, {
    educationDetail: parsed.data.educationDetail,
    experienceSummary: parsed.data.experienceSummary,
    bootcampHistory: parsed.data.bootcampHistory,
    portfolioUrl: parsed.data.portfolioUrl,
    linkedinUrl: parsed.data.linkedinUrl,
    city: parsed.data.city,
    timezone: parsed.data.timezone,
    ...(parsed.data.careerField ? { careerField: parsed.data.careerField } : {}),
    ...(parsed.data.topSkills ? { topSkills: Array.from(new Set(parsed.data.topSkills)) } : {}),
    ...(parsed.data.interests ? { interests: Array.from(new Set(parsed.data.interests)) } : {}),
  });

  let expAwarded = 0;
  if (
    !ws.talentProfile.profileCompletionExpAwarded &&
    computeProfileCompleteness(ws.talentProfile, ws.profile.fullName)
  ) {
    ws.talentProfile.expPoints += PROFILE_COMPLETION_EXP_REWARD;
    ws.talentProfile.tierLevel = getTierFromExp(ws.talentProfile.expPoints).level;
    ws.talentProfile.profileCompletionExpAwarded = true;
    expAwarded = PROFILE_COMPLETION_EXP_REWARD;
  }

  return res.json({ profile: ws.profile, talentProfile: ws.talentProfile, expAwarded });
}
