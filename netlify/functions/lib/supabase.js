const { createClient } = require('@supabase/supabase-js');

function createClientFrom(url, key, label) {
  if (!url || !key) {
    const missing = [];
    if (!url) missing.push(`${label}_URL`);
    if (!key) missing.push(`${label}_SERVICE_ROLE_KEY`);
    throw new Error(`Missing ${missing.join(' and ')}`);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function createCommandClient() {
  return createClientFrom(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, 'SUPABASE');
}

function createSourceClient(prefix) {
  return createClientFrom(
    process.env[`${prefix}_SUPABASE_URL`],
    process.env[`${prefix}_SUPABASE_SERVICE_ROLE_KEY`],
    prefix
  );
}

module.exports = { createCommandClient, createSourceClient };
