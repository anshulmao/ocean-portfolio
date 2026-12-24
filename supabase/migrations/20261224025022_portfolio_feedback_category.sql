-- Add structured reasons to private feedback; old clients/rows keep null.
-- No changes to existing roles, RLS, quotas or feedback grants.
alter table public.portfolio_feedback
  add column if not exists category text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.portfolio_feedback'::regclass and conname = 'portfolio_feedback_category_check') then
    alter table public.portfolio_feedback add constraint portfolio_feedback_category_check
      check (category is null or category in ('enjoyed','improvement','contact','other'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.portfolio_feedback'::regclass and conname = 'portfolio_feedback_contact_reply') then
    alter table public.portfolio_feedback add constraint portfolio_feedback_contact_reply
      check (category is distinct from 'contact' or
        (contact_consent and contact_email is not null and length(btrim(contact_email)) > 0));
  end if;
end $$;
