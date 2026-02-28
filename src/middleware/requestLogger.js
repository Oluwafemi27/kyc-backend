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
