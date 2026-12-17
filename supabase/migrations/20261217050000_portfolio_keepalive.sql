create or replace function public.portfolio_keepalive()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select true $$;

revoke all on function public.portfolio_keepalive() from public, anon, authenticated;
grant execute on function public.portfolio_keepalive() to anon;
