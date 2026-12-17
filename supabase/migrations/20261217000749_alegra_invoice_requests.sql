begin;

create table public.alegra_invoice_requests (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id),
  client_id uuid not null,
  contract_id uuid,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  provider_id text check (provider_id ~ '^[1-9][0-9]{0,14}$'),
  submitted_at timestamptz,
  submitted_by uuid references public.profiles(id),
  check ((submitted_at is null) = (submitted_by is null)),
  check (submitted_at is null or provider_id is not null),
  foreign key (organization_id, client_id) references public.clients(organization_id, id),
  foreign key (organization_id, client_id, contract_id) references public.contracts(organization_id, client_id, id),
  unique (organization_id, provider_id)
);
create index alegra_invoice_requests_org_recent on public.alegra_invoice_requests (organization_id, created_at desc);
alter table public.alegra_invoice_requests enable row level security;
alter table public.alegra_invoice_requests force row level security;
revoke all on public.alegra_invoice_requests from public, anon, authenticated, service_role;
grant select on public.alegra_invoice_requests to authenticated;
grant select, insert, update on public.alegra_invoice_requests to service_role;
create policy alegra_invoice_requests_read on public.alegra_invoice_requests for select to authenticated
using (exists (
  select 1 from public.organization_memberships m
  where m.organization_id = alegra_invoice_requests.organization_id
    and m.user_id = (select auth.uid()) and m.is_active
    and m.role_id in ('admin','accountant')
));

commit;
