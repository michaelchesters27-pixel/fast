const { createCommandClient, createSourceClient } = require('./supabase');

const DEFAULT_SETTINGS = {
  timezone: 'Europe/London',
  maxIdeaAgeMinutes: 90,
  maxRefereeAgeMinutes: 8,
  minPriorityScore: 65,
  acceptBalancedHighConfluence: true,
  showTriggeredAsManageOnly: true,
  scheduledRefreshEnabled: true,
  notes: 'Command Centre reads both scanners and the referee. It does not create trade ideas and it does not call Twelve Data.'
};

const LIQUIDITY_CODE = 'xauusd-liquidity-sweep-background';
const EXPANSION_CODE = 'xauusd-expansion-continuation-background';

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    },
    body: JSON.stringify(body),
  };
}

function nowIso() {
  return new Date().toISOString();
}

function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function ageMinutes(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 60000));
}

function safeUpper(value) {
  return String(value || '').trim().toUpperCase();
}

function isIdea(row) {
  return row && (row.state === 'BUY_IDEA' || row.state === 'SELL_IDEA');
}

function isOpenIdea(row) {
  return isIdea(row) && ['PENDING', 'TRIGGERED'].includes(safeUpper(row.status));
}

function directionToBias(direction) {
  const d = safeUpper(direction);
  if (d === 'BUY') return 'BULLISH';
  if (d === 'SELL') return 'BEARISH';
  return null;
}

function normalizeIdea(row, sourceName) {
  if (!row) return null;
  return {
    source: sourceName,
    id: row.id || null,
    scannerCode: row.scanner_code || null,
    pair: row.pair || 'XAUUSD',
    state: row.state || null,
    direction: safeUpper(row.direction) || null,
    bias: row.bias || null,
    session: row.session || null,
    entry: num(row.entry),
    stop: num(row.stop),
    target: num(row.target),
    rr: num(row.rr),
    progressPercent: num(row.progress_percent),
    summary: row.summary || null,
    status: safeUpper(row.status) || null,
    scanTime: row.scan_time || row.created_at || null,
    updatedAt: row.updated_at || null,
    ageMinutes: ageMinutes(row.scan_time || row.created_at),
  };
}

function normalizeState(row, sourceName) {
  if (!row) return null;
  const payload = row.raw_payload || {};
  const trade = payload.trade || {};
  return {
    source: sourceName,
    scannerCode: row.scanner_code || null,
    pair: row.pair || 'XAUUSD',
    state: row.state || null,
    direction: safeUpper(row.direction || trade.direction) || null,
    bias: row.bias || payload.bias || null,
    session: row.session || payload.session || null,
    progressPercent: num(row.progress_percent),
    summary: row.summary || 'No state yet.',
    entry: num(row.entry ?? trade.entry),
    stop: num(row.stop ?? trade.stop),
    target: num(row.target ?? trade.target),
    rr: num(row.rr ?? trade.rr ?? payload.setRR),
    lastScanTime: row.last_scan_time || null,
    updatedAt: row.updated_at || null,
    ageMinutes: ageMinutes(row.last_scan_time || row.updated_at),
  };
}

function withDashboardUrl(name) {
  if (name === 'liquidity') return process.env.LIQUIDITY_DASHBOARD_URL || null;
  if (name === 'expansion') return process.env.EXPANSION_DASHBOARD_URL || null;
  if (name === 'referee') return process.env.REFEREE_DASHBOARD_URL || null;
  return null;
}

async function fetchScannerSource(name, prefix, scannerCode, settings) {
  try {
    const client = createSourceClient(prefix);

    const [stateRes, ideasRes, runsRes] = await Promise.all([
      client.from('scanner_state').select('*').eq('scanner_code', scannerCode).order('updated_at', { ascending: false }).limit(1),
      client.from('trade_ideas').select('*').eq('scanner_code', scannerCode).in('state', ['BUY_IDEA', 'SELL_IDEA']).order('scan_time', { ascending: false }).limit(25),
      client.from('scanner_runs').select('*').eq('scanner_code', scannerCode).order('scan_time', { ascending: false }).limit(1),
    ]);

    if (stateRes.error) throw stateRes.error;
    if (ideasRes.error) throw ideasRes.error;
    if (runsRes.error) throw runsRes.error;

    const ideas = (ideasRes.data || []).map((row) => normalizeIdea(row, name));
    const openIdeas = ideas.filter((idea) => ['PENDING', 'TRIGGERED'].includes(idea.status));
    const freshOpenIdeas = openIdeas.filter((idea) => idea.ageMinutes === null || idea.ageMinutes <= settings.maxIdeaAgeMinutes);
    const activeIdea = freshOpenIdeas[0] || openIdeas[0] || null;
    const latestIdea = ideas[0] || null;
    const state = normalizeState((stateRes.data || [])[0] || null, name);
    const latestRun = (runsRes.data || [])[0] || null;

    return {
      ok: true,
      name,
      label: name === 'liquidity' ? 'Liquidity Sweep' : 'Expansion Continuation',
      scannerCode,
      dashboardUrl: withDashboardUrl(name),
      state,
      activeIdea,
      latestIdea,
      ideas: ideas.slice(0, 10),
      latestRun: latestRun ? {
        state: latestRun.state || null,
        progressPercent: num(latestRun.progress_percent),
        summary: latestRun.summary || null,
        scanTime: latestRun.scan_time || null,
        ageMinutes: ageMinutes(latestRun.scan_time),
      } : null,
      connected: true,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      name,
      label: name === 'liquidity' ? 'Liquidity Sweep' : 'Expansion Continuation',
      scannerCode,
      dashboardUrl: withDashboardUrl(name),
      state: null,
      activeIdea: null,
      latestIdea: null,
      ideas: [],
      latestRun: null,
      connected: false,
      error: error.message || String(error),
    };
  }
}

async function fetchRefereeSource(settings) {
  try {
    const client = createSourceClient('REFEREE');
    const [stateRes, runsRes] = await Promise.all([
      client.from('referee_state').select('*').eq('id', 1).maybeSingle(),
      client.from('referee_runs').select('*').order('scan_time', { ascending: false }).limit(10),
    ]);
    if (stateRes.error) throw stateRes.error;
    if (runsRes.error) throw runsRes.error;
    const row = stateRes.data || null;
    const lastScan = row?.last_scan_time || row?.updated_at || null;
    const age = ageMinutes(lastScan);
    return {
      ok: true,
      name: 'referee',
      label: 'Gold Scanner Referee',
      dashboardUrl: withDashboardUrl('referee'),
      connected: true,
      error: null,
      status: row?.status || 'NO_STATE',
      sessionName: row?.session_name || null,
      biasLabel: row?.bias_label || null,
      bullishScore: num(row?.bullish_score),
      bearishScore: num(row?.bearish_score),
      priorityLabel: row?.priority_label || null,
      liquidityScore: num(row?.liquidity_score),
      expansionScore: num(row?.expansion_score),
      finalDecision: row?.final_decision || null,
      summary: row?.summary || null,
      reasons: row?.reasons || null,
      marketSnapshot: row?.market_snapshot || null,
      lastScanTime: lastScan,
      nextScanTime: row?.next_scan_time || null,
      ageMinutes: age,
      stale: age === null || age > settings.maxRefereeAgeMinutes,
      recentRuns: (runsRes.data || []).map((r) => ({
        scanTime: r.scan_time,
        status: r.status,
        biasLabel: r.bias_label,
        priorityLabel: r.priority_label,
        liquidityScore: num(r.liquidity_score),
        expansionScore: num(r.expansion_score),
        finalDecision: r.final_decision,
      })),
    };
  } catch (error) {
    return {
      ok: false,
      name: 'referee',
      label: 'Gold Scanner Referee',
      dashboardUrl: withDashboardUrl('referee'),
      connected: false,
      error: error.message || String(error),
      status: 'ERROR',
      stale: true,
      recentRuns: [],
    };
  }
}

function ideaLabel(idea) {
  if (!idea) return 'No active idea';
  return `${idea.source === 'liquidity' ? 'Liquidity' : 'Expansion'} ${idea.direction || '--'} ${idea.status || ''}`.trim();
}

function priorityLabelForSource(source) {
  return source === 'liquidity' ? 'LIQUIDITY_SWEEP' : 'EXPANSION_CONTINUATION';
}

function sourceScore(referee, source) {
  if (source === 'liquidity') return referee.liquidityScore || 0;
  if (source === 'expansion') return referee.expansionScore || 0;
  return 0;
}

function refereeSupportsSource(referee, source, settings) {
  const targetPriority = priorityLabelForSource(source);
  const score = sourceScore(referee, source);
  if (score < settings.minPriorityScore) return false;
  if (referee.priorityLabel === targetPriority) return true;
  if (settings.acceptBalancedHighConfluence && referee.priorityLabel === 'BALANCED_HIGH_CONFLUENCE') return true;
  return false;
}

function choosePriorityIdea(ideas, referee, settings) {
  if (!ideas.length) return null;
  const priority = referee.priorityLabel;
  if (priority === 'LIQUIDITY_SWEEP') return ideas.find((idea) => idea.source === 'liquidity') || ideas[0];
  if (priority === 'EXPANSION_CONTINUATION') return ideas.find((idea) => idea.source === 'expansion') || ideas[0];
  if (priority === 'BALANCED_HIGH_CONFLUENCE') {
    const sorted = [...ideas].sort((a, b) => {
      const aScore = sourceScore(referee, a.source);
      const bScore = sourceScore(referee, b.source);
      return bScore - aScore;
    });
    return sorted[0] || ideas[0];
  }
  return ideas[0] || null;
}

function applyTriggeredWarning(decision, idea, settings) {
  if (!idea || idea.status !== 'TRIGGERED' || !settings.showTriggeredAsManageOnly) return decision;
  return {
    ...decision,
    finalDecision: `${decision.finalDecision} — ALREADY TRIGGERED`,
    finalAction: `${decision.finalAction} If you did not already place the stop order, do not chase the move now. Manage only if you were already in.`,
    actionClass: decision.actionClass === 'take' ? 'manage' : decision.actionClass,
  };
}

function decide(liquidity, expansion, referee, settings) {
  const activeIdeas = [liquidity.activeIdea, expansion.activeIdea].filter(Boolean);
  const connectedErrors = [liquidity, expansion, referee].filter((x) => !x.ok);

  if (connectedErrors.length) {
    return {
      status: 'ERROR',
      finalDecision: 'CONNECTION ERROR',
      finalAction: `Fix missing/broken source connection: ${connectedErrors.map((e) => e.label).join(', ')}.`,
      actionClass: 'error',
      selectedScanner: null,
      selectedDirection: null,
      reasons: connectedErrors.map((e) => `${e.label}: ${e.error}`),
    };
  }

  if (referee.stale) {
    return {
      status: 'STALE_REFEREE',
      finalDecision: 'WAIT — REFEREE STALE',
      finalAction: `Do not use scanner ideas until the referee refreshes. Last referee age: ${referee.ageMinutes ?? 'unknown'} minutes.`,
      actionClass: 'wait',
      selectedScanner: null,
      selectedDirection: null,
      reasons: ['The referee score is too old to trust.'],
    };
  }

  if (!activeIdeas.length) {
    return {
      status: 'NO_ACTIVE_IDEA',
      finalDecision: 'WAIT — NO ACTIVE SCANNER IDEA',
      finalAction: 'No current Liquidity or Expansion idea is active. Wait for one of the scanners to fire.',
      actionClass: 'wait',
      selectedScanner: null,
      selectedDirection: null,
      reasons: ['Neither scanner has a fresh PENDING or TRIGGERED idea.'],
    };
  }

  const directions = [...new Set(activeIdeas.map((idea) => idea.direction).filter(Boolean))];
  if (directions.length > 1) {
    return {
      status: 'CONFLICT',
      finalDecision: 'CONFLICT — SCANNERS DISAGREE',
      finalAction: 'Do not take either trade. One scanner is reading BUY and the other is reading SELL.',
      actionClass: 'conflict',
      selectedScanner: null,
      selectedDirection: null,
      reasons: activeIdeas.map((idea) => `${ideaLabel(idea)} fired.`),
    };
  }

  const direction = directions[0] || null;
  const requiredBias = directionToBias(direction);
  if (!requiredBias || referee.biasLabel !== requiredBias) {
    return {
      status: 'BIAS_REJECTED',
      finalDecision: `DO NOT TAKE — BIAS DOES NOT SUPPORT ${direction || 'IDEA'}`,
      finalAction: `Scanner idea direction is ${direction || '--'}, but referee bias is ${referee.biasLabel || 'unknown'}.`,
      actionClass: 'ignore',
      selectedScanner: null,
      selectedDirection: direction,
      reasons: [`Required bias for ${direction || '--'} is ${requiredBias || '--'}, current referee bias is ${referee.biasLabel || '--'}.`],
    };
  }

  if (activeIdeas.length > 1) {
    const selected = choosePriorityIdea(activeIdeas, referee, settings);
    if (!selected || !refereeSupportsSource(referee, selected.source, settings)) {
      return {
        status: 'CONFLUENCE_WAIT',
        finalDecision: 'BOTH SCANNERS AGREE — BUT PRIORITY NOT STRONG ENOUGH',
        finalAction: 'Direction matches, but the referee does not give a strong enough priority score. Wait or use manual judgement.',
        actionClass: 'wait',
        selectedScanner: null,
        selectedDirection: direction,
        reasons: [`Referee priority: ${referee.priorityLabel || '--'}. Liquidity ${referee.liquidityScore ?? '--'} / Expansion ${referee.expansionScore ?? '--'}.`],
      };
    }

    const base = {
      status: 'CONFLUENCE',
      finalDecision: `BOTH AGREE — FOLLOW ${selected.source === 'liquidity' ? 'LIQUIDITY SWEEP' : 'EXPANSION CONTINUATION'}`,
      finalAction: `Both scanners agree ${direction}. Use only one ${direction} idea. Do not double-risk gold. Referee priority favours ${selected.source === 'liquidity' ? 'Liquidity Sweep' : 'Expansion Continuation'}.`,
      actionClass: 'confluence',
      selectedScanner: selected.source,
      selectedDirection: direction,
      reasons: [
        `Both scanners fired ${direction}.`,
        `Bias is ${referee.biasLabel}.`,
        `Priority is ${referee.priorityLabel}.`,
        `Liquidity score ${referee.liquidityScore ?? '--'} / Expansion score ${referee.expansionScore ?? '--'}.`,
      ],
    };
    return applyTriggeredWarning(base, selected, settings);
  }

  const idea = activeIdeas[0];
  const sourceLabel = idea.source === 'liquidity' ? 'LIQUIDITY SWEEP' : 'EXPANSION CONTINUATION';

  if (!refereeSupportsSource(referee, idea.source, settings)) {
    const preferred = referee.priorityLabel === 'LIQUIDITY_SWEEP' ? 'Liquidity Sweep' : referee.priorityLabel === 'EXPANSION_CONTINUATION' ? 'Expansion Continuation' : referee.priorityLabel || 'Neutral';
    return {
      status: 'PRIORITY_REJECTED',
      finalDecision: `DO NOT TAKE — REFEREE DOES NOT FAVOUR ${sourceLabel}`,
      finalAction: `${sourceLabel} fired ${direction}, but the referee priority is ${preferred}. Ignore this idea unless the referee changes.`,
      actionClass: 'ignore',
      selectedScanner: null,
      selectedDirection: direction,
      reasons: [
        `${sourceLabel} score: ${sourceScore(referee, idea.source)}. Required minimum: ${settings.minPriorityScore}.`,
        `Current referee priority: ${referee.priorityLabel || '--'}.`,
      ],
    };
  }

  const base = {
    status: 'VALID',
    finalDecision: `${sourceLabel} ${direction} VALID`,
    finalAction: `${sourceLabel} fired ${direction}. Referee bias matches and priority supports this scanner. This is the idea to consider.`,
    actionClass: 'take',
    selectedScanner: idea.source,
    selectedDirection: direction,
    reasons: [
      `${sourceLabel} has an active ${idea.status} ${direction} idea.`,
      `Bias is ${referee.biasLabel}.`,
      `Priority is ${referee.priorityLabel}.`,
      `${sourceLabel} score is ${sourceScore(referee, idea.source)}.`,
    ],
  };
  return applyTriggeredWarning(base, idea, settings);
}

async function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS, timezone: process.env.APP_TIMEZONE || DEFAULT_SETTINGS.timezone };
  try {
    const client = createCommandClient();
    const { data, error } = await client.from('command_center_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    if (data?.settings && typeof data.settings === 'object') {
      return { ...settings, ...data.settings, timezone: process.env.APP_TIMEZONE || data.settings.timezone || settings.timezone };
    }
    await client.from('command_center_settings').upsert({ id: 1, settings, updated_at: nowIso() });
    return settings;
  } catch (error) {
    return { ...settings, settingsLoadError: error.message || String(error) };
  }
}

async function saveSettings(partial) {
  const client = createCommandClient();
  const current = await loadSettings();
  const clean = { ...current };
  const allowed = ['maxIdeaAgeMinutes', 'maxRefereeAgeMinutes', 'minPriorityScore', 'acceptBalancedHighConfluence', 'showTriggeredAsManageOnly', 'scheduledRefreshEnabled'];
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(partial, key)) {
      if (typeof clean[key] === 'boolean') clean[key] = Boolean(partial[key]);
      else clean[key] = Number(partial[key]);
    }
  }
  clean.timezone = process.env.APP_TIMEZONE || current.timezone || DEFAULT_SETTINGS.timezone;
  const { error } = await client.from('command_center_settings').upsert({ id: 1, settings: clean, updated_at: nowIso() });
  if (error) throw error;
  return clean;
}

async function resetSettings() {
  const client = createCommandClient();
  const settings = { ...DEFAULT_SETTINGS, timezone: process.env.APP_TIMEZONE || DEFAULT_SETTINGS.timezone };
  const { error } = await client.from('command_center_settings').upsert({ id: 1, settings, updated_at: nowIso() });
  if (error) throw error;
  return settings;
}

async function loadHistory(limit = 30) {
  try {
    const client = createCommandClient();
    const { data, error } = await client.from('command_center_decisions').select('*').order('refresh_time', { ascending: false }).limit(limit);
    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      refreshTime: row.refresh_time,
      status: row.status,
      finalDecision: row.final_decision,
      finalAction: row.final_action,
      actionClass: row.action_class,
      selectedScanner: row.selected_scanner,
      selectedDirection: row.selected_direction,
      refereeBias: row.referee_bias,
      refereePriority: row.referee_priority,
      liquidityScore: row.liquidity_score,
      expansionScore: row.expansion_score,
      bullishScore: row.bullish_score,
      bearishScore: row.bearish_score,
    }));
  } catch (error) {
    return [{ error: error.message || String(error) }];
  }
}

function compactSource(source) {
  return {
    ok: source.ok,
    name: source.name,
    label: source.label,
    dashboardUrl: source.dashboardUrl,
    connected: source.connected,
    error: source.error,
    state: source.state,
    activeIdea: source.activeIdea,
    latestIdea: source.latestIdea,
    latestRun: source.latestRun,
    ideas: source.ideas,
  };
}

function compactReferee(referee) {
  return {
    ok: referee.ok,
    name: referee.name,
    label: referee.label,
    dashboardUrl: referee.dashboardUrl,
    connected: referee.connected,
    error: referee.error,
    status: referee.status,
    sessionName: referee.sessionName,
    biasLabel: referee.biasLabel,
    bullishScore: referee.bullishScore,
    bearishScore: referee.bearishScore,
    priorityLabel: referee.priorityLabel,
    liquidityScore: referee.liquidityScore,
    expansionScore: referee.expansionScore,
    finalDecision: referee.finalDecision,
    summary: referee.summary,
    marketSnapshot: referee.marketSnapshot,
    lastScanTime: referee.lastScanTime,
    nextScanTime: referee.nextScanTime,
    ageMinutes: referee.ageMinutes,
    stale: referee.stale,
  };
}

async function buildCommandPayload({ persist = false, trigger = 'STATE' } = {}) {
  const settings = await loadSettings();
  const [liquidity, expansion, referee] = await Promise.all([
    fetchScannerSource('liquidity', 'LIQUIDITY', LIQUIDITY_CODE, settings),
    fetchScannerSource('expansion', 'EXPANSION', EXPANSION_CODE, settings),
    fetchRefereeSource(settings),
  ]);

  const decision = decide(liquidity, expansion, referee, settings);
  const payload = {
    ok: decision.actionClass !== 'error',
    commandCentre: {
      name: 'Gold Scanner Command Centre',
      trigger,
      refreshedAt: nowIso(),
      status: decision.status,
      finalDecision: decision.finalDecision,
      finalAction: decision.finalAction,
      actionClass: decision.actionClass,
      selectedScanner: decision.selectedScanner,
      selectedDirection: decision.selectedDirection,
      reasons: decision.reasons || [],
    },
    sources: {
      liquidity: compactSource(liquidity),
      expansion: compactSource(expansion),
      referee: compactReferee(referee),
    },
    settings,
    history: await loadHistory(30),
  };

  if (persist) {
    await persistPayload(payload);
  }

  return payload;
}

async function persistPayload(payload) {
  const client = createCommandClient();
  const c = payload.commandCentre;
  const liq = payload.sources.liquidity;
  const exp = payload.sources.expansion;
  const ref = payload.sources.referee;
  const now = nowIso();

  const stateRow = {
    id: 1,
    status: c.status,
    final_decision: c.finalDecision,
    final_action: c.finalAction,
    action_class: c.actionClass,
    selected_scanner: c.selectedScanner,
    selected_direction: c.selectedDirection,
    liquidity_state: liq,
    expansion_state: exp,
    referee_state: ref,
    raw_payload: payload,
    last_refresh_time: now,
    updated_at: now,
  };
  const { error: stateError } = await client.from('command_center_state').upsert(stateRow);
  if (stateError) throw stateError;

  const decisionRow = {
    status: c.status,
    final_decision: c.finalDecision,
    final_action: c.finalAction,
    action_class: c.actionClass,
    selected_scanner: c.selectedScanner,
    selected_direction: c.selectedDirection,
    liquidity_direction: liq.activeIdea?.direction || null,
    expansion_direction: exp.activeIdea?.direction || null,
    referee_bias: ref.biasLabel || null,
    referee_priority: ref.priorityLabel || null,
    liquidity_score: ref.liquidityScore ?? null,
    expansion_score: ref.expansionScore ?? null,
    bullish_score: ref.bullishScore ?? null,
    bearish_score: ref.bearishScore ?? null,
    raw_payload: payload,
    refresh_time: now,
  };
  const { error: decisionError } = await client.from('command_center_decisions').insert(decisionRow);
  if (decisionError) throw decisionError;
}

module.exports = {
  DEFAULT_SETTINGS,
  response,
  loadSettings,
  saveSettings,
  resetSettings,
  buildCommandPayload,
};
