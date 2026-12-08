import express, { NextFunction, Request, Response } from 'express';
import { geminiModelName, isGeminiConfigured } from './gemini.js';
import { chatRouter } from './routes/chat.js';
import { advisorRouter } from './routes/advisor.js';
import { assistantRouter } from './routes/assistant.js';
import {
  apiRateLimiter,
  createCorsMiddleware,
  parseAllowedOrigins,
  securityHeadersMiddleware,
} from './security.js';

export function createApp(options?: { allowedOrigins?: string }) {
  const instance = express();
  const corsOrigins =
    options?.allowedOrigins !== undefined ? options.allowedOrigins : process.env.ALLOWED_ORIGINS;

  instance.disable('x-powered-by');
  instance.set('trust proxy', 1);

  instance.use(securityHeadersMiddleware);
  instance.use(createCorsMiddleware(corsOrigins));
  instance.use(express.json({ limit: '256kb' }));

  // Return structured JSON for malformed JSON or oversized payloads
  instance.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const errObj = err as { type?: string; status?: number; statusCode?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
      return res.status(413).json({ error: 'Request payload exceeds the 256 KB limit.' });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    return next(err);
  });

  // Rate-limited API Routes
  instance.use('/api/chat', apiRateLimiter.middleware, chatRouter);
  instance.use('/api/advisor', apiRateLimiter.middleware, advisorRouter);
  instance.use('/api/assistant', apiRateLimiter.middleware, assistantRouter);

  // Health check endpoint
  instance.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'BreatheWise API Server',
      geminiConfigured: isGeminiConfigured,
      geminiModel: geminiModelName,
      timestamp: new Date().toISOString(),
    });
  });

  // Unmatched API endpoints return structured 404 JSON
  instance.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Final safe JSON error handler (never expose internal stack traces)
  instance.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API server error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return instance;
}

export const app = createApp();
const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== 'test') {
  const configuredOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
    console.warn(
      '[BreatheWise Server] Notice: ALLOWED_ORIGINS is not set; CORS permits any origin. Set ALLOWED_ORIGINS in production to lock down browser origins.'
    );
  }
  app.listen(PORT, () => {
    console.log(`[BreatheWise Server] listening on http://localhost:${PORT}`);
    console.log(
      `[BreatheWise Server] Gemini API Status: ${
        isGeminiConfigured ? `Active (${geminiModelName})` : 'Grounded Demo Engine (No key configured)'
      }`
    );
  });
}
