const xss = require('xss');

/**
 * Recursively sanitizes user input against Cross-Site Scripting (XSS)
 * Replaces abandoned xss-clean package with maintained xss engine.
 */
const sanitize = data => {
  if (typeof data === 'string') return xss(data);
  if (Array.isArray(data)) return data.map(sanitize);
  if (data !== null && typeof data === 'object') {
    const cleaned = {};
    for (const [key, value] of Object.entries(data)) {
      cleaned[key] = sanitize(value);
    }
    return cleaned;
  }
  return data;
};

module.exports = () => (req, res, next) => {
  if (req.body) req.body = sanitize(req.body);
  if (req.params) req.params = sanitize(req.params);
  if (req.query) {
    try {
      for (const key of Object.keys(req.query)) {
        req.query[key] = sanitize(req.query[key]);
      }
    } catch (e) {
      // In cases where req.query has read-only getters, continue
    }
  }
  next();
};
