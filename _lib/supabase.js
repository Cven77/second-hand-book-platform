const { createClient } = require('@supabase/supabase-js');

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
function getSupabase() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_ANON_KEY || '').trim();

  if (!url || !key) {
    const err = new Error(
      '缺少环境变量 SUPABASE_URL 或 SUPABASE_ANON_KEY，请复制 .env.example 为 .env 并填入自己的 Supabase 项目信息'
    );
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
