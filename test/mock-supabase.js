/**
 * 离线自测用的 Mock PostgREST（仅测试用，不参与线上部署）。
 * 支持：eq 过滤、or=(a.ilike.%x%,b.ilike.%x%) 搜索、order=price.asc/desc、limit、
 * 单对象响应（Accept: application/vnd.pgrst.object+json）。
 */
const http = require('http');

function createMockSupabase({ port = 54322 } = {}) {
  let rows = [];
  let nextId = 1;

  function matchEq(row, key, value) {
    if (key === 'id') return String(row.id) === String(value);
    return String(row[key]) === String(value);
  }

  function matchOr(row, expr) {
    // expr 形如 (title.ilike.%算法%,author.ilike.%算法%)
    const body = expr.replace(/^\(/, '').replace(/\)$/, '');
    const parts = body.split(',');
    return parts.some((part) => {
      const m = part.match(/^(\w+)\.ilike\.(.*)$/);
      if (!m) return false;
      const [, field, pattern] = m;
      const needle = pattern.replace(/%/g, '').toLowerCase();
      return String(row[field] || '').toLowerCase().includes(needle);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/rest/v1/books')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'not found' }));
    }

    const wantSingle = (req.headers.accept || '').includes('application/vnd.pgrst.object+json');

    const send = (status, payload) => {
      if (wantSingle) {
        if (!Array.isArray(payload) || payload.length !== 1) {
          res.writeHead(406, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'JSON object requested, multiple (or no) rows returned' }));
        }
        res.writeHead(status, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(payload[0]));
      }
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(payload === null ? '' : JSON.stringify(payload));
    };

    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const data = raw ? JSON.parse(raw) : {};
      const eqFilters = [];
      let orExpr = null;
      for (const [k, v] of url.searchParams) {
        if (k === 'select' || k === 'order' || k === 'limit' || k === 'offset') continue;
        if (k === 'or') { orExpr = v; continue; }
        if (v.startsWith('eq.')) eqFilters.push([k, v.slice(3)]);
      }

      const filtered = () =>
        rows.filter(
          (r) =>
            eqFilters.every(([k, v]) => matchEq(r, k, v)) &&
            (!orExpr || matchOr(r, orExpr))
        );

      if (req.method === 'GET') {
        let result = filtered();
        const order = url.searchParams.get('order') || '';
        if (order.includes('created_at.desc')) {
          result = [...result].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        } else if (order.includes('price.asc')) {
          result = [...result].sort((a, b) => Number(a.price) - Number(b.price));
        } else if (order.includes('price.desc')) {
          result = [...result].sort((a, b) => Number(b.price) - Number(a.price));
        }
        const limit = Number(url.searchParams.get('limit') || 0);
        if (limit > 0) result = result.slice(0, limit);
        return send(200, result);
      }

      if (req.method === 'POST') {
        const row = {
          id: nextId++,
          title: data.title,
          author: data.author ?? '佚名',
          price: data.price,
          original_price: data.original_price ?? null,
          condition: data.condition ?? '九成新',
          category: data.category ?? '其他',
          description: data.description ?? '',
          cover_url: data.cover_url ?? '',
          seller: data.seller ?? '匿名同学',
          contact: data.contact ?? '',
          status: '在售',
          wants: 0,
          created_at: new Date(Date.now() + nextId * 10).toISOString(),
        };
        rows.push(row);
        return send(201, [row]);
      }

      if (req.method === 'PATCH') {
        const target = filtered();
        target.forEach((r) => Object.assign(r, data));
        return send(200, target);
      }

      if (req.method === 'DELETE') {
        const doomed = new Set(filtered().map((r) => r.id));
        rows = rows.filter((r) => !doomed.has(r.id));
        res.writeHead(204);
        return res.end();
      }

      res.writeHead(405).end();
    });
  });

  return {
    start: () => new Promise((resolve) => server.listen(port, () => resolve(server))),
    stop: () => new Promise((resolve) => server.close(resolve)),
    reset: () => { rows = []; nextId = 1; },
    get rows() { return rows; },
  };
}

module.exports = { createMockSupabase };
