-- "Why we picked it": a short note from the buyer on each product page. Empty hides it. Safe to re-run.
alter table public.products add column if not exists picked_note text not null default '' check (char_length(picked_note) <= 500);
