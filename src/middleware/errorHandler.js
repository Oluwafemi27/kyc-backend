export function errorHandler(err, req, res, next) {
  console.error(`[ERROR] ${err.message}`);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File too large. Max 10MB.' });
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Unexpected file field. Use idDocument and selfie.' });
  }
  if (err.name === 'InvalidImageFormatException') {
    return res.status(422).json({ error: 'Image format not supported' });
  }
  if (err.name === 'AccessDeniedException') {
    return res.status(503).json({ error: 'AWS authentication failed. Check your credentials.' });
  }
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'An error occurred' : err.message,
  });
}
