/**
 * 离线端到端自测：Mock Supabase + 真实 Express 应用。
 * 运行：npm test
 */
const { createMockSupabase } = require('./mock-supabase');

const MOCK_PORT = 54322;
const APP_PORT = 3200;
const BASE = `http://127.0.0.1:${APP_PORT}`;

async function api(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const post = (payload) =>
  api('/api/books', { method: 'POST', body: JSON.stringify(payload) });

async function main() {
  const mock = createMockSupabase({ port: MOCK_PORT });
  await mock.start();

  process.env.SUPABASE_URL = `http://127.0.0.1:${MOCK_PORT}`;
  process.env.SUPABASE_ANON_KEY = 'sb_publishable_test_key';

  const { app } = require('../_lib/app');
  const server = app.listen(APP_PORT);

  const results = [];
  const check = (name, ok, extra = '') => {
    results.push({ name, ok });
    console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  };

  try {
    // 1 健康检查
    const health = await api('/api/health');
    check('数据库连接检查', health.status === 200 && health.body.ok, health.body.message);

    // 2 发布书籍
    const a = await post({
      title: '高等数学（第七版）上册',
      author: '同济大学数学系',
      price: 25,
      originalPrice: 45,
      condition: '九成新',
      category: '教材教辅',
      seller: '计算机 22 级 小李',
      contact: '微信 xiaoli_book',
      description: '前两章有少量铅笔笔记，其余干净。',
    });
    const b = await post({
      title: '活着',
      author: '余华',
      price: 12,
      condition: '七成新',
      category: '文学小说',
      seller: '中文 21 级 小王',
    });
    const c = await post({
      title: '算法导论（第三版）',
      author: 'Cormen',
      price: 60,
      originalPrice: 128,
      condition: '全新',
      category: '计算机',
      seller: '软工 20 级 老张',
      description: '塑封都没拆，买重复了。',
    });
    check(
      '发布三本书',
      a.status === 201 && b.status === 201 && c.status === 201,
      `id=${a.body.data?.id},${b.body.data?.id},${c.body.data?.id}`
    );
    check(
      '发布后默认在售、想要数为 0',
      a.body.data?.status === '在售' && a.body.data?.wants === 0
    );
    check('价格按数字存储', Number(c.body.data?.price) === 60);
    check('原价可留空', b.body.data?.original_price === null);

    // 3 列表 + 倒序
    const list = await api('/api/books');
    const ids = list.body.data.map((x) => x.id);
    check(
      '列表按发布时间倒序',
      list.status === 200 && ids.length === 3 && ids[0] === c.body.data.id,
      `顺序 ${ids.join(' > ')}`
    );

    // 4 搜索
    const s1 = await api('/api/books?q=' + encodeURIComponent('算法'));
    check('按书名搜索', s1.status === 200 && s1.body.data.length === 1, `命中 ${s1.body.data.length} 条`);

    const s2 = await api('/api/books?q=' + encodeURIComponent('余华'));
    check('按作者搜索', s2.status === 200 && s2.body.data.length === 1 && s2.body.data[0].title === '活着');

    const s3 = await api('/api/books?q=' + encodeURIComponent('数学'));
    check('模糊搜索（书名含“数学”）', s3.body.data.length === 1);

    const s4 = await api('/api/books?q=' + encodeURIComponent('不存在的书'));
    check('搜索无结果返回空数组', s4.status === 200 && s4.body.data.length === 0);

    // 5 分类筛选
    const c1 = await api('/api/books?category=' + encodeURIComponent('计算机'));
    check('按分类筛选', c1.body.data.length === 1 && c1.body.data[0].title.includes('算法导论'));

    // 6 排序
    const asc = await api('/api/books?sort=price_asc');
    const prices = asc.body.data.map((x) => Number(x.price));
    check(
      '价格从低到高排序',
      prices.every((p, i) => i === 0 || p >= prices[i - 1]),
      prices.join(' ≤ ')
    );
    const desc = await api('/api/books?sort=price_desc');
    const dp = desc.body.data.map((x) => Number(x.price));
    check('价格从高到低排序', dp.every((p, i) => i === 0 || p <= dp[i - 1]), dp.join(' ≥ '));

    // 7 标记已售 + 状态筛选
    const sold = await api(`/api/books/${b.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: '已售' }),
    });
    check('标记为已售', sold.status === 200 && sold.body.data.status === '已售');

    const onSale = await api('/api/books?status=' + encodeURIComponent('在售'));
    const soldList = await api('/api/books?status=' + encodeURIComponent('已售'));
    check('按状态筛选', onSale.body.data.length === 2 && soldList.body.data.length === 1);

    const back = await api(`/api/books/${b.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: '在售' }),
    });
    check('重新上架', back.status === 200 && back.body.data.status === '在售');

    // 8 想要数
    const want1 = await api(`/api/books/${a.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ wants: 1 }),
    });
    const want2 = await api(`/api/books/${a.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ wants: 2 }),
    });
    check('想要人数累加', want1.body.data.wants === 1 && want2.body.data.wants === 2);

    // 9 详情
    const detail = await api(`/api/books/${c.body.data.id}`);
    check('查询单本详情', detail.status === 200 && detail.body.data.title.includes('算法导论'));
    const missing = await api('/api/books/99999');
    check('不存在的书返回 404', missing.status === 404);

    // 10 删除
    const del = await api(`/api/books/${b.body.data.id}`, { method: 'DELETE' });
    const after = await api('/api/books');
    check(
      '下架删除',
      del.status === 200 && after.body.data.length === 2 && !after.body.data.some((x) => x.id === b.body.data.id)
    );

    // 11 参数校验
    const noTitle = await post({ title: '   ', price: 10 });
    check('空书名被拦截', noTitle.status === 400, noTitle.body.error);

    const badPrice = await post({ title: '测试书', price: -5 });
    check('负数价格被拦截', badPrice.status === 400, badPrice.body.error);

    const nanPrice = await post({ title: '测试书', price: 'abc' });
    check('非数字价格被拦截', nanPrice.status === 400, nanPrice.body.error);

    const badCat = await post({ title: '测试书', price: 10, category: '玄学' });
    check('非法分类被拦截', badCat.status === 400, badCat.body.error);

    const badCond = await post({ title: '测试书', price: 10, condition: '一折新' });
    check('非法成色被拦截', badCond.status === 400, badCond.body.error);

    const badStatus = await api(`/api/books/${c.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: '租出' }),
    });
    check('非法状态被拦截', badStatus.status === 400, badStatus.body.error);

    const emptyPatch = await api(`/api/books/${c.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    check('空更新被拦截', emptyPatch.status === 400, emptyPatch.body.error);

    const badId = await api('/api/books/abc', { method: 'DELETE' });
    check('非法 id 被拦截', badId.status === 400, badId.body.error);

    // 12 数据确实落在“数据库”里
    check('数据保存在数据库而非内存 UI', mock.rows.length === 2);

    const failed = results.filter((r) => !r.ok);
    console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`);
    if (failed.length) process.exitCode = 1;
  } finally {
    server.close();
    await mock.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
