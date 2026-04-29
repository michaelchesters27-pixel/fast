const { buildCommandPayload, loadSettings } = require('./lib/command-engine');

exports.handler = async function handler() {
  try {
    const settings = await loadSettings();
    if (settings.scheduledRefreshEnabled === false) {
      return { statusCode: 200, body: JSON.stringify({ ok: true, skipped: true, reason: 'Scheduled refresh disabled in settings' }) };
    }
    const payload = await buildCommandPayload({ persist: true, trigger: 'SCHEDULED_REFRESH' });
    return { statusCode: 200, body: JSON.stringify({ ok: true, status: payload.commandCentre.status, decision: payload.commandCentre.finalDecision }) };
  } catch (error) {
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: error.message || 'Scheduled refresh error' }) };
  }
};
