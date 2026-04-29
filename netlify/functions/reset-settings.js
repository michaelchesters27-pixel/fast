const { resetSettings, response } = require('./lib/command-engine');

exports.handler = async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return response(200, { ok: true });
  try {
    const settings = await resetSettings();
    return response(200, { ok: true, settings });
  } catch (error) {
    return response(500, { ok: false, error: error.message || 'Reset settings error' });
  }
};
