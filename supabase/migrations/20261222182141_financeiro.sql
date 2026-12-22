-- Financeiro: pedido pago/nao pago, despesas, retiradas e saldo inicial do controle mensal.

alter table public.pedidos
  add column if not exists pago boolean not null default false;

-- Pedidos ja entregues antes deste campo existir entram como pagos; os pendentes, como nao pagos.
update public.pedidos
set pago = true
where status = 'entregue';

create or replace function public.atualizar_pago_pedido(
  p_tenant_id text,
  p_pedido_id uuid,
  p_pago boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_pedido_id is null then
    raise exception 'Pedido invalido.';
  end if;

  if p_pago is null then
    raise exception 'Informe se o pedido foi pago.';
  end if;

  update public.pedidos
  set pago = p_pago
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  return p_pedido_id;
end;
$$;

revoke execute on function public.atualizar_pago_pedido(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.atualizar_pago_pedido(text, uuid, boolean) to service_role;

create table if not exists public.financeiro_lancamentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null check (btrim(tenant_id) <> ''),
  tipo text not null check (tipo in ('despesa', 'retirada')),
  descricao text not null check (btrim(descricao) <> ''),
  data date not null,
  forma_pagamento text check (forma_pagamento is null or forma_pagamento in ('pix', 'dinheiro', 'credito', 'debito')),
  quantidade numeric(10, 3) not null default 1 check (quantidade > 0),
  valor_unitario numeric(12, 2) not null check (valor_unitario >= 0),
  valor_total numeric(14, 2) generated always as (round(quantidade * valor_unitario, 2)) stored,
  created_at timestamptz not null default now()
);

create index if not exists idx_financeiro_lancamentos_tenant_data
  on public.financeiro_lancamentos (tenant_id, data);

-- Mes em que o controle comeca no sistema e o saldo que veio de antes dele.
create table if not exists public.financeiro_config (
  tenant_id text primary key check (btrim(tenant_id) <> ''),
  mes_inicial date not null check (extract(day from mes_inicial) = 1),
  saldo_inicial numeric(14, 2) not null default 0
);

-- RLS ligado e sem politicas: so o service_role (usado pelo servidor do app) acessa.
alter table public.financeiro_lancamentos enable row level security;
alter table public.financeiro_config enable row level security;

revoke all on public.financeiro_lancamentos, public.financeiro_config from anon, authenticated;
grant select, insert, update, delete on public.financeiro_lancamentos, public.financeiro_config to service_role;
