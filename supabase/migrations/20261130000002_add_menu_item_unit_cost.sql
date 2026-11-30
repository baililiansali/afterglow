create table public.menu_item_costs (
  menu_item_id uuid primary key references public.menu_items(id) on delete cascade,
  unit_cost numeric(10, 2) not null check (unit_cost >= 0)
);

grant select, insert, update, delete on public.menu_item_costs to authenticated;
grant all on public.menu_item_costs to service_role;

alter table public.menu_item_costs enable row level security;

create policy "menu item costs admin access"
  on public.menu_item_costs
  for all
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

do $migration$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'menu_item_costs'
    ) then
    execute 'alter publication supabase_realtime add table public.menu_item_costs';
  end if;
end;
$migration$;
