#!/bin/bash
mkdir -p src/routes src/services src/middleware src/utils

# Create each file
cat > src/index.js << 'ENDOFFILE'
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { kycRouter } from './routes/kyc.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { getUsageStats } from './services/cloudinaryService.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
app.use(cors({
  origin: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000').split(','),
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
}));

app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);

const kycLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 });

app.get('/health', async (req, res) => {
  const health = {
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    services: {
      ocr: !!process.env.GOOGLE_CLOUD_VISION_API_KEY,
      faceMatch: !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY),
      storage: !!process.env.CLOUDINARY_API_KEY,
    },
    storage: null,
  };
  if (process.env.CLOUDINARY_API_KEY) {
    try { health.storage = await getUsageStats(); } catch {}
  }
  res.json(health);
});

app.use('/api/kyc', kycLimiter, kycRouter);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`\n🛡️  KYC Backend running on port ${PORT}`);
  console.log(`📋  Health: http://localhost:${PORT}/health`);
  console.log(`🔍  Verify: http://localhost:${PORT}/api/kyc/verify\n`);
});
ENDOFFILE

echo "✅ src/index.js created"

cat > src/middleware/auth.js << 'ENDOFFILE'
export function requireApiKey(req, res, next) {
  if (process.env.NODE_ENV === 'development' && !process.env.API_SECRET_KEY) return next();
  const headerKey = req.headers['x-api-key'];
  const bearerKey = req.headers['authorization']?.replace('Bearer ', '');
  const providedKey = headerKey || bearerKey;
  if (!providedKey) return res.status(401).json({ error: 'Missing API key' });
  if (providedKey !== process.env.API_SECRET_KEY) return res.status(403).json({ error: 'Invalid API key' });
  next();
}
ENDOFFILE

echo "✅ src/middleware/auth.js created"

cat > src/middleware/requestLogger.js << 'ENDOFFILE'
export function errorHandler(err, req, res, next) {
  console.error(`[ERROR] ${err.message}`);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File too large' });
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'An error occurred' : err.message
  });
}

export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    const ok = res.statusCode < 400 ? '✅' : '⚠️';
    console.log(`${ok} ${req.method} ${req.path} — ${res.statusCode} (${Date.now()-start}ms)`);
  });
  next();
}
ENDOFFILE

echo "✅ src/middleware/requestLogger.js created"

echo ""
echo "🎉 Base files created! Run: npm run dev"
