-- Categories a recipe can be filtered by. Values come from the fixed lists in
-- src/lib/categories.ts (cuisine is open-ended). Additive: old code ignores them.
alter table public.recipes
  add column meals text[] not null default '{}',
  add column cuisines text[] not null default '{}',
  add column diets text[] not null default '{}',
  add column mains text[] not null default '{}';

-- Cookbooks: collections a person builds from their own recipes. A recipe can
-- be in many. Visibility mirrors recipes so cookbooks can be shared later.
create table public.cookbooks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text,
  visibility public.recipe_visibility not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cookbooks_owner_idx on public.cookbooks (owner_id);
create trigger cookbooks_touch before update on public.cookbooks
  for each row execute function public.touch_updated_at();

create table public.cookbook_recipes (
  cookbook_id uuid not null references public.cookbooks(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (cookbook_id, recipe_id)
);
create index cookbook_recipes_recipe_idx on public.cookbook_recipes (recipe_id);

alter table public.cookbooks enable row level security;
alter table public.cookbook_recipes enable row level security;

create policy "read own or shared cookbooks" on public.cookbooks for select
  using (owner_id = (select auth.uid()) or visibility in ('public', 'unlisted'));
create policy "insert own cookbooks" on public.cookbooks for insert
  with check (owner_id = (select auth.uid()));
create policy "update own cookbooks" on public.cookbooks for update
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own cookbooks" on public.cookbooks for delete
  using (owner_id = (select auth.uid()));

-- Entries are visible wherever their cookbook is; only the cookbook's owner
-- changes them, and only with recipes they can see.
create policy "read entries of visible cookbooks" on public.cookbook_recipes for select
  using (exists (select 1 from public.cookbooks c where c.id = cookbook_id));
create policy "add to own cookbooks" on public.cookbook_recipes for insert
  with check (
    exists (select 1 from public.cookbooks c where c.id = cookbook_id and c.owner_id = (select auth.uid()))
    and exists (select 1 from public.recipes r where r.id = recipe_id)
  );
create policy "reorder own cookbooks" on public.cookbook_recipes for update
  using (exists (select 1 from public.cookbooks c where c.id = cookbook_id and c.owner_id = (select auth.uid())));
create policy "remove from own cookbooks" on public.cookbook_recipes for delete
  using (exists (select 1 from public.cookbooks c where c.id = cookbook_id and c.owner_id = (select auth.uid())));
