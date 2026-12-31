import { useEffect, useMemo, useState } from 'react';

const CATEGORIES = ['教材教辅', '文学小说', '计算机', '外语', '考试考证', '生活百科', '其他'];
const CONDITIONS = ['全新', '九成新', '七成新', '五成新'];
const STATUSES = ['全部', '在售', '已售'];
const SORTS = [
  { value: 'newest', label: '最新发布' },
  { value: 'price_asc', label: '价格从低到高' },
  { value: 'price_desc', label: '价格从高到低' },
];

const EMPTY_FORM = {
  title: '',
  author: '',
  price: '',
  originalPrice: '',
  condition: '九成新',
  category: '教材教辅',
  seller: '',
  contact: '',
  description: '',
  coverUrl: '',
};

async function request(url, options) {
  let res;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      res = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        ...options,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    // 网络层失败（断网、超时、跨域被拦）时 fetch 会直接抛异常，
    // 不转换的话页面上会出现 "TypeError: fetch failed" 这种看不懂的英文
    throw new Error(e.name === 'AbortError' ? '请求超时，请检查网络后重试' : '网络连接失败，请稍后重试');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `服务器暂时不可用（${res.status}），请稍后重试`);
  return body;
}

const money = (n) => (Number(n) === 0 ? '免费送' : `¥${Number(n).toFixed(2).replace(/\.00$/, '')}`);

function Cover({ book }) {
  if (book.cover_url) {
    return <img className="cover-img" src={book.cover_url} alt={book.title} loading="lazy" />;
  }
  return (
    <div className={`cover-ph c-${book.category}`} aria-hidden="true">
      <span className="cover-letter">{book.title.slice(0, 1)}</span>
      <span className="cover-author">{book.author}</span>
    </div>
  );
}

export default function App() {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [category, setCategory] = useState('全部');
  const [status, setStatus] = useState('全部');
  const [sort, setSort] = useState('newest');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword.trim()), 350);
    return () => clearTimeout(t);
  }, [keyword]);

  async function loadBooks() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (category !== '全部') params.set('category', category);
      if (status !== '全部') params.set('status', status);
      if (debouncedKeyword) params.set('q', debouncedKeyword);
      params.set('sort', sort);
      const { data } = await request(`/api/books?${params.toString()}`);
      setBooks(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, status, sort, debouncedKeyword]);

  function updateForm(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormMsg('书名不能为空');
      return;
    }
    if (form.price === '' || Number.isNaN(Number(form.price))) {
      setFormMsg('请填写价格（可以是 0，表示免费送）');
      return;
    }
    setSubmitting(true);
    setFormMsg('');
    try {
      await request('/api/books', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          author: form.author,
          price: form.price,
          originalPrice: form.originalPrice,
          condition: form.condition,
          category: form.category,
          seller: form.seller,
          contact: form.contact,
          description: form.description,
          coverUrl: form.coverUrl,
        }),
      });
      setForm(EMPTY_FORM);
      setFormMsg('');
      setFormOpen(false);
      await loadBooks();
    } catch (err) {
      setFormMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function patchBook(book, patch) {
    setBusyId(book.id);
    setError('');
    try {
      const { data } = await request(`/api/books/${book.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setBooks((prev) => prev.map((b) => (b.id === book.id ? data : b)));
      setDetail((d) => (d && d.id === book.id ? data : d));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(book) {
    if (!window.confirm(`确定下架《${book.title}》吗？`)) return;
    setBusyId(book.id);
    setError('');
    try {
      await request(`/api/books/${book.id}`, { method: 'DELETE' });
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
      setDetail((d) => (d && d.id === book.id ? null : d));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  const stats = useMemo(() => {
    const onSale = books.filter((b) => b.status === '在售').length;
    return {
      total: books.length,
      onSale,
      sold: books.length - onSale,
      cheapest: books.length ? Math.min(...books.map((b) => Number(b.price))) : 0,
    };
  }, [books]);

  const hasFilter = category !== '全部' || status !== '全部' || debouncedKeyword;

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-inner">
          <div className="brand">
            <span className="logo">📚</span>
            <div>
              <h1>校园二手书平台</h1>
              <p>教材、小说、专业书，同学之间直接转手，比买新书省一半</p>
            </div>
          </div>
          <div className="hero-stats">
            <div><b>{stats.total}</b><span>在架书</span></div>
            <div><b>{stats.onSale}</b><span>在售</span></div>
            <div><b>{stats.sold}</b><span>已售</span></div>
            <div><b>{stats.total ? money(stats.cheapest) : '—'}</b><span>最低价</span></div>
          </div>
        </div>
      </header>

      <main className="main">
        <section className="toolbar">
          <div className="search-row">
            <div className="search-box">
              <span className="search-icon">🔍</span>
              <input
                type="search"
                placeholder="搜书名或作者，例如：高等数学、余华"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="搜索书籍"
              />
              {keyword && (
                <button className="clear-btn" onClick={() => setKeyword('')} aria-label="清空搜索">×</button>
              )}
            </div>
            <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="排序">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <button
              className={`btn publish-btn ${formOpen ? 'active' : ''}`}
              onClick={() => {
                setFormOpen((v) => !v);
                setFormMsg('');
              }}
            >
              {formOpen ? '收起' : '＋ 我要卖书'}
            </button>
          </div>

          <div className="chips">
            {['全部', ...CATEGORIES].map((c) => (
              <button
                key={c}
                className={`chip ${category === c ? 'active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="chips sub">
            {STATUSES.map((s) => (
              <button
                key={s}
                className={`chip small ${status === s ? 'active' : ''}`}
                onClick={() => setStatus(s)}
              >
                {s}
              </button>
            ))}
            {hasFilter && (
              <button
                className="chip small ghost"
                onClick={() => {
                  setCategory('全部');
                  setStatus('全部');
                  setKeyword('');
                }}
              >
                重置筛选
              </button>
            )}
          </div>
        </section>

        {formOpen && (
          <section className="publish-panel">
            <h2>发布一本闲置书</h2>
            <form onSubmit={handleSubmit} className="publish-form">
              <label className="field wide">
                <span>书名 *</span>
                <input value={form.title} onChange={(e) => updateForm('title', e.target.value)} placeholder="例如：高等数学（第七版）上册" maxLength={120} />
              </label>
              <label className="field">
                <span>作者</span>
                <input value={form.author} onChange={(e) => updateForm('author', e.target.value)} placeholder="例如：同济大学数学系" maxLength={80} />
              </label>
              <label className="field">
                <span>售价（元）*</span>
                <input type="number" min="0" step="0.5" value={form.price} onChange={(e) => updateForm('price', e.target.value)} placeholder="25" />
              </label>
              <label className="field">
                <span>原价（元）</span>
                <input type="number" min="0" step="0.5" value={form.originalPrice} onChange={(e) => updateForm('originalPrice', e.target.value)} placeholder="45" />
              </label>
              <label className="field">
                <span>成色</span>
                <select value={form.condition} onChange={(e) => updateForm('condition', e.target.value)}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                <span>分类</span>
                <select value={form.category} onChange={(e) => updateForm('category', e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                <span>卖家昵称</span>
                <input value={form.seller} onChange={(e) => updateForm('seller', e.target.value)} placeholder="例如：计算机 22 级 小李" maxLength={40} />
              </label>
              <label className="field">
                <span>联系方式</span>
                <input value={form.contact} onChange={(e) => updateForm('contact', e.target.value)} placeholder="微信号 / 手机号 / 宿舍楼" maxLength={80} />
              </label>
              <label className="field wide">
                <span>封面图片链接（可不填）</span>
                <input value={form.coverUrl} onChange={(e) => updateForm('coverUrl', e.target.value)} placeholder="https://… 不填就用书名首字生成封面" maxLength={500} />
              </label>
              <label className="field wide">
                <span>书的状况描述</span>
                <textarea value={form.description} onChange={(e) => updateForm('description', e.target.value)} rows={3} placeholder="有没有笔记、划线、缺页，什么时候方便交易…" maxLength={500} />
              </label>

              <div className="form-footer wide">
                {formMsg && <span className={formMsg.includes('成功') ? 'ok' : 'err'}>{formMsg}</span>}
                <button type="button" className="btn ghost" onClick={() => { setForm(EMPTY_FORM); setFormMsg(''); }}>清空</button>
                <button type="submit" className="btn primary" disabled={submitting}>
                  {submitting ? '发布中…' : '确认发布'}
                </button>
              </div>
            </form>
          </section>
        )}

        {error && books.length > 0 && <div className="alert">{error}</div>}

        <section className="grid-wrap">
          {loading ? (
            <div className="skeleton-grid">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton-card" />)}
            </div>
          ) : error && books.length === 0 ? (
            <div className="empty error-state">
              <div className="empty-icon">⚠️</div>
              <p>{error}</p>
              <button className="btn primary" onClick={() => loadBooks()}>重新加载</button>
            </div>
          ) : books.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">🕵️</div>
              <p>{hasFilter ? '没有找到符合条件的书，换个关键词或重置筛选试试' : '还没有人发布书，来当第一个卖家吧'}</p>
            </div>
          ) : (
            <div className="grid">
              {books.map((book) => (
                <article
                  key={book.id}
                  className={`book-card ${book.status === '已售' ? 'sold' : ''}`}
                  onClick={() => setDetail(book)}
                >
                  <div className="cover">
                    <Cover book={book} />
                    {book.status === '已售' && <div className="sold-mask">已售出</div>}
                    <span className="cond-tag">{book.condition}</span>
                  </div>
                  <div className="card-body">
                    <h3 className="book-title" title={book.title}>{book.title}</h3>
                    <p className="book-author">{book.author}</p>
                    <div className="price-row">
                      <span className="price">{money(book.price)}</span>
                      {book.original_price ? <span className="origin">原价 {money(book.original_price)}</span> : null}
                    </div>
                    <div className="card-meta">
                      <span className="cat">{book.category}</span>
                      <span className="seller">{book.seller}</span>
                    </div>
                    <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className={`btn small ${book.wants > 0 ? 'wanted' : 'ghost'}`}
                        disabled={busyId === book.id}
                        onClick={() => patchBook(book, { wants: Number(book.wants) + 1 })}
                        title="有人想要这本书"
                      >
                        ♥ {book.wants}
                      </button>
                      <button
                        className="btn small ghost"
                        disabled={busyId === book.id}
                        onClick={() => patchBook(book, { status: book.status === '在售' ? '已售' : '在售' })}
                      >
                        {book.status === '在售' ? '标记已售' : '重新上架'}
                      </button>
                      <button
                        className="btn small danger"
                        disabled={busyId === book.id}
                        onClick={() => handleDelete(book)}
                      >
                        下架
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {detail && (
        <div className="modal-mask" onClick={() => setDetail(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setDetail(null)} aria-label="关闭">×</button>
            <div className="modal-top">
              <div className="modal-cover">
                <Cover book={detail} />
              </div>
              <div className="modal-info">
                <h2>{detail.title}</h2>
                <p className="modal-author">{detail.author}</p>
                <div className="price-row">
                  <span className="price big">{money(detail.price)}</span>
                  {detail.original_price ? <span className="origin">原价 {money(detail.original_price)}</span> : null}
                </div>
                <div className="tags">
                  <span className="tag">{detail.category}</span>
                  <span className="tag">{detail.condition}</span>
                  <span className={`tag ${detail.status === '已售' ? 'gray' : 'green'}`}>{detail.status}</span>
                </div>
                <dl className="kv">
                  <div><dt>卖家</dt><dd>{detail.seller}</dd></div>
                  <div><dt>联系方式</dt><dd>{detail.contact || '未留下，请当面联系卖家'}</dd></div>
                  <div><dt>发布时间</dt><dd>{new Date(detail.created_at).toLocaleString('zh-CN', { hour12: false })}</dd></div>
                  <div><dt>想要人数</dt><dd>{detail.wants} 人</dd></div>
                </dl>
              </div>
            </div>
            <div className="modal-desc">
              <h3>书的状况</h3>
              <p>{detail.description || '卖家没有留下描述，可以直接联系问问。'}</p>
            </div>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => patchBook(detail, { wants: Number(detail.wants) + 1 })}>
                ♥ 我想要（{detail.wants}）
              </button>
              <button
                className="btn ghost"
                onClick={() => patchBook(detail, { status: detail.status === '在售' ? '已售' : '在售' })}
              >
                {detail.status === '在售' ? '标记为已售' : '重新上架'}
              </button>
              <button className="btn danger" onClick={() => handleDelete(detail)}>下架这本书</button>
            </div>
          </div>
        </div>
      )}

      <footer className="foot">
        Node.js + Express + Supabase + React · 部署于 Vercel
      </footer>
    </div>
  );
}
