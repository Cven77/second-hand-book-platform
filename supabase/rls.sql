-- 开启行级安全（RLS），否则外部读写全部被拒
alter table books enable row level security;

-- 教学演示策略：所有人可读，所有人可发布 / 改状态 / 下架
-- 正式上线应接入 Supabase Auth，改成 auth.uid() = seller_id 这类“只能改自己的书”的策略
create policy "Allow anon read" on books for select using (true);
create policy "Allow anon insert" on books for insert with check (true);
create policy "Allow anon update" on books for update using (true) with check (true);
create policy "Allow anon delete" on books for delete using (true);
