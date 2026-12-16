import { Request, Response } from 'express';
import { Ad } from '../../models/Ad.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

const isHttps = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//i.test(u);

/**
 * The ads the app may show now (ET-085): active, inside their dates, for one placement, in the admin's order.
 * Public, like the venue list: guests see the home screen too. Only safe fields leave the server, and a link that is
 * not https is dropped, so a bad entry can never make the app open anything else.
 */
export const listActiveAds = asyncHandler(async (req: Request, res: Response) => {
  const position = typeof req.query.position === 'string' && req.query.position.length <= 40 ? req.query.position : 'home_hero';
  const now = new Date();
  const ads = await Ad.find({ isActive: true, position, startDate: { $lte: now }, endDate: { $gte: now } })
    .sort({ displayOrder: 1, createdAt: -1 })
    .limit(10)
    .select('title imageUrl targetType targetId targetUrl')
    .lean();

  const safe = ads
    .filter((a) => isHttps(a.imageUrl))
    .map((a) => ({
      adId: String(a._id),
      title: a.title,
      imageUrl: a.imageUrl,
      targetType: a.targetType,
      targetId: a.targetId ? String(a.targetId) : undefined,
      targetUrl: a.targetType === 'external_link' && isHttps(a.targetUrl) ? a.targetUrl : undefined,
    }))
    // An ad that points nowhere is just a picture: keep it only if its target is usable.
    .filter((a) => (a.targetType === 'external_link' ? !!a.targetUrl : !!a.targetId));

  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(new ApiResponse(200, { ads: safe }));
});
