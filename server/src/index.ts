import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { geminiModelName, isGeminiConfigured } from './gemini.js';
import { chatRouter } from './routes/chat.js';
import { advisorRouter } from './routes/advisor.js';
import { assistantRouter } from './routes/assistant.js';

export const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '256kb' }));

// Return structured 400 JSON when clients send malformed JSON bodies
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  return next(err);
});

// API Routes
app.use('/api/chat', chatRouter);
app.use('/api/advisor', advisorRouter);
app.use('/api/assistant', assistantRouter);

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'BreatheWise API Server',
    geminiConfigured: isGeminiConfigured,
    geminiModel: geminiModelName,
    timestamp: new Date().toISOString(),
  });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`[BreatheWise Server] listening on http://localhost:${PORT}`);
    console.log(
      `[BreatheWise Server] Gemini API Status: ${
        isGeminiConfigured ? `Active (${geminiModelName})` : 'Grounded Demo Engine (No key configured)'
      }`
    );
  });
}
