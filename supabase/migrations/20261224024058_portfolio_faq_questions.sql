create table if not exists public.portfolio_faq_questions (
  id uuid primary key,
  created_at timestamptz not null default now(),
  question text not null check (length(question) between 1 and 600),
  answer text check (length(answer) <= 8000),
  status text not null default 'pending' check (status in ('pending', 'complete', 'failed', 'cancelled')),
  feedback text check (feedback in ('up', 'down')),
  model text not null,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_usd numeric check (cost_usd >= 0)
);

create index if not exists portfolio_faq_questions_created_at on public.portfolio_faq_questions (created_at desc);
alter table public.portfolio_faq_questions enable row level security;
revoke all on public.portfolio_faq_questions from public, anon, authenticated, service_role;
grant select, insert, update on public.portfolio_faq_questions to service_role;
