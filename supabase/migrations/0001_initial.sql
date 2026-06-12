create extension if not exists pgcrypto;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  url text,
  what_it_does text,
  pain_it_solves text,
  who_has_pain text,
  never_sound_like text,
  product_brain jsonb not null default '{}'::jsonb,
  enabled_autonomy_phase integer not null default 1 check (enabled_autonomy_phase between 1 and 3),
  eligible_autonomy_phase integer not null default 1 check (eligible_autonomy_phase between 1 and 3),
  autonomy_stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.founder_voice_examples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  source_label text,
  example_text text not null check (char_length(example_text) between 20 and 12000),
  created_at timestamptz not null default now()
);

create table public.platform_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('reddit')),
  access_token_ciphertext text,
  refresh_token_ciphertext text,
  token_fingerprint text,
  username text,
  connected_at timestamptz not null default now(),
  last_used timestamptz,
  revoked_at timestamptz,
  unique (user_id, platform)
);

create table public.known_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  url text,
  what_it_solves text not null check (char_length(what_it_solves) between 10 and 4000),
  audience text,
  relationship_disclosure text not null check (char_length(relationship_disclosure) between 3 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.oauth_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('reddit')),
  state_hash text not null unique,
  code_verifier_ciphertext text,
  redirect_uri text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.signals (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  signal_type text not null default 'founder_distribution_pain'
    check (signal_type in ('founder_distribution_pain', 'user_solution_pain')),
  matched_known_product_id uuid references public.known_products(id) on delete set null,
  connector_reason text,
  platform text not null check (platform in ('reddit', 'hacker_news')),
  post_url text not null,
  post_id text not null,
  post_content text not null,
  author_handle text,
  community text,
  intent_score double precision not null check (intent_score >= 0 and intent_score <= 1),
  pain_tags text[] not null default '{}',
  urgency text not null default 'medium' check (urgency in ('low', 'medium', 'high')),
  why text not null,
  status text not null default 'new' check (status in ('new', 'reviewing', 'drafted', 'posted', 'rejected', 'ignored')),
  created_at timestamptz not null default now(),
  unique (product_id, platform, post_id)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  signal_id uuid not null references public.signals(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  thread jsonb not null default '[]'::jsonb,
  status text not null default 'open' check (status in ('open', 'warm', 'posted', 'closed', 'rejected')),
  converted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (signal_id)
);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  signal_id uuid not null references public.signals(id) on delete cascade,
  draft_mode text not null default 'founder_distribution_help'
    check (draft_mode in ('founder_distribution_help', 'user_connector_question', 'user_direct_recommendation')),
  draft_text text not null check (char_length(draft_text) between 1 and 2000),
  platform_tone text,
  is_warm_moment boolean not null default false,
  includes_product_mention boolean not null default false,
  requires_manual_product_approval boolean not null default false,
  policy_violations text[] not null default '{}',
  reviewed boolean not null default false,
  approved boolean,
  edited_before_post boolean,
  auto_posted boolean not null default false,
  rejection_reason text,
  posted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.post_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  platform text not null check (platform in ('reddit', 'hacker_news')),
  thread_key text not null,
  draft_id uuid references public.drafts(id) on delete set null,
  status text not null check (status in ('attempted', 'succeeded', 'blocked', 'failed')),
  reason text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index products_user_idx on public.products(user_id);
create index voice_examples_product_idx on public.founder_voice_examples(product_id);
create index known_products_user_idx on public.known_products(user_id);
create index signals_product_created_idx on public.signals(product_id, created_at desc);
create index signals_type_idx on public.signals(signal_type);
create index signals_status_idx on public.signals(status);
create index conversations_product_idx on public.conversations(product_id);
create index drafts_signal_idx on public.drafts(signal_id);
create index drafts_conversation_idx on public.drafts(conversation_id);
create index analytics_product_created_idx on public.analytics_events(product_id, created_at desc);
create index post_attempts_safety_idx on public.post_attempts(user_id, platform, thread_key, created_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger products_touch_updated_at
before update on public.products
for each row execute function public.touch_updated_at();

create trigger known_products_touch_updated_at
before update on public.known_products
for each row execute function public.touch_updated_at();

create trigger conversations_touch_updated_at
before update on public.conversations
for each row execute function public.touch_updated_at();

alter table public.products enable row level security;
alter table public.founder_voice_examples enable row level security;
alter table public.platform_connections enable row level security;
alter table public.known_products enable row level security;
alter table public.oauth_states enable row level security;
alter table public.signals enable row level security;
alter table public.conversations enable row level security;
alter table public.drafts enable row level security;
alter table public.analytics_events enable row level security;
alter table public.post_attempts enable row level security;
alter table public.audit_logs enable row level security;

create policy products_owner_all on public.products
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy voice_owner_all on public.founder_voice_examples
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  );

create policy connections_owner_all on public.platform_connections
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy known_products_owner_all on public.known_products
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy oauth_states_owner_all on public.oauth_states
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy signals_owner_all on public.signals
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
    and (
      matched_known_product_id is null
      or exists (
        select 1 from public.known_products kp
        where kp.id = matched_known_product_id and kp.user_id = auth.uid()
      )
    )
  );

create policy conversations_owner_all on public.conversations
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  );

create policy drafts_owner_all on public.drafts
  using (
    exists (
      select 1
      from public.conversations c
      join public.products p on p.id = c.product_id
      where c.id = conversation_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conversations c
      join public.products p on p.id = c.product_id
      where c.id = conversation_id and p.user_id = auth.uid()
    )
  );

create policy analytics_owner_all on public.analytics_events
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  );

create policy post_attempts_owner_all on public.post_attempts
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.user_id = auth.uid()
    )
  );

create policy audit_logs_owner_select on public.audit_logs
  for select using (auth.uid() = user_id);
