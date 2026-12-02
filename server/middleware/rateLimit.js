export function createRateLimiter({ windowMs = 900000, max = 40 } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const windowStart = now - windowMs;

    const prev = (hits.get(key) || []).filter(ts => ts > windowStart);
    if (prev.length >= max) {
      const retryAfterSec = Math.ceil((prev[0] + windowMs - now) / 1000);
      res.set('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please wait and try again.'
      });
    }

    prev.push(now);
    hits.set(key, prev);
    next();
  };
}
