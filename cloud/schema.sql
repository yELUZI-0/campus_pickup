-- 联网版的数据库。每张表一行存一条记录，内容在 data 里。
-- 所有表都不允许网页直接访问，只有云函数能读写。

create table if not exists public.app_state (
  id int primary key check (id = 1),
  version bigint not null default 0,   -- 每改一次加 1
  next_no int not null default 1001,   -- 下一个订单编号
  next_due bigint not null default 0,  -- 下一次要自动提醒或取消的时间（毫秒）
  settings jsonb not null default '{}',
  code_hash text not null              -- 测试口令的 SHA-256，不存原文
);
create table if not exists public.app_users   (id text primary key, data jsonb not null);
create table if not exists public.app_orders  (id text primary key, data jsonb not null);
create table if not exists public.app_ledger  (id text primary key, data jsonb not null);
create table if not exists public.app_notices (id text primary key, data jsonb not null);
create table if not exists public.app_photos  (id text primary key, data jsonb not null);

alter table public.app_state   enable row level security;
alter table public.app_users   enable row level security;
alter table public.app_orders  enable row level security;
alter table public.app_ledger  enable row level security;
alter table public.app_notices enable row level security;
alter table public.app_photos  enable row level security;

revoke all on public.app_state, public.app_users, public.app_orders, public.app_ledger, public.app_notices, public.app_photos from public, anon, authenticated;
grant select, insert, update, delete on public.app_state, public.app_users, public.app_orders, public.app_ledger, public.app_notices, public.app_photos to service_role;

-- 一次取出全部数据。口令不对返回 {"bad": true}；没有变化返回 {"same": true}
create or replace function public.load_state(p_hash text, p_version bigint, p_now bigint) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare st public.app_state%rowtype;
begin
  select * into st from app_state where id = 1;
  if not found or st.code_hash <> p_hash then return jsonb_build_object('bad', true); end if;
  if st.version = p_version and p_now < st.next_due then return jsonb_build_object('same', true, 'version', st.version); end if;
  return jsonb_build_object(
    'version', st.version, 'nextNo', st.next_no, 'settings', st.settings,
    'users',   (select coalesce(jsonb_agg(data order by id), '[]') from app_users),
    -- 版本和明细用同一个快照。历史记录限量，未结订单和待处理问题始终可见。
    'orders', (select coalesce(jsonb_agg(data order by no desc), '[]') from (
      select data, (data->>'no')::int as no,
             row_number() over (order by (data->>'no')::int desc) as pos
      from app_orders
    ) t where pos <= 500 or data->>'status' in ('waiting', 'accepted')
        or data #>> '{issue,resolved}' = 'false'),
    'ledger',  (select coalesce(jsonb_agg(data order by id desc), '[]') from (select id, data from app_ledger order by id desc limit 1000) t),
    'notices', (select coalesce(jsonb_agg(data order by id desc), '[]') from app_notices));
end $$;

-- 一次写入全部改动。如果读取之后别人先改了，就什么都不写，返回 0，由云函数重新算一遍
create or replace function public.commit_state(p_version bigint, p_next_no int, p_settings jsonb, p_next_due bigint, p_wipe boolean, p_changes jsonb) returns bigint
language plpgsql security invoker set search_path = public, pg_temp as $$
declare v bigint; k text;
begin
  update app_state set version = version + 1, next_no = p_next_no, settings = p_settings, next_due = p_next_due
    where id = 1 and version = p_version returning version into v;
  if not found then return 0; end if;
  foreach k in array array['users', 'orders', 'ledger', 'notices', 'photos'] loop
    if p_wipe then execute format('delete from %I', 'app_' || k); end if;
    execute format('delete from %I where id in (select jsonb_array_elements_text($1))', 'app_' || k) using coalesce(p_changes->k->'del', '[]');
    execute format('insert into %I (id, data) select x->>''id'', x from jsonb_array_elements($1) x on conflict (id) do update set data = excluded.data', 'app_' || k)
      using coalesce(p_changes->k->'set', '[]');
  end loop;
  delete from app_photos where id not in (select id from app_photos order by id desc limit 100); -- 只留最近 100 张照片
  return v;
end $$;

-- 这两个函数也只给云函数用
revoke execute on function public.load_state(text, bigint, bigint), public.commit_state(bigint, int, jsonb, bigint, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.load_state(text, bigint, bigint), public.commit_state(bigint, int, jsonb, bigint, boolean, jsonb) to service_role;
