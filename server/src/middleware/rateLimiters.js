import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

function rateLimitHandler(_req, res) {
  return res.status(429).json({
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again shortly',
      fields: {}
    }
  });
}

export const generalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 5000 : 1200,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler
});

export const authEndpointLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 500 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler
});
