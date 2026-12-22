-- Empadão na travessa cobrado pelo peso: o pedido guarda os pesos e o banco calcula o valor.

-- Travessa cobrada pelo peso, em kg (nulo nos demais itens e nas travessas antigas, com valor digitado).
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
      peso_travessa is not null and peso_total is not null and preco_kg is not null
      and peso_travessa > 0 and peso_total > peso_travessa and preco_kg > 0
    )
  );

-- Travessa: valor = (peso total - peso da travessa) x preco do produto de 1kg do mesmo sabor,
-- achado pelo nome ("Empadão de Carne na Travessa" -> "Empadão de Carne 1kg").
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

  if peso_travessa is null or peso_total is null or peso_travessa <= 0 or peso_total <= 0 then
    raise exception 'Informe o peso da travessa e o peso total de "%".', p_nome;
  end if;

  if peso_total <= peso_travessa then
    raise exception 'O peso total de "%" precisa ser maior que o peso da travessa.', p_nome;
  end if;

  if peso_total > 50 then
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
    and pi.peso_total is null;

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
