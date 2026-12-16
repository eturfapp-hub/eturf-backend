import { Request, Response } from 'express';
import { z } from 'zod';
import { PlatformConfig } from '../../models/PlatformConfig.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

const pointsSchema = z.object({
  enabled: z.boolean(),
  takaPerPoint: z.number().int().min(1).max(1000),
  maxPercentPerBooking: z.number().min(0).max(100),
});

const phoneSchema = z.string().trim().regex(/^(\+?88)?01[3-9]\d{8}$/, 'Enter a Bangladesh mobile number such as 01712345678').or(z.literal(''));
const paymentSchema = z.object({
  bkashNumber: phoneSchema,
  nagadNumber: phoneSchema,
  instructions: z.string().trim().max(300).default(''),
  reviewHours: z.number().int().min(1).max(168).default(24),
});
const paymentView = (c: Awaited<ReturnType<typeof PlatformConfig.findOne>>) => ({
  bkashNumber: c?.paymentBkashNumber ?? '',
  nagadNumber: c?.paymentNagadNumber ?? '',
  instructions: c?.paymentInstructions ?? '',
  reviewHours: c?.paymentReviewHours ?? 24,
});

const view = (c: Awaited<ReturnType<typeof PlatformConfig.findOne>>) => ({
  enabled: c?.pointsRedemptionEnabled ?? false,
  takaPerPoint: c?.pointsTakaValue ?? 1,
  maxPercentPerBooking: c?.pointsMaxPercentPerBooking ?? 20,
});

/** The rules for spending points on bookings (ET-084). */
export const getPointsRedemptionRules = asyncHandler(async (_req: Request, res: Response) => {
  res.json(new ApiResponse(200, { rules: view(await PlatformConfig.findOne()) }));
});

/**
 * Turns spending points on or off and sets what a point is worth. The discount is paid from the platform's commission,
 * so it can never exceed it whatever is set here; this only sets the value and the percent cap.
 */
export const setPointsRedemptionRules = asyncHandler(async (req: Request, res: Response) => {
  const body = pointsSchema.parse(req.body);
  const config = await PlatformConfig.findOneAndUpdate(
    {},
    { $set: { pointsRedemptionEnabled: body.enabled, pointsTakaValue: body.takaPerPoint, pointsMaxPercentPerBooking: body.maxPercentPerBooking } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true }
  );
  res.json(new ApiResponse(200, { rules: view(config) }, 'Points rules saved'));
});

/** Where players send their online payment, and how long an admin has to check one. */
export const getPaymentSettings = asyncHandler(async (_req: Request, res: Response) => {
  res.json(new ApiResponse(200, { settings: paymentView(await PlatformConfig.findOne()) }));
});

/** A method with no number is not offered to players, so leaving both empty switches online booking off. */
export const setPaymentSettings = asyncHandler(async (req: Request, res: Response) => {
  const body = paymentSchema.parse(req.body);
  const config = await PlatformConfig.findOneAndUpdate(
    {},
    { $set: { paymentBkashNumber: body.bkashNumber, paymentNagadNumber: body.nagadNumber, paymentInstructions: body.instructions, paymentReviewHours: body.reviewHours } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true }
  );
  res.json(new ApiResponse(200, { settings: paymentView(config) }, 'Payment settings saved'));
});
