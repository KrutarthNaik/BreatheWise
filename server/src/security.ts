import type { NextFunction, Request, Response } from 'express';
import cors from 'cors';

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 30;
const MAX_TRACKED_IPS = 5000;

export function parseAllowedOrigins(raw?: string): string[] {
  if (typeof raw !== 'string') return [];
  const cleaned = raw.trim();
  if (!cleaned || cleaned === '*') return [];
  return cleaned
    .split(',')
    .map((entry) =>
      entry
        .trim()
        .replace(/^['"]+|['"]+$/g, '')
        .replace(/\/+$/, '')
        .toLowerCase()
    )
    .filter((entry) => entry.startsWith('http://') || entry.startsWith('https://'));
}

export function createCorsMiddleware(rawAllowedOrigins?: string) {
  const allowedOrigins = parseAllowedOrigins(rawAllowedOrigins);
  const allowSet = new Set(allowedOrigins);

  const corsHandler = cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowSet.size === 0) {
        callback(null, true);
        return;
      }
      const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
      if (allowSet.has(normalized)) {
        callback(null, true);
      } else {
        callback(new Error('ORIGIN_NOT_ALLOWED'));
      }
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
    credentials: false,
    maxAge: 600,
    optionsSuccessStatus: 204,
  });

  return (req: Request, res: Response, next: NextFunction) => {
    corsHandler(req, res, (err: unknown) => {
      if (err instanceof Error && err.message === 'ORIGIN_NOT_ALLOWED') {
        return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      }
      return next(err);
    });
  };
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export interface ManagedRateLimiter {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  reset: () => void;
  checkIp: (ip: string, now?: number) => boolean;
}

const activeLimiters: ManagedRateLimiter[] = [];

export function createRateLimiter(options?: {
  windowMs?: number;
  maxRequests?: number;
  maxTrackedIps?: number;
}): ManagedRateLimiter {
  const windowMs = options?.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const maxRequests = options?.maxRequests ?? MAX_REQUESTS_PER_WINDOW;
  const maxTrackedIps = options?.maxTrackedIps ?? MAX_TRACKED_IPS;
  const rateMap = new Map<string, number[]>();

  const sweepIfNeeded = (now: number) => {
    if (rateMap.size < maxTrackedIps) return;
    for (const [key, timestamps] of rateMap.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        rateMap.delete(key);
      } else {
        rateMap.set(key, valid);
      }
    }
    while (rateMap.size >= maxTrackedIps) {
      const oldestKey = rateMap.keys().next().value;
      if (!oldestKey) break;
      rateMap.delete(oldestKey);
    }
  };

  const checkIp = (ip: string, now: number = Date.now()): boolean => {
    const existing = rateMap.get(ip) || [];
    const valid = existing.filter((t) => now - t < windowMs);
    if (valid.length >= maxRequests) {
      rateMap.set(ip, valid);
      return false;
    }
    if (!rateMap.has(ip)) {
      sweepIfNeeded(now);
    }
    valid.push(now);
    rateMap.set(ip, valid);
    return true;
  };

  const middleware = (req: Request, res: Response, next: NextFunction) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown-client';
    const now = Date.now();
    const existing = rateMap.get(clientIp) || [];
    const valid = existing.filter((t) => now - t < windowMs);

    res.setHeader('RateLimit-Limit', String(maxRequests));
    if (valid.length >= maxRequests) {
      const oldest = valid[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait a minute before sending another request.',
      });
    }

    checkIp(clientIp, now);
    const remaining = Math.max(0, maxRequests - (rateMap.get(clientIp)?.length ?? 0));
    res.setHeader('RateLimit-Remaining', String(remaining));
    return next();
  };

  const limiter: ManagedRateLimiter = {
    middleware,
    reset: () => rateMap.clear(),
    checkIp,
  };
  activeLimiters.push(limiter);
  return limiter;
}

export const apiRateLimiter = createRateLimiter();

export function resetAllRateLimitersForTests(): void {
  for (const limiter of activeLimiters) {
    limiter.reset();
  }
}

export function sanitizeCityName(raw: unknown, fallback = 'Delhi NCR'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 80) : fallback;
}

const HOME_TYPES = new Set(['apartment', 'independent_house', 'floor_builder']);
const COMMUTE_MODES = new Set([
  'two_wheeler',
  'walking_cycling',
  'open_auto',
  'metro_bus',
  'car_cab',
  'wfh',
]);
const COMMUTE_TIMINGS = new Set([
  'early_morning',
  'morning',
  'midday',
  'evening',
  'night',
  'flexible',
]);
const COOKING_FUELS = new Set(['lpg', 'induction', 'biomass_chulha', 'kerosene']);
const VENTILATION_HABITS = new Set([
  'windows_open_always',
  'windows_morning',
  'windows_afternoon',
  'windows_closed',
]);

export function sanitizeHouseholdForPrompt(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const src = raw as Record<string, unknown>;
  const safe: Record<string, unknown> = {};

  if (typeof src.homeType === 'string' && HOME_TYPES.has(src.homeType)) {
    safe.homeType = src.homeType;
  }
  if (typeof src.adults === 'number' && Number.isFinite(src.adults)) {
    safe.adults = Math.min(20, Math.max(1, Math.round(src.adults)));
  }
  if (typeof src.hasChildren === 'boolean') safe.hasChildren = src.hasChildren;
  if (typeof src.hasElderly === 'boolean') safe.hasElderly = src.hasElderly;
  if (typeof src.hasAsthmaOrRespiratory === 'boolean') {
    safe.hasAsthmaOrRespiratory = src.hasAsthmaOrRespiratory;
  }
  if (typeof src.hasPets === 'boolean') safe.hasPets = src.hasPets;
  if (typeof src.commuteMode === 'string' && COMMUTE_MODES.has(src.commuteMode)) {
    safe.commuteMode = src.commuteMode;
  }
  if (typeof src.commuteDurationMinutes === 'number' && Number.isFinite(src.commuteDurationMinutes)) {
    safe.commuteDurationMinutes = Math.min(240, Math.max(0, Math.round(src.commuteDurationMinutes)));
  }
  if (typeof src.commuteTiming === 'string' && COMMUTE_TIMINGS.has(src.commuteTiming)) {
    safe.commuteTiming = src.commuteTiming;
  }
  if (typeof src.cookingFuel === 'string' && COOKING_FUELS.has(src.cookingFuel)) {
    safe.cookingFuel = src.cookingFuel;
  }
  if (typeof src.hasKitchenExhaust === 'boolean') safe.hasKitchenExhaust = src.hasKitchenExhaust;
  if (typeof src.ventilationHabit === 'string' && VENTILATION_HABITS.has(src.ventilationHabit)) {
    safe.ventilationHabit = src.ventilationHabit;
  }
  if (typeof src.hasAirPurifier === 'boolean') safe.hasAirPurifier = src.hasAirPurifier;
  if (typeof src.purifierCount === 'number' && Number.isFinite(src.purifierCount)) {
    safe.purifierCount = Math.min(20, Math.max(0, Math.round(src.purifierCount)));
  }
  if (typeof src.hasHEPAFilter === 'boolean') safe.hasHEPAFilter = src.hasHEPAFilter;
  if (typeof src.hasN95Masks === 'boolean') safe.hasN95Masks = src.hasN95Masks;
  if (
    typeof src.roomSizeSqft === 'number' &&
    Number.isFinite(src.roomSizeSqft) &&
    src.roomSizeSqft >= 50 &&
    src.roomSizeSqft <= 10000
  ) {
    safe.roomSizeSqft = Math.round(src.roomSizeSqft);
  }
  if (typeof src.hasIncenseBurning === 'boolean') safe.hasIncenseBurning = src.hasIncenseBurning;
  if (typeof src.hasIndoorSmoking === 'boolean') safe.hasIndoorSmoking = src.hasIndoorSmoking;

  return safe;
}
