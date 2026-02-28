export function requireApiKey(req, res, next) {
  if (process.env.NODE_ENV === 'development' && !process.env.API_SECRET_KEY) return next();
  const headerKey = req.headers['x-api-key'];
  const bearerKey = req.headers['authorization']?.replace('Bearer ', '');
  const providedKey = headerKey || bearerKey;
  if (!providedKey) return res.status(401).json({ error: 'Missing API key' });
  if (providedKey !== process.env.API_SECRET_KEY) return res.status(403).json({ error: 'Invalid API key' });
  next();
}
