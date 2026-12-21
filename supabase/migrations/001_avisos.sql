-- Servidor de avisos de Entreno (Supabase). Ejecuta esto en tu proyecto y despliega supabase/functions/avisos sin verificación JWT.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.push_config (key text primary key, value text not null);
create table public.push_subs (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table public.push_jobs (
  id bigserial primary key,
  sub_id uuid not null references public.push_subs(id) on delete cascade,
  send_at timestamptz not null,
  kind text not null check (kind in ('rest', 'train', 'mob', 'week', 'test'))
);
create index push_jobs_send_at on public.push_jobs (send_at);
create index push_jobs_sub on public.push_jobs (sub_id, kind);
alter table public.push_config enable row level security;
alter table public.push_subs enable row level security;
alter table public.push_jobs enable row level security;
revoke all on public.push_config, public.push_subs, public.push_jobs from anon, authenticated;
revoke all on sequence public.push_jobs_id_seq from anon, authenticated;
insert into public.push_config (key, value) values ('cron', encode(extensions.gen_random_bytes(32), 'hex'));

-- Cambia TU_PROYECTO por la referencia de tu proyecto
select cron.schedule('avisos-tick', '10 seconds', $$
  select net.http_post(url := 'https://TU_PROYECTO.supabase.co/functions/v1/avisos', body := '{"op":"tick"}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select value from public.push_config where key = 'cron')), timeout_milliseconds := 30000)
  where exists (select 1 from public.push_jobs where send_at <= now() + interval '10 seconds');
$$);

-- Límite de altas por IP: solo el hash de la IP, borrado a las 24 h
create table public.push_rate (ip_hash text not null, at timestamptz not null default now());
create index push_rate_ip on public.push_rate (ip_hash, at);
alter table public.push_rate enable row level security;
revoke all on public.push_rate from anon, authenticated;

-- Copia cifrada de extremo a extremo: el servidor guarda un texto que no puede leer
create table public.cloud_backups (
  vault_id text primary key check (vault_id ~ '^[0-9a-f]{64}$'),
  wt_hash text not null,
  data text not null check (length(data) <= 8000000),
  updated_at timestamptz not null default now()
);
alter table public.cloud_backups enable row level security;
revoke all on public.cloud_backups from anon, authenticated;
