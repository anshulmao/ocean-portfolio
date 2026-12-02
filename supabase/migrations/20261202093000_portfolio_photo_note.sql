alter table public.portfolio_photos
  add column if not exists note text check (length(note) <= 400);
