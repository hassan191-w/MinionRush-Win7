'use strict';

// Optional protocol-shape observer for the legacy game client.
// It records route/method/content metadata only: never values, cookies,
// authorization headers, query values, or save payload contents.
function installLegacyProtocolObserver(app) {
  if (process.env.LEGACY_PROTOCOL_LOG !== 'true') return;

  const watched = /\/public\/api_v10\//;
  app.use((req, _res, next) => {
    if (!watched.test(req.path)) return next();

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {};
    const keys = Object.keys(body).slice(0, 80).sort();
    const queryKeys = Object.keys(req.query || {}).slice(0, 40).sort();

    console.info('[legacy-protocol-shape]', JSON.stringify({
      method: req.method,
      path: req.path,
      contentType: req.get('content-type') || null,
      contentLength: Number(req.get('content-length') || 0),
      bodyKeys: keys,
      queryKeys
    }));
    next();
  });
}

module.exports = { installLegacyProtocolObserver };
