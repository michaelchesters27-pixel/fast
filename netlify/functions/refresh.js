const { buildCommandPayload, response } = require('./lib/command-engine');

exports.handler = async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return response(200, { ok: true });
  try {
    const payload = await buildCommandPayload({ persist: true, trigger: 'MANUAL_REFRESH' });
    return response(200, payload);
  } catch (error) {
    return response(500, { ok: false, error: error.message || 'Refresh error' });
  }
};
