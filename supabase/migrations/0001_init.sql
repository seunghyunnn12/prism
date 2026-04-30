-- Prism — initial schema (Phase 5: backend, auth, credits, billing).
--
-- Apply this once on a fresh Supabase project: paste into the SQL editor
-- (Supabase Studio → SQL Editor → New Query) and run.
--
-- Auth users are managed by Supabase Auth (auth.users). The tables here
-- carry the per-user product state.

-- =========================
-- profiles
-- =========================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  locale text default 'ko',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own"
  on public.profiles for update
  using (auth.uid() = id);

-- =========================
-- subscriptions
-- =========================
-- Mirrors Stripe state. Free users still have a row (plan='free') so
-- joins from credit_balances and usage_logs always resolve.
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text not null default 'free' check (
    status in ('free', 'trialing', 'active', 'past_due', 'canceled', 'incomplete')
  ),
  plan text not null default 'free' check (plan in ('free', 'pro', 'team')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "subscriptions read own" on public.subscriptions;
create policy "subscriptions read own"
  on public.subscriptions for select
  using (auth.uid() = user_id);

create index if not exists subscriptions_stripe_customer_idx
  on public.subscriptions(stripe_customer_id);

-- =========================
-- credit_balances
-- =========================
-- One row per user. `credits` is the live balance; `monthly_grant` is what
-- gets refilled on each billing cycle. Free plan grants are also tracked
-- here so the same code path handles both.
create table if not exists public.credit_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 0 check (credits >= 0),
  monthly_grant integer not null default 0,
  resets_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.credit_balances enable row level security;

drop policy if exists "credits read own" on public.credit_balances;
create policy "credits read own"
  on public.credit_balances for select
  using (auth.uid() = user_id);

-- =========================
-- usage_logs
-- =========================
-- Append-only audit trail. Stores token usage per provider call so we can
-- reconcile against Stripe billing and surface per-day spend in the UI.
create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id text not null check (provider_id in ('claude', 'chatgpt', 'gemini')),
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  credits_charged integer not null default 0,
  conversation_id text,
  message_id text,
  mode text check (mode in ('solo', 'parallel', 'debate', 'pipeline')),
  created_at timestamptz not null default now()
);

alter table public.usage_logs enable row level security;

drop policy if exists "usage_logs read own" on public.usage_logs;
create policy "usage_logs read own"
  on public.usage_logs for select
  using (auth.uid() = user_id);

create index if not exists usage_logs_user_created_idx
  on public.usage_logs(user_id, created_at desc);

-- =========================
-- triggers
-- =========================
-- On signup: create profile + free credit allocation + free-plan
-- subscription row. Uses SECURITY DEFINER so the trigger can write to
-- public tables even though the new user doesn't have RLS-granted access
-- yet.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email));

  insert into public.subscriptions (user_id, status, plan)
  values (new.id, 'free', 'free')
  on conflict (user_id) do nothing;

  -- Free plan: 100 credits per 30-day window.
  insert into public.credit_balances (user_id, credits, monthly_grant, resets_at)
  values (new.id, 100, 100, now() + interval '30 days')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================
-- credit deduction RPC
-- =========================
-- Atomically debit credits. Returns the new balance, or NULL if the user
-- doesn't have enough credits (caller treats NULL as 'insufficient'). Uses
-- a single UPDATE with a WHERE guard to avoid TOCTOU between read and write.
create or replace function public.consume_credits(amount integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining integer;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'consume_credits: not authenticated';
  end if;
  if amount <= 0 then
    raise exception 'consume_credits: amount must be positive';
  end if;

  update public.credit_balances
     set credits = credits - amount,
         updated_at = now()
   where user_id = uid
     and credits >= amount
   returning credits into remaining;

  return remaining; -- NULL if no row updated (insufficient balance)
end;
$$;

grant execute on function public.consume_credits(integer) to authenticated;

-- =========================
-- updated_at touchups
-- =========================
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists subscriptions_touch_updated on public.subscriptions;
create trigger subscriptions_touch_updated
  before update on public.subscriptions
  for each row execute function public.touch_updated_at();

drop trigger if exists credits_touch_updated on public.credit_balances;
create trigger credits_touch_updated
  before update on public.credit_balances
  for each row execute function public.touch_updated_at();
