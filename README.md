# 校园二手书平台（Second-hand Book Platform）

仿照《练习二：智能任务管理系统-开发部署操作手册》的同一套技术路线做的一个完整项目：
**Node.js + Express + Supabase（PostgREST）+ React + Vite → GitHub → Vercel → 自定义域名**。

同学之间转手教材、小说、专业书：发布、搜索、筛选、排序、标记已售、想要数、查看联系方式。

---

## 1. 功能清单

| 功能 | 说明 |
| --- | --- |
| 发布书籍 | 书名、作者、售价、原价、成色、分类、卖家、联系方式、描述、封面图 |
| 浏览列表 | 卡片网格，按发布时间倒序；封面缺失时按分类生成渐变封面 + 书名首字 |
| 搜索 | 书名或作者模糊搜索（输入 350ms 防抖） |
| 筛选 | 分类 7 个 + 状态（全部 / 在售 / 已售）+ 一键重置 |
| 排序 | 最新发布 / 价格从低到高 / 价格从高到低 |
| 标记已售 | 卡片底部一键切换，已售卡片变淡并盖“已售出”遮罩 |
| 想要数 | ♥ 计数累加，可作为“有人想要”的信号 |
| 详情弹窗 | 封面、价格、成色、分类、卖家、联系方式、发布时间、描述 |
| 下架删除 | 二次确认后删除 |
| 统计条 | 在架书 / 在售 / 已售 / 最低价 |

## 2. 目录结构

```
second-hand-book-platform/
├── api/
│   └── [...path].js        # Vercel Serverless 入口：只 require 后端并 export
├── _lib/
│   ├── app.js              # Express 应用 + 全部 /api 路由 + 参数校验
│   └── supabase.js         # Supabase 客户端（从环境变量读 URL / KEY）
├── server/
│   └── index.js            # 本地运行入口：起后端并托管打包后的前端
├── client/
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── App.jsx         # 全部界面逻辑
│       └── styles.css      # 暖纸色 + 墨绿品牌色
├── supabase/
│   ├── schema.sql          # 建表
│   └── rls.sql             # 行级安全策略
├── test/
│   ├── mock-supabase.js    # 离线 Mock PostgREST（不参与线上部署）
│   └── e2e.test.js         # 29 项端到端断言
├── vercel.json
├── vite.config.js
├── package.json
└── .env.example
```

> 后端代码放在 `_lib/` 而不是 `api/` 里，是因为 Vercel 会把 `api/` 下**每一个** `.js`（包括子目录）都当成独立的 Serverless Function。只让 `api/[...path].js` 做入口，路由才不会被拆散。

## 3. 数据表结构（books）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | bigint identity | 主键 |
| title | text not null | 书名 |
| author | text | 作者 |
| price | numeric(10,2) not null | 售价 |
| original_price | numeric(10,2) | 原价（可空） |
| condition | text | 全新 / 九成新 / 七成新 / 五成新 |
| category | text | 教材教辅 / 文学小说 / 计算机 / 外语 / 考试考证 / 生活百科 / 其他 |
| description | text | 书况描述 |
| cover_url | text | 封面图地址（可空） |
| seller | text | 卖家称呼 |
| contact | text | 联系方式 |
| status | text | 在售 / 已售 |
| wants | int | 想要人数 |
| created_at | timestamptz | 发布时间，默认 now() |

## 4. 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 数据库连通性检查 |
| GET | `/api/books?category=&status=&q=&sort=` | 列表（`sort` = `newest` \| `price_asc` \| `price_desc`） |
| GET | `/api/books/:id` | 单本详情 |
| POST | `/api/books` | 发布（body 用驼峰：`originalPrice`、`coverUrl`） |
| PATCH | `/api/books/:id` | 改 `status` / `wants` / `price` / `description` |
| DELETE | `/api/books/:id` | 下架删除 |

错误统一返回 `{ "error": "中文提示" }`，状态码 400 / 404 / 500。

## 5. 本地运行

```bash
npm install

# 1) 不连数据库，先跑单元/接口自测（用内置 Mock PostgREST）
npm test                      # 29 项断言，应全部 ✅

# 2) 连真实 Supabase
cp .env.example .env          # 填入 SUPABASE_URL 与 SUPABASE_ANON_KEY
npm run dev                   # 前端 http://localhost:5173，后端 http://localhost:3000

# 3) 本地跑生产形态（后端直接托管打包后的前端）
npm run build && npm start    # 打开 http://localhost:3000
```

## 6. 部署步骤（与练习二一致）

1. **Supabase 建表**：项目 → SQL Editor → 先执行 `supabase/schema.sql`，再执行 `supabase/rls.sql`（两段都要跑，否则请求会被 RLS 拦住）。在 Project Settings → API 复制 `Project URL` 与 publishable/anon key。
2. **推 GitHub**：新建空仓库 → `git init && git add . && git commit -m "init" && git push`。
3. **Vercel 导入仓库**：Framework Preset 选 Other，Build Command `npm run build`，Output Directory `client/dist`（`vercel.json` 已写好，导入后基本不用改）。
4. **配置环境变量**：`SUPABASE_URL`、`SUPABASE_ANON_KEY`，Production/Preview 都勾上，然后 Redeploy。
5. **绑定域名**：Vercel 项目 → Settings → Domains 添加 `xxx.yourdomain.online`，按提示到 DNS 服务商加记录：
   - `CNAME  xxx  →  cname.vercel-dns.com`
   - `TXT  _vercel  →  vc-domain-verify=xxx.yourdomain.online,<一串校验码>`

## 7. 关于接口安全

本练习使用 publishable/anon key，配合 RLS 策略开放匿名读写（和练习二的做法一致）。若要上线正式使用，建议：

- PATCH / DELETE 加登录态校验（Supabase Auth + 只允许卖家本人改自己的书）；
- 发布接口加频率限制，避免被刷；
- 联系方式等敏感信息在列表接口里脱敏。
