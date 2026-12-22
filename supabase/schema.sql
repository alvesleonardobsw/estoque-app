create extension if not exists pgcrypto;

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  nome text not null,
  telefone text,
  endereco text,
  created_at timestamptz not null default now()
);

-- RLS ligado e sem políticas: só o service_role (usado pelo servidor do app) acessa as tabelas.
alter table public.clientes enable row level security;

drop policy if exists "Permitir leitura de clientes" on public.clientes;

drop policy if exists "Permitir criacao de clientes" on public.clientes;

drop policy if exists "Permitir atualizacao de clientes" on public.clientes;

drop policy if exists "Permitir exclusao de clientes" on public.clientes;

create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  nome text not null,
  sabor text not null default 'frango',
  preco numeric(10, 2) not null check (preco >= 0),
  ativo boolean not null default true,
  preco_variavel boolean not null default false,
  estoque_atual integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.produtos
  add column if not exists ativo boolean not null default true;

alter table public.produtos
  add column if not exists sabor text;

-- Preço definido em cada pedido (ex.: empadão na travessa); esses produtos não controlam estoque.
alter table public.produtos
  add column if not exists preco_variavel boolean not null default false;

update public.produtos
set sabor = 'frango'
where sabor is null;

alter table public.produtos
  alter column sabor set default 'frango';

alter table public.produtos
  alter column sabor set not null;

alter table public.produtos
  drop constraint if exists produtos_sabor_check;

alter table public.produtos
  add constraint produtos_sabor_check
  check (sabor in ('frango', 'carne', 'palmito', 'calabresa', 'camarao'));

alter table public.produtos
  drop constraint if exists produtos_estoque_atual_check;

alter table public.produtos enable row level security;

drop policy if exists "Permitir leitura de produtos" on public.produtos;

drop policy if exists "Permitir criacao de produtos" on public.produtos;

drop policy if exists "Permitir atualizacao de produtos" on public.produtos;

drop policy if exists "Permitir exclusao de produtos" on public.produtos;

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  cliente_id uuid not null references public.clientes (id),
  status text not null default 'pendente' check (status in ('pendente', 'entregue')),
  data_entrega_prevista date,
  data_entrega timestamptz,
  total numeric(12, 2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now()
);

alter table public.pedidos
  add column if not exists status text not null default 'pendente';

alter table public.pedidos
  add column if not exists data_entrega timestamptz;

alter table public.pedidos
  add column if not exists data_entrega_prevista date;

alter table public.pedidos
  add column if not exists forma_pagamento text;

alter table public.pedidos
  drop constraint if exists pedidos_forma_pagamento_check;

alter table public.pedidos
  add constraint pedidos_forma_pagamento_check
  check (forma_pagamento is null or forma_pagamento in ('pix', 'dinheiro', 'credito', 'debito'));

create table if not exists public.pedido_itens (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  quantidade integer not null check (quantidade > 0),
  preco_unitario numeric(10, 2) not null check (preco_unitario >= 0),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  created_at timestamptz not null default now()
);

-- Travessa cobrada pelo peso, em kg (nulo nos demais itens e nas travessas antigas, com valor digitado).
-- So peso_total nulo = falta pesar: o item fica com valor 0 ate o pedido ser editado.
alter table public.pedido_itens
  add column if not exists peso_travessa numeric(8, 3),
  add column if not exists peso_total numeric(8, 3),
  add column if not exists preco_kg numeric(10, 2);

alter table public.pedido_itens
  drop constraint if exists pedido_itens_pesos_check;

alter table public.pedido_itens
  add constraint pedido_itens_pesos_check
  check (
    (peso_travessa is null and peso_total is null and preco_kg is null)
    or (
      peso_travessa is not null and preco_kg is not null
      and peso_travessa > 0 and preco_kg > 0
      and (peso_total is null or peso_total > peso_travessa)
    )
  );

create table if not exists public.estoque_movimentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  produto_id uuid not null references public.produtos (id),
  pedido_id uuid references public.pedidos (id) on delete set null,
  tipo text not null check (tipo in ('entrada', 'saida')),
  quantidade integer not null check (quantidade > 0),
  observacao text,
  created_at timestamptz not null default now()
);

alter table public.clientes
  add column if not exists tenant_id text;

update public.clientes
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.clientes
  alter column tenant_id set not null;

alter table public.produtos
  add column if not exists tenant_id text;

update public.produtos
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.produtos
  alter column tenant_id set not null;

alter table public.pedidos
  add column if not exists tenant_id text;

update public.pedidos
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.pedidos
  alter column tenant_id set not null;

alter table public.pedido_itens
  add column if not exists tenant_id text;

update public.pedido_itens pi
set tenant_id = p.tenant_id
from public.pedidos p
where pi.pedido_id = p.id
  and (pi.tenant_id is null or btrim(pi.tenant_id) = '');

update public.pedido_itens
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.pedido_itens
  alter column tenant_id set not null;

alter table public.estoque_movimentos
  add column if not exists tenant_id text;

update public.estoque_movimentos em
set tenant_id = coalesce(
  (select p.tenant_id from public.pedidos p where p.id = em.pedido_id),
  (select pr.tenant_id from public.produtos pr where pr.id = em.produto_id),
  'ledaempadas'
)
where em.tenant_id is null or btrim(em.tenant_id) = '';

update public.estoque_movimentos
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.estoque_movimentos
  alter column tenant_id set not null;

create index if not exists idx_clientes_tenant_id on public.clientes (tenant_id);
create index if not exists idx_produtos_tenant_id on public.produtos (tenant_id);
create index if not exists idx_pedidos_tenant_id on public.pedidos (tenant_id);
create index if not exists idx_pedido_itens_tenant_id on public.pedido_itens (tenant_id);
create index if not exists idx_estoque_movimentos_tenant_id on public.estoque_movimentos (tenant_id);

alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;
alter table public.estoque_movimentos enable row level security;

drop policy if exists "Permitir leitura de pedidos" on public.pedidos;

drop policy if exists "Permitir leitura de pedido_itens" on public.pedido_itens;

drop policy if exists "Permitir leitura de estoque_movimentos" on public.estoque_movimentos;

drop function if exists public.registrar_pedido(uuid, jsonb);

-- Travessa: valor = (peso total - peso da travessa) x preco do produto de 1kg do mesmo sabor,
-- achado pelo nome ("Empadão de Carne na Travessa" -> "Empadão de Carne 1kg").
-- Sem o peso total (ainda nao pesou), o valor e 0 e o pedido e editado depois.
-- A mesma conta aparece no formulario (src/lib/travessa.ts); a que vale e esta.
create or replace function public.calcular_travessa(
  p_tenant_id text,
  p_nome text,
  p_item jsonb,
  out peso_travessa numeric,
  out peso_total numeric,
  out preco_kg numeric,
  out valor numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_nome_kg text := regexp_replace(btrim(p_nome), '\s+na\s+travessa$', '', 'i') || ' 1kg';
begin
  peso_travessa := round(nullif(p_item ->> 'peso_travessa', '')::numeric, 3);
  peso_total := round(nullif(p_item ->> 'peso_total', '')::numeric, 3);

  if peso_travessa is null or peso_travessa <= 0 then
    raise exception 'Informe o peso da travessa de "%".', p_nome;
  end if;

  if peso_total <= peso_travessa then
    raise exception 'O peso total de "%" precisa ser maior que o peso da travessa.', p_nome;
  end if;

  if greatest(peso_travessa, peso_total) > 50 then
    raise exception 'Informe os pesos de "%" em kg (ex.: 3,750).', p_nome;
  end if;

  if (p_item ->> 'quantidade')::integer <> 1 then
    raise exception 'Cada travessa precisa ser um item do pedido, com o proprio peso.';
  end if;

  select p.preco
  into preco_kg
  from public.produtos p
  where p.tenant_id = p_tenant_id
    and p.ativo
    and not p.preco_variavel
    and p.preco > 0
    and lower(regexp_replace(btrim(p.nome), '\s+', ' ', 'g')) = lower(regexp_replace(v_nome_kg, '\s+', ' ', 'g'))
  order by p.created_at desc
  limit 1;

  if preco_kg is null then
    raise exception 'Cadastre o produto "%" com preco para calcular a travessa.', v_nome_kg;
  end if;

  if peso_total is null then
    valor := 0;
    return;
  end if;

  valor := round((peso_total - peso_travessa) * preco_kg, 2);
  if valor <= 0 then
    raise exception 'O peso liquido de "%" e pequeno demais para calcular o valor.', p_nome;
  end if;
end;
$$;

revoke execute on function public.calcular_travessa(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.calcular_travessa(text, text, jsonb) to service_role;

create or replace function public.registrar_pedido(p_tenant_id text, p_cliente_id uuid, p_itens jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pedido_id uuid;
  v_item jsonb;
  v_produto_id uuid;
  v_quantidade integer;
  v_preco numeric(10, 2);
  v_preco_variavel boolean;
  v_nome text;
  v_travessa record;
  v_total numeric(12, 2) := 0;
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_cliente_id is null then
    raise exception 'Cliente invalido.';
  end if;

  if p_itens is null
    or jsonb_typeof(p_itens) <> 'array'
    or jsonb_array_length(p_itens) = 0 then
    raise exception 'Informe ao menos um item no pedido.';
  end if;

  perform 1
  from public.clientes
  where id = p_cliente_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Cliente nao encontrado para esta conta.';
  end if;

  insert into public.pedidos (tenant_id, cliente_id, total)
  values (p_tenant_id, p_cliente_id, 0)
  returning id into v_pedido_id;

  for v_item in
    select value from jsonb_array_elements(p_itens)
  loop
    v_produto_id := (v_item ->> 'produto_id')::uuid;
    v_quantidade := (v_item ->> 'quantidade')::integer;

    if v_produto_id is null or v_quantidade is null or v_quantidade <= 0 then
      raise exception 'Item de pedido invalido.';
    end if;

    select preco, preco_variavel, nome
    into v_preco, v_preco_variavel, v_nome
    from public.produtos
    where id = v_produto_id
      and tenant_id = p_tenant_id
    limit 1;

    if not found then
      raise exception 'Produto nao encontrado.';
    end if;

    select null::numeric as peso_travessa, null::numeric as peso_total, null::numeric as preco_kg, null::numeric as valor
    into v_travessa;

    if v_preco_variavel then
      select * into v_travessa from public.calcular_travessa(p_tenant_id, v_nome, v_item);
      v_preco := v_travessa.valor;
    end if;

    insert into public.pedido_itens (
      pedido_id,
      tenant_id,
      produto_id,
      quantidade,
      preco_unitario,
      subtotal,
      peso_travessa,
      peso_total,
      preco_kg
    )
    values (
      v_pedido_id,
      p_tenant_id,
      v_produto_id,
      v_quantidade,
      v_preco,
      v_preco * v_quantidade,
      v_travessa.peso_travessa,
      v_travessa.peso_total,
      v_travessa.preco_kg
    );

    v_total := v_total + (v_preco * v_quantidade);
  end loop;

  update public.pedidos
  set total = v_total
  where id = v_pedido_id
    and tenant_id = p_tenant_id;

  return v_pedido_id;
end;
$$;

revoke execute on function public.registrar_pedido(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.registrar_pedido(text, uuid, jsonb) to service_role;

drop function if exists public.atualizar_pedido(uuid, uuid, jsonb);

create or replace function public.atualizar_pedido(
  p_tenant_id text,
  p_pedido_id uuid,
  p_cliente_id uuid,
  p_itens jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_produto_id uuid;
  v_quantidade integer;
  v_preco numeric(10, 2);
  v_preco_variavel boolean;
  v_nome text;
  v_travessa record;
  v_total numeric(12, 2) := 0;
  v_item_antigo record;
  v_status_atual text;
  v_travessas_antigas jsonb;
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_pedido_id is null then
    raise exception 'Pedido invalido.';
  end if;

  if p_cliente_id is null then
    raise exception 'Cliente invalido.';
  end if;

  if p_itens is null
    or jsonb_typeof(p_itens) <> 'array'
    or jsonb_array_length(p_itens) = 0 then
    raise exception 'Informe ao menos um item no pedido.';
  end if;

  perform 1
  from public.clientes
  where id = p_cliente_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Cliente nao encontrado para esta conta.';
  end if;

  perform 1
  from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  select status
  into v_status_atual
  from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  if v_status_atual = 'entregue' then
    for v_item_antigo in
      select pi.produto_id, pi.quantidade
      from public.pedido_itens pi
      join public.produtos pr on pr.id = pi.produto_id
      where pi.pedido_id = p_pedido_id
        and pi.tenant_id = p_tenant_id
        and not pr.preco_variavel
    loop
      update public.produtos
      set estoque_atual = estoque_atual + v_item_antigo.quantidade
      where id = v_item_antigo.produto_id
        and tenant_id = p_tenant_id;

      insert into public.estoque_movimentos (
        produto_id,
        pedido_id,
        tenant_id,
        tipo,
        quantidade,
        observacao
      )
      values (
        v_item_antigo.produto_id,
        p_pedido_id,
        p_tenant_id,
        'entrada',
        v_item_antigo.quantidade,
        'Devolucao por alteracao de pedido entregue'
      );
    end loop;
  end if;

  -- Travessas de antes do calculo por peso: sem pesos novos, mantem o valor que ja tinham.
  select coalesce(jsonb_object_agg(pi.produto_id::text, pi.preco_unitario), '{}'::jsonb)
  into v_travessas_antigas
  from public.pedido_itens pi
  join public.produtos pr on pr.id = pi.produto_id
  where pi.pedido_id = p_pedido_id
    and pi.tenant_id = p_tenant_id
    and pr.preco_variavel
    and pi.peso_travessa is null;

  delete from public.pedido_itens
  where pedido_id = p_pedido_id
    and tenant_id = p_tenant_id;

  for v_item in
    select value from jsonb_array_elements(p_itens)
  loop
    v_produto_id := (v_item ->> 'produto_id')::uuid;
    v_quantidade := (v_item ->> 'quantidade')::integer;

    if v_produto_id is null or v_quantidade is null or v_quantidade <= 0 then
      raise exception 'Item de pedido invalido.';
    end if;

    select preco, preco_variavel, nome
    into v_preco, v_preco_variavel, v_nome
    from public.produtos
    where id = v_produto_id
      and tenant_id = p_tenant_id
    limit 1;

    if not found then
      raise exception 'Produto nao encontrado.';
    end if;

    select null::numeric as peso_travessa, null::numeric as peso_total, null::numeric as preco_kg, null::numeric as valor
    into v_travessa;

    if v_preco_variavel then
      if nullif(v_item ->> 'peso_travessa', '') is null
        and nullif(v_item ->> 'peso_total', '') is null
        and v_travessas_antigas ? v_produto_id::text then
        v_preco := (v_travessas_antigas ->> v_produto_id::text)::numeric(10, 2);
      else
        select * into v_travessa from public.calcular_travessa(p_tenant_id, v_nome, v_item);
        v_preco := v_travessa.valor;
      end if;
    end if;

    insert into public.pedido_itens (
      pedido_id,
      tenant_id,
      produto_id,
      quantidade,
      preco_unitario,
      subtotal,
      peso_travessa,
      peso_total,
      preco_kg
    )
    values (
      p_pedido_id,
      p_tenant_id,
      v_produto_id,
      v_quantidade,
      v_preco,
      v_preco * v_quantidade,
      v_travessa.peso_travessa,
      v_travessa.peso_total,
      v_travessa.preco_kg
    );

    v_total := v_total + (v_preco * v_quantidade);
  end loop;

  if v_status_atual = 'entregue' then
    for v_item_antigo in
      select pi.produto_id, pi.quantidade
      from public.pedido_itens pi
      join public.produtos pr on pr.id = pi.produto_id
      where pi.pedido_id = p_pedido_id
        and pi.tenant_id = p_tenant_id
        and not pr.preco_variavel
    loop
      update public.produtos
      set estoque_atual = estoque_atual - v_item_antigo.quantidade
      where id = v_item_antigo.produto_id
        and tenant_id = p_tenant_id;

      insert into public.estoque_movimentos (
        produto_id,
        pedido_id,
        tenant_id,
        tipo,
        quantidade,
        observacao
      )
      values (
        v_item_antigo.produto_id,
        p_pedido_id,
        p_tenant_id,
        'saida',
        v_item_antigo.quantidade,
        'Baixa por alteracao de pedido entregue'
      );
    end loop;
  end if;

  update public.pedidos
  set cliente_id = p_cliente_id,
      total = v_total
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  return p_pedido_id;
end;
$$;

revoke execute on function public.atualizar_pedido(text, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_pedido(text, uuid, uuid, jsonb) to service_role;

drop function if exists public.excluir_pedido(uuid);

create or replace function public.excluir_pedido(p_tenant_id text, p_pedido_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_status_atual text;
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_pedido_id is null then
    raise exception 'Pedido invalido.';
  end if;

  perform 1
  from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  select status
  into v_status_atual
  from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  if v_status_atual = 'entregue' then
    for v_item in
      select pi.produto_id, pi.quantidade
      from public.pedido_itens pi
      join public.produtos pr on pr.id = pi.produto_id
      where pi.pedido_id = p_pedido_id
        and pi.tenant_id = p_tenant_id
        and not pr.preco_variavel
    loop
      update public.produtos
      set estoque_atual = estoque_atual + v_item.quantidade
      where id = v_item.produto_id
        and tenant_id = p_tenant_id;

      insert into public.estoque_movimentos (
        produto_id,
        pedido_id,
        tenant_id,
        tipo,
        quantidade,
        observacao
      )
      values (
        v_item.produto_id,
        p_pedido_id,
        p_tenant_id,
        'entrada',
        v_item.quantidade,
        'Devolucao por exclusao de pedido entregue'
      );
    end loop;
  end if;

  delete from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  return true;
end;
$$;

revoke execute on function public.excluir_pedido(text, uuid) from public, anon, authenticated;
grant execute on function public.excluir_pedido(text, uuid) to service_role;

drop function if exists public.atualizar_data_entrega_prevista_pedido(uuid, date);

create or replace function public.atualizar_data_entrega_prevista_pedido(
  p_tenant_id text,
  p_pedido_id uuid,
  p_data_entrega_prevista date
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

  update public.pedidos
  set data_entrega_prevista = p_data_entrega_prevista
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  return p_pedido_id;
end;
$$;

revoke execute on function public.atualizar_data_entrega_prevista_pedido(text, uuid, date) from public, anon, authenticated;
grant execute on function public.atualizar_data_entrega_prevista_pedido(text, uuid, date) to service_role;

create or replace function public.atualizar_forma_pagamento_pedido(
  p_tenant_id text,
  p_pedido_id uuid,
  p_forma_pagamento text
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

  update public.pedidos
  set forma_pagamento = p_forma_pagamento
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  return p_pedido_id;
end;
$$;

revoke execute on function public.atualizar_forma_pagamento_pedido(text, uuid, text) from public, anon, authenticated;
grant execute on function public.atualizar_forma_pagamento_pedido(text, uuid, text) to service_role;

drop function if exists public.atualizar_status_pedido(uuid, text);

create or replace function public.atualizar_status_pedido(
  p_tenant_id text,
  p_pedido_id uuid,
  p_status text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status_atual text;
  v_item record;
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_pedido_id is null then
    raise exception 'Pedido invalido.';
  end if;

  if p_status not in ('pendente', 'entregue') then
    raise exception 'Status invalido.';
  end if;

  select status
  into v_status_atual
  from public.pedidos
  where id = p_pedido_id
    and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Pedido nao encontrado.';
  end if;

  if v_status_atual <> p_status then
    if v_status_atual = 'pendente' and p_status = 'entregue' then
      for v_item in
        select pi.produto_id, pi.quantidade
        from public.pedido_itens pi
        join public.produtos pr on pr.id = pi.produto_id
        where pi.pedido_id = p_pedido_id
          and pi.tenant_id = p_tenant_id
          and not pr.preco_variavel
      loop
        update public.produtos
        set estoque_atual = estoque_atual - v_item.quantidade
        where id = v_item.produto_id
          and tenant_id = p_tenant_id;

        insert into public.estoque_movimentos (
          produto_id,
          pedido_id,
          tenant_id,
          tipo,
          quantidade,
          observacao
        )
        values (
          v_item.produto_id,
          p_pedido_id,
          p_tenant_id,
          'saida',
          v_item.quantidade,
          'Baixa por entrega de pedido'
        );
      end loop;
    elsif v_status_atual = 'entregue' and p_status = 'pendente' then
      for v_item in
        select pi.produto_id, pi.quantidade
        from public.pedido_itens pi
        join public.produtos pr on pr.id = pi.produto_id
        where pi.pedido_id = p_pedido_id
          and pi.tenant_id = p_tenant_id
          and not pr.preco_variavel
      loop
        update public.produtos
        set estoque_atual = estoque_atual + v_item.quantidade
        where id = v_item.produto_id
          and tenant_id = p_tenant_id;

        insert into public.estoque_movimentos (
          produto_id,
          pedido_id,
          tenant_id,
          tipo,
          quantidade,
          observacao
        )
        values (
          v_item.produto_id,
          p_pedido_id,
          p_tenant_id,
          'entrada',
          v_item.quantidade,
          'Devolucao por retorno do pedido para pendente'
        );
      end loop;
    end if;
  end if;

  update public.pedidos
  set
    status = p_status,
    data_entrega = case
      when p_status = 'entregue' then now()
      else null
    end
  where id = p_pedido_id
    and tenant_id = p_tenant_id;

  return p_pedido_id;
end;
$$;

revoke execute on function public.atualizar_status_pedido(text, uuid, text) from public, anon, authenticated;
grant execute on function public.atualizar_status_pedido(text, uuid, text) to service_role;

create table if not exists public.precificacao_produtos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  nome text not null,
  preco_venda numeric(10, 2),
  created_at timestamptz not null default now()
);

create table if not exists public.precificacao_ingredientes (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  produto_id uuid not null references public.precificacao_produtos (id) on delete cascade,
  tipo text not null default 'ingrediente',
  nome text not null,
  quantidade text not null,
  custo numeric(10, 2) not null check (custo >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.precificacao_custos_base (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  tipo text not null default 'ingrediente',
  nome text not null,
  unidade_padrao text,
  custo_padrao numeric(10, 2) not null check (custo_padrao >= 0),
  created_at timestamptz not null default now()
);

alter table public.precificacao_produtos
  add column if not exists tenant_id text;

update public.precificacao_produtos
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

alter table public.precificacao_produtos
  alter column tenant_id set not null;

alter table public.precificacao_ingredientes
  add column if not exists tenant_id text;

alter table public.precificacao_ingredientes
  add column if not exists tipo text;

update public.precificacao_ingredientes pi
set tenant_id = pp.tenant_id
from public.precificacao_produtos pp
where pi.produto_id = pp.id
  and (pi.tenant_id is null or btrim(pi.tenant_id) = '');

update public.precificacao_ingredientes
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

update public.precificacao_ingredientes
set tipo = 'ingrediente'
where tipo is null or btrim(tipo) = '';

alter table public.precificacao_ingredientes
  alter column tenant_id set not null;

alter table public.precificacao_ingredientes
  alter column tipo set not null;

alter table public.precificacao_ingredientes
  alter column tipo set default 'ingrediente';

alter table public.precificacao_ingredientes
  drop constraint if exists precificacao_ingredientes_tipo_check;

alter table public.precificacao_ingredientes
  add constraint precificacao_ingredientes_tipo_check
  check (tipo in ('ingrediente', 'embalagem', 'gas', 'energia', 'mao_obra', 'outro'));

alter table public.precificacao_custos_base
  add column if not exists tenant_id text;

alter table public.precificacao_custos_base
  add column if not exists tipo text;

alter table public.precificacao_custos_base
  add column if not exists unidade_padrao text;

alter table public.precificacao_custos_base
  add column if not exists custo_padrao numeric(10, 2);

update public.precificacao_custos_base
set tenant_id = 'ledaempadas'
where tenant_id is null or btrim(tenant_id) = '';

update public.precificacao_custos_base
set tipo = 'ingrediente'
where tipo is null or btrim(tipo) = '';

update public.precificacao_custos_base
set custo_padrao = 0
where custo_padrao is null;

alter table public.precificacao_custos_base
  alter column tenant_id set not null;

alter table public.precificacao_custos_base
  alter column tipo set not null;

alter table public.precificacao_custos_base
  alter column tipo set default 'ingrediente';

alter table public.precificacao_custos_base
  alter column custo_padrao set not null;

alter table public.precificacao_custos_base
  drop constraint if exists precificacao_custos_base_tipo_check;

alter table public.precificacao_custos_base
  add constraint precificacao_custos_base_tipo_check
  check (tipo in ('ingrediente', 'embalagem', 'gas', 'energia', 'mao_obra', 'outro'));

alter table public.precificacao_custos_base
  drop constraint if exists precificacao_custos_base_custo_padrao_check;

alter table public.precificacao_custos_base
  add constraint precificacao_custos_base_custo_padrao_check
  check (custo_padrao >= 0);

create index if not exists idx_precificacao_produtos_tenant_id
  on public.precificacao_produtos (tenant_id);
create index if not exists idx_precificacao_ingredientes_tenant_id
  on public.precificacao_ingredientes (tenant_id);
create index if not exists idx_precificacao_ingredientes_produto_id
  on public.precificacao_ingredientes (produto_id);
create index if not exists idx_precificacao_custos_base_tenant_id
  on public.precificacao_custos_base (tenant_id);

alter table public.precificacao_produtos enable row level security;
alter table public.precificacao_ingredientes enable row level security;
alter table public.precificacao_custos_base enable row level security;

drop policy if exists "Permitir leitura de precificacao_produtos" on public.precificacao_produtos;

drop policy if exists "Permitir leitura de precificacao_ingredientes" on public.precificacao_ingredientes;

drop policy if exists "Permitir leitura de precificacao_custos_base" on public.precificacao_custos_base;

drop function if exists public.salvar_produto_precificacao(text, uuid, text, numeric, jsonb);

create or replace function public.salvar_produto_precificacao(
  p_tenant_id text,
  p_produto_id uuid,
  p_nome text,
  p_preco_venda numeric,
  p_ingredientes jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_produto_id uuid;
  v_item jsonb;
  v_tipo text;
  v_nome text;
  v_quantidade text;
  v_custo numeric(10, 2);
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_nome is null or btrim(p_nome) = '' then
    raise exception 'Nome do produto e obrigatorio.';
  end if;

  if p_preco_venda is not null and p_preco_venda < 0 then
    raise exception 'Preco de venda invalido.';
  end if;

  if p_ingredientes is null
    or jsonb_typeof(p_ingredientes) <> 'array'
    or jsonb_array_length(p_ingredientes) = 0 then
    raise exception 'Informe ao menos um ingrediente.';
  end if;

  if p_produto_id is null then
    insert into public.precificacao_produtos (tenant_id, nome, preco_venda)
    values (p_tenant_id, btrim(p_nome), p_preco_venda)
    returning id into v_produto_id;
  else
    update public.precificacao_produtos
    set nome = btrim(p_nome),
        preco_venda = p_preco_venda
    where id = p_produto_id
      and tenant_id = p_tenant_id
    returning id into v_produto_id;

    if v_produto_id is null then
      raise exception 'Produto de precificacao nao encontrado.';
    end if;

    delete from public.precificacao_ingredientes
    where produto_id = v_produto_id
      and tenant_id = p_tenant_id;
  end if;

  for v_item in
    select value from jsonb_array_elements(p_ingredientes)
  loop
    v_tipo := btrim(lower(coalesce(v_item ->> 'tipo', 'ingrediente')));
    v_nome := btrim(coalesce(v_item ->> 'nome', ''));
    v_quantidade := btrim(coalesce(v_item ->> 'quantidade', ''));
    v_custo := nullif(v_item ->> 'custo', '')::numeric(10, 2);

    if v_tipo not in ('ingrediente', 'embalagem', 'gas', 'energia', 'mao_obra', 'outro') then
      raise exception 'Tipo de custo invalido.';
    end if;

    if v_nome = '' or v_quantidade = '' or v_custo is null or v_custo < 0 then
      raise exception 'Ingrediente invalido.';
    end if;

    insert into public.precificacao_ingredientes (
      tenant_id,
      produto_id,
      tipo,
      nome,
      quantidade,
      custo
    )
    values (
      p_tenant_id,
      v_produto_id,
      v_tipo,
      v_nome,
      v_quantidade,
      v_custo
    );
  end loop;

  return v_produto_id;
end;
$$;

revoke execute on function public.salvar_produto_precificacao(text, uuid, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_produto_precificacao(text, uuid, text, numeric, jsonb) to service_role;

drop function if exists public.salvar_custo_base_precificacao(text, text, text, text, numeric);

create or replace function public.salvar_custo_base_precificacao(
  p_tenant_id text,
  p_tipo text,
  p_nome text,
  p_unidade_padrao text,
  p_custo_padrao numeric
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_tipo text;
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  v_tipo := btrim(lower(coalesce(p_tipo, 'ingrediente')));
  if v_tipo not in ('ingrediente', 'embalagem', 'gas', 'energia', 'mao_obra', 'outro') then
    raise exception 'Tipo invalido.';
  end if;

  if p_nome is null or btrim(p_nome) = '' then
    raise exception 'Nome obrigatorio.';
  end if;

  if p_custo_padrao is null or p_custo_padrao < 0 then
    raise exception 'Custo padrao invalido.';
  end if;

  insert into public.precificacao_custos_base (
    tenant_id,
    tipo,
    nome,
    unidade_padrao,
    custo_padrao
  )
  values (
    p_tenant_id,
    v_tipo,
    btrim(p_nome),
    nullif(btrim(coalesce(p_unidade_padrao, '')), ''),
    p_custo_padrao
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.salvar_custo_base_precificacao(text, text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.salvar_custo_base_precificacao(text, text, text, text, numeric) to service_role;

drop function if exists public.excluir_custo_base_precificacao(text, uuid);

create or replace function public.excluir_custo_base_precificacao(
  p_tenant_id text,
  p_custo_base_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_custo_base_id is null then
    raise exception 'Ingrediente invalido.';
  end if;

  delete from public.precificacao_custos_base
  where id = p_custo_base_id
    and tenant_id = p_tenant_id;

  if not found then
    return false;
  end if;

  return true;
end;
$$;

revoke execute on function public.excluir_custo_base_precificacao(text, uuid) from public, anon, authenticated;
grant execute on function public.excluir_custo_base_precificacao(text, uuid) to service_role;

drop function if exists public.excluir_produto_precificacao(text, uuid);

create or replace function public.excluir_produto_precificacao(
  p_tenant_id text,
  p_produto_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tenant_id is null or btrim(p_tenant_id) = '' then
    raise exception 'Tenant invalido.';
  end if;

  if p_produto_id is null then
    raise exception 'Produto invalido.';
  end if;

  delete from public.precificacao_produtos
  where id = p_produto_id
    and tenant_id = p_tenant_id;

  if not found then
    return false;
  end if;

  return true;
end;
$$;

revoke execute on function public.excluir_produto_precificacao(text, uuid) from public, anon, authenticated;
grant execute on function public.excluir_produto_precificacao(text, uuid) to service_role;

-- Numero do pedido sequencial dentro do mes (por tenant), reiniciando a cada mes.
-- O mes considerado e o da criacao do pedido, no fuso de Sao Paulo.

alter table public.pedidos
  add column if not exists numero integer;

create index if not exists idx_pedidos_tenant_created_at on public.pedidos (tenant_id, created_at);

update public.pedidos p
set numero = x.numero
from (
  select
    id,
    row_number() over (
      partition by tenant_id, date_trunc('month', created_at at time zone 'America/Sao_Paulo')
      order by created_at, id
    ) as numero
  from public.pedidos
) x
where p.id = x.id
  and p.numero is null;

create or replace function public.definir_numero_pedido()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_inicio_mes timestamp;
begin
  if new.numero is not null then
    return new;
  end if;

  v_inicio_mes := date_trunc('month', coalesce(new.created_at, now()) at time zone 'America/Sao_Paulo');

  -- Serializa a numeracao do mesmo tenant/mes para evitar numeros repetidos.
  perform pg_advisory_xact_lock(hashtext('pedidos_numero:' || new.tenant_id || ':' || v_inicio_mes::text));

  select coalesce(max(numero), 0) + 1
  into new.numero
  from public.pedidos
  where tenant_id = new.tenant_id
    and created_at >= v_inicio_mes at time zone 'America/Sao_Paulo'
    and created_at < (v_inicio_mes + interval '1 month') at time zone 'America/Sao_Paulo';

  return new;
end;
$$;

revoke execute on function public.definir_numero_pedido() from public, anon, authenticated;

drop trigger if exists trg_definir_numero_pedido on public.pedidos;

create trigger trg_definir_numero_pedido
  before insert on public.pedidos
  for each row
  execute function public.definir_numero_pedido();

alter table public.pedidos
  alter column numero set not null;

-- Financeiro: pedido pago/nao pago, despesas, retiradas e saldo inicial do controle mensal.

alter table public.pedidos
  add column if not exists pago boolean not null default false;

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
