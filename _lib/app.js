const express = require('express');
const cors = require('cors');
const { getSupabase } = require('./supabase');

const CONDITIONS = ['全新', '九成新', '七成新', '五成新'];
const CATEGORIES = ['教材教辅', '文学小说', '计算机', '外语', '考试考证', '生活百科', '其他'];
const STATUSES = ['在售', '已售'];
const MAX_TEXT = 2000;

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * 数据库层错误转成能看懂的中文提示。
 * supabase-js 在域名解析失败、连接超时、项目被暂停时只会抛出 “TypeError: fetch failed”，
 * 直接透给前端既看不懂，也会被误当成“没有数据”。
 */
function dbError(error, fallback = '数据库操作失败') {
  const raw = (error && error.message) || '';
  const isNetwork =
    /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|AbortError|network/i.test(raw);
  if (isNetwork) {
    return fail(503, '数据库暂时连接不上，可能是项目被暂停或网络异常，请稍后重试');
  }
  if (/relation .* does not exist|42P01/i.test(raw)) {
    return fail(503, '数据库表还没建好，请先在 Supabase 执行 supabase/init.sql');
  }
  return fail(500, raw ? `${fallback}：${raw}` : fallback);
}

function cleanText(value, max = MAX_TEXT) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parsePrice(value, field = 'price') {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) throw fail(400, `${field} 必须是大于等于 0 的数字`);
  if (num > 99999) throw fail(400, `${field} 太大了，请检查`);
  return Math.round(num * 100) / 100;
}

/** 健康检查：确认后端能连上 Supabase 且 books 表存在 */
app.get('/api/health', handle(async (req, res) => {
  const supabase = getSupabase();
  const { error } = await supabase.from('books').select('id').limit(1);
  if (error) {
    const friendly = dbError(error);
    return res.status(503).json({ ok: false, message: friendly.message });
  }
  res.json({ ok: true, message: '数据库连接正常' });
}));

/**
 * 书籍列表
 * GET /api/books?category=计算机&status=在售&q=算法&sort=price_asc|price_desc|newest
 */
app.get('/api/books', handle(async (req, res) => {
  const supabase = getSupabase();
  const { category, status, q, sort } = req.query;

  let query = supabase.from('books').select('*');

  if (category && category !== '全部') {
    if (!CATEGORIES.includes(category)) throw fail(400, '分类不合法');
    query = query.eq('category', category);
  }
  if (status && status !== '全部') {
    if (!STATUSES.includes(status)) throw fail(400, '状态不合法');
    query = query.eq('status', status);
  }

  const keyword = cleanText(q, 60);
  if (keyword) {
    // 书名或作者模糊搜索；去掉会破坏 PostgREST 过滤语法的字符
    const safe = keyword.replace(/[,()"\\%]/g, '').trim();
    if (safe) query = query.or(`title.ilike.%${safe}%,author.ilike.%${safe}%`);
  }

  if (sort === 'price_asc') query = query.order('price', { ascending: true });
  else if (sort === 'price_desc') query = query.order('price', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) throw dbError(error, '读取书籍列表失败');
  res.json({ data: data || [] });
}));

/** 书籍详情 GET /api/books/:id */
app.get('/api/books/:id', handle(async (req, res) => {
  const supabase = getSupabase();
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, '书籍 id 不合法');

  const { data, error } = await supabase.from('books').select('*').eq('id', id).single();
  if (error) throw fail(404, '这本书不存在或已被下架');
  res.json({ data });
}));

/** 发布书籍 POST /api/books */
app.post('/api/books', handle(async (req, res) => {
  const supabase = getSupabase();
  const body = req.body || {};

  const title = cleanText(body.title, 120);
  if (!title) throw fail(400, '书名不能为空');

  const author = cleanText(body.author, 80) || '佚名';
  const condition = body.condition || '九成新';
  if (!CONDITIONS.includes(condition)) throw fail(400, '成色只能是：' + CONDITIONS.join(' / '));

  const category = body.category || '其他';
  if (!CATEGORIES.includes(category)) throw fail(400, '分类只能是：' + CATEGORIES.join(' / '));

  const price = parsePrice(body.price);
  const originalPrice =
    body.originalPrice === undefined || body.originalPrice === null || body.originalPrice === ''
      ? null
      : parsePrice(body.originalPrice, '原价');

  const row = {
    title,
    author,
    price,
    original_price: originalPrice,
    condition,
    category,
    description: cleanText(body.description, 500),
    cover_url: cleanText(body.coverUrl, 500),
    seller: cleanText(body.seller, 40) || '匿名同学',
    contact: cleanText(body.contact, 80),
    status: '在售',
    wants: 0,
  };

  const { data, error } = await supabase.from('books').insert(row).select().single();
  if (error) throw dbError(error, '发布失败');
  res.status(201).json({ data });
}));

/**
 * 更新书籍 PATCH /api/books/:id
 * body 支持：{ status: '在售'|'已售' }、{ wants: number }、以及可编辑字段
 */
app.patch('/api/books/:id', handle(async (req, res) => {
  const supabase = getSupabase();
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, '书籍 id 不合法');

  const body = req.body || {};
  const patch = {};

  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw fail(400, '状态只能是：在售 / 已售');
    patch.status = body.status;
  }
  if (body.wants !== undefined) {
    const wants = Number(body.wants);
    if (!Number.isInteger(wants) || wants < 0) throw fail(400, 'wants 必须是非负整数');
    patch.wants = wants;
  }
  if (body.price !== undefined) patch.price = parsePrice(body.price);
  if (body.description !== undefined) patch.description = cleanText(body.description, 500);

  if (Object.keys(patch).length === 0) throw fail(400, '没有需要更新的字段');

  const { data, error } = await supabase
    .from('books')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) throw dbError(error, '读取这本书失败');
  if (!data) throw fail(404, '这本书不存在或已被下架');
  res.json({ data });
}));

/** 下架书籍 DELETE /api/books/:id */
app.delete('/api/books/:id', handle(async (req, res) => {
  const supabase = getSupabase();
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, '书籍 id 不合法');

  const { error } = await supabase.from('books').delete().eq('id', id);
  if (error) throw dbError(error, '下架失败');
  res.json({ ok: true });
}));

app.use('/api', (req, res) => {
  res.status(404).json({ error: '接口不存在：' + req.method + ' ' + req.originalUrl });
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  const message = err.message || '服务器内部错误';
  if (status >= 500) console.error('[server error]', message);
  res.status(status).json({ error: message });
});

module.exports = { app, CONDITIONS, CATEGORIES, STATUSES };
