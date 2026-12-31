const { createClient } = require('@supabase/supabase-js');
const fallback = require('./db-config');

/** 带超时的 fetch：数据库域名不可达时不要一直挂着，8 秒内给出结果 */
function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

let cachedClient = null;
let cachedSignature = '';

/**
 * 按当前环境变量创建（并复用）Supabase 客户端。
 * 只用 Publishable / anon key，绝不放 service_role / secret key 进代码。
 */
/** 已删除的 Supabase 项目，留着只会让接口一直报 fetch failed，直接忽略 */
const RETIRED_HOST = 'piyliyfplvcjmgxnplan.supabase.co';

function pick(envUrl, envKey) {
  const url = (envUrl || '').trim();
  const key = (envKey || '').trim();
  if (url && key && !url.includes(RETIRED_HOST)) return { url, key };
  return { url: (fallback.url || '').trim(), key: (fallback.anonKey || '').trim() };
}

function getSupabase() {
  const { url, key } = pick(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

  if (!url || !key) {
    const err = new Error('缺少数据库连接信息，请检查环境变量 SUPABASE_URL / SUPABASE_ANON_KEY 或 _lib/db-config.js');
    err.status = 500;
    throw err;
  }

  const signature = `${url}::${key}`;
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchWithTimeout },
    });
    cachedSignature = signature;
  }
  return cachedClient;
}

module.exports = { getSupabase };
