-- =====================================================================
-- LA LUZ — SQL completo do Supabase
-- =====================================================================
-- Execute este arquivo inteiro no SQL Editor do Supabase (pode ser
-- executado de novo sem duplicar nada). Ele reúne, sem alterações:
--   PARTE 1  supabase/migrations/0001_schema.sql   (tabelas, RLS, funções)
--   PARTE 2  supabase/migrations/0002_storage_and_settings.sql (imagens e conteúdo inicial)
--   PARTE 3  supabase/create_admin.sql   (criar o administrador — editar o e-mail)
-- =====================================================================


-- #####################################################################
-- PARTE 1 — origem: supabase/migrations/0001_schema.sql
-- #####################################################################

-- =====================================================================
-- LA LUZ — Perfumaria de Luxo
-- Schema principal: tabelas, índices, RLS, funções e triggers
-- Execute no SQL Editor do Supabase (ou via `supabase db push`).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type gender_type as enum ('masculino', 'feminino', 'unissex');
exception when duplicate_object then null; end $$;

do $$ begin
  create type order_status as enum (
    'aguardando_pagamento',
    'pagamento_aprovado',
    'em_preparacao',
    'enviado',
    'entregue',
    'cancelado'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_status as enum ('pendente', 'aprovado', 'recusado', 'cancelado', 'expirado', 'estornado');
exception when duplicate_object then null; end $$;

do $$ begin
  create type coupon_type as enum ('percentual', 'fixo');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Utilitário: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Usuários administrativos
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  role       text not null default 'owner' check (role in ('owner', 'manager')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Categorias
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  description text,
  image_url   text,
  position    int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Produtos
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  slug                text not null unique,
  brand               text not null,
  description         text not null default '',
  short_description   text,
  category_id         uuid references public.categories(id) on delete set null,
  gender              gender_type not null default 'unissex',
  volume_ml           int not null check (volume_ml > 0),
  price               numeric(10,2) not null check (price >= 0),
  promo_price         numeric(10,2) check (promo_price is null or promo_price >= 0),
  olfactory_family    text,
  notes_top           text[] not null default '{}',
  notes_heart         text[] not null default '{}',
  notes_base          text[] not null default '{}',
  stock               int not null default 0 check (stock >= 0),
  low_stock_threshold int not null default 3,
  active              boolean not null default true,
  is_new              boolean not null default false,
  is_featured         boolean not null default false,
  is_bestseller       boolean not null default false,
  sold_count          int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint promo_lower_than_price check (promo_price is null or promo_price < price)
);

create index if not exists products_active_idx on public.products(active);
create index if not exists products_brand_idx on public.products(brand);
create index if not exists products_gender_idx on public.products(gender);
create index if not exists products_category_idx on public.products(category_id);

drop trigger if exists products_updated_at on public.products;
create trigger products_updated_at before update on public.products
for each row execute function public.set_updated_at();

create table if not exists public.product_images (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  url          text not null,
  storage_path text,
  alt          text,
  position     int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists product_images_product_idx on public.product_images(product_id, position);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text not null unique,
  phone      text,
  cpf        text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists customers_updated_at on public.customers;
create trigger customers_updated_at before update on public.customers
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Cupons
-- ---------------------------------------------------------------------
create table if not exists public.coupons (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  description text,
  type        coupon_type not null,
  value       numeric(10,2) not null check (value > 0),
  min_order   numeric(10,2) not null default 0,
  starts_at   timestamptz,
  expires_at  timestamptz,
  max_uses    int check (max_uses is null or max_uses > 0),
  used_count  int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint percent_max_100 check (type <> 'percentual' or value <= 100)
);

-- ---------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------
create sequence if not exists public.order_number_seq start 1001;

create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  number           bigint not null unique default nextval('public.order_number_seq'),
  access_token     uuid not null default gen_random_uuid(),
  customer_id      uuid references public.customers(id) on delete set null,
  status           order_status not null default 'aguardando_pagamento',
  customer_name    text not null,
  customer_email   text not null,
  customer_phone   text not null,
  customer_cpf     text,
  shipping_cep     text not null,
  shipping_street  text not null,
  shipping_number  text not null,
  shipping_complement text,
  shipping_district text,
  shipping_city    text not null,
  shipping_state   char(2) not null,
  subtotal         numeric(10,2) not null,
  discount         numeric(10,2) not null default 0,
  shipping_fee     numeric(10,2) not null default 0,
  total            numeric(10,2) not null,
  coupon_id        uuid references public.coupons(id) on delete set null,
  coupon_code      text,
  payment_method   text not null default 'pix',
  tracking_code    text,
  notes            text,
  paid_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_created_idx on public.orders(created_at desc);
create index if not exists orders_customer_idx on public.orders(customer_id);

drop trigger if exists orders_updated_at on public.orders;
create trigger orders_updated_at before update on public.orders
for each row execute function public.set_updated_at();

create table if not exists public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  product_name  text not null,
  product_brand text not null,
  volume_ml     int not null,
  image_url     text,
  unit_price    numeric(10,2) not null,
  quantity      int not null check (quantity > 0),
  total         numeric(10,2) not null
);
create index if not exists order_items_order_idx on public.order_items(order_id);

create table if not exists public.order_status_history (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  status     order_status not null,
  note       text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_status_history_order_idx on public.order_status_history(order_id, created_at);

-- ---------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------
create table if not exists public.payments (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references public.orders(id) on delete cascade,
  provider            text not null default 'mercadopago',
  provider_payment_id text unique,
  method              text not null default 'pix',
  status              payment_status not null default 'pendente',
  amount              numeric(10,2) not null,
  pix_qr_code         text,
  pix_qr_code_base64  text,
  ticket_url          text,
  expires_at          timestamptz,
  approved_at         timestamptz,
  raw                 jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists payments_order_idx on public.payments(order_id);

drop trigger if exists payments_updated_at on public.payments;
create trigger payments_updated_at before update on public.payments
for each row execute function public.set_updated_at();

create table if not exists public.webhook_events (
  id          uuid primary key default gen_random_uuid(),
  provider    text not null,
  event_type  text,
  resource_id text,
  payload     jsonb,
  processed   boolean not null default false,
  error       text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Estoque: movimentações
-- ---------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  delta        int not null,
  stock_after  int not null,
  reason       text not null check (reason in ('entrada', 'saida', 'ajuste', 'venda', 'cancelamento')),
  note         text,
  order_id     uuid references public.orders(id) on delete set null,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists inventory_movements_product_idx on public.inventory_movements(product_id, created_at desc);

-- ---------------------------------------------------------------------
-- Configurações da loja (chave/valor)
-- ---------------------------------------------------------------------
create table if not exists public.store_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists store_settings_updated_at on public.store_settings;
create trigger store_settings_updated_at before update on public.store_settings
for each row execute function public.set_updated_at();

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.admin_users           enable row level security;
alter table public.categories            enable row level security;
alter table public.products              enable row level security;
alter table public.product_images        enable row level security;
alter table public.customers             enable row level security;
alter table public.coupons               enable row level security;
alter table public.orders                enable row level security;
alter table public.order_items           enable row level security;
alter table public.order_status_history  enable row level security;
alter table public.payments              enable row level security;
alter table public.webhook_events        enable row level security;
alter table public.inventory_movements   enable row level security;
alter table public.store_settings        enable row level security;

-- Admin users: o próprio admin pode ver sua linha; ninguém escreve pelo cliente
drop policy if exists admin_users_self on public.admin_users;
create policy admin_users_self on public.admin_users
  for select using (user_id = auth.uid());

-- Catálogo: leitura pública apenas do que está ativo; escrita só admin
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories
  for select using (active or public.is_admin());
drop policy if exists categories_admin on public.categories;
create policy categories_admin on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists products_read on public.products;
create policy products_read on public.products
  for select using (active or public.is_admin());
drop policy if exists products_admin on public.products;
create policy products_admin on public.products
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists product_images_read on public.product_images;
create policy product_images_read on public.product_images
  for select using (
    exists (select 1 from public.products p where p.id = product_id and (p.active or public.is_admin()))
  );
drop policy if exists product_images_admin on public.product_images;
create policy product_images_admin on public.product_images
  for all using (public.is_admin()) with check (public.is_admin());

-- Configurações: leitura pública (conteúdo da vitrine), escrita só admin
drop policy if exists store_settings_read on public.store_settings;
create policy store_settings_read on public.store_settings
  for select using (true);
drop policy if exists store_settings_admin on public.store_settings;
create policy store_settings_admin on public.store_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- Dados sensíveis: somente admin. Clientes NÃO acessam essas tabelas
-- diretamente; o checkout e a página do pedido usam rotas de servidor
-- com a service role e validação própria (token de acesso do pedido).
drop policy if exists customers_admin on public.customers;
create policy customers_admin on public.customers
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists coupons_admin on public.coupons;
create policy coupons_admin on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists orders_admin on public.orders;
create policy orders_admin on public.orders
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists order_items_admin on public.order_items;
create policy order_items_admin on public.order_items
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists order_status_history_admin on public.order_status_history;
create policy order_status_history_admin on public.order_status_history
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists payments_admin on public.payments;
create policy payments_admin on public.payments
  for select using (public.is_admin());

drop policy if exists webhook_events_admin on public.webhook_events;
create policy webhook_events_admin on public.webhook_events
  for select using (public.is_admin());

drop policy if exists inventory_movements_admin on public.inventory_movements;
create policy inventory_movements_admin on public.inventory_movements
  for select using (public.is_admin());

-- =====================================================================
-- Funções de negócio
-- =====================================================================

-- Ajuste manual de estoque (somente admin). Registra movimentação.
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_delta int,
  p_reason text default 'ajuste',
  p_note text default null
) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new int;
begin
  if not public.is_admin() then
    raise exception 'not_authorized';
  end if;
  if p_reason not in ('entrada', 'saida', 'ajuste') then
    raise exception 'invalid_reason';
  end if;

  update public.products
     set stock = stock + p_delta
   where id = p_product_id
     and stock + p_delta >= 0
  returning stock into v_new;

  if v_new is null then
    raise exception 'insufficient_stock';
  end if;

  insert into public.inventory_movements(product_id, delta, stock_after, reason, note, created_by)
  values (p_product_id, p_delta, v_new, p_reason, p_note, auth.uid());

  return v_new;
end $$;

-- Confirma o pagamento de um pedido (chamada SOMENTE pelo servidor com
-- service role, após validar o pagamento junto ao gateway).
-- Idempotente: se o pedido já estiver pago, não faz nada.
create or replace function public.confirm_order_payment(
  p_order_id uuid,
  p_provider_payment_id text,
  p_raw jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item  record;
  v_old   int;
  v_new   int;
  v_short text[] := '{}';
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  if v_order.paid_at is not null then
    return false; -- já processado
  end if;

  -- Pix recebido para um pedido já cancelado: registra, mas não reabre
  if v_order.status = 'cancelado' then
    update public.payments
       set status = 'aprovado', approved_at = now(), raw = p_raw
     where order_id = p_order_id and provider_payment_id = p_provider_payment_id;
    update public.orders
       set notes = concat_ws(E'\n', notes, 'ATENÇÃO: Pix ' || p_provider_payment_id ||
                   ' foi pago após o cancelamento. Realize o estorno no Mercado Pago ou contate o cliente.')
     where id = p_order_id;
    insert into public.order_status_history(order_id, status, note)
    values (p_order_id, 'cancelado', 'Pagamento recebido após cancelamento — requer estorno');
    return false;
  end if;

  -- Baixa de estoque por item, com registro de movimentação
  for v_item in
    select oi.product_id, oi.quantity, oi.product_name
      from public.order_items oi
     where oi.order_id = p_order_id and oi.product_id is not null
  loop
    select stock into v_old from public.products where id = v_item.product_id for update;
    if v_old is null then continue; end if;
    if v_old < v_item.quantity then
      v_short := v_short || v_item.product_name;
    end if;

    update public.products
       set stock = greatest(stock - v_item.quantity, 0),
           sold_count = sold_count + v_item.quantity
     where id = v_item.product_id
    returning stock into v_new;

    insert into public.inventory_movements(product_id, delta, stock_after, reason, order_id, note)
    values (v_item.product_id, -(v_old - v_new), v_new, 'venda', p_order_id,
            'Pedido #' || v_order.number);
  end loop;

  update public.orders
     set status = 'pagamento_aprovado',
         paid_at = now(),
         notes = case when array_length(v_short, 1) > 0
                      then concat_ws(E'\n', notes, 'ATENÇÃO: estoque insuficiente no momento da confirmação para: ' || array_to_string(v_short, ', '))
                      else notes end
   where id = p_order_id;

  insert into public.order_status_history(order_id, status, note)
  values (p_order_id, 'pagamento_aprovado', 'Pix confirmado pelo gateway (pagamento ' || p_provider_payment_id || ')');

  update public.payments
     set status = 'aprovado',
         approved_at = now(),
         raw = p_raw
   where order_id = p_order_id and provider_payment_id = p_provider_payment_id;

  if v_order.coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_order.coupon_id;
  end if;

  return true;
end $$;

revoke all on function public.confirm_order_payment(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_order_payment(uuid, text, jsonb) to service_role;

-- Cancela um pedido. Se já tinha sido pago, devolve o estoque.
create or replace function public.cancel_order(p_order_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item  record;
  v_new   int;
begin
  -- Admin autenticado ou service role (auth.uid() nulo e role service_role)
  if not public.is_admin()
     and coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' then
    raise exception 'not_authorized';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_order.status = 'cancelado' then return; end if;

  if v_order.paid_at is not null then
    -- Devolve exatamente o que foi baixado na venda (pode ser menos que o pedido)
    for v_item in
      select m.product_id, -sum(m.delta)::int as quantity
        from public.inventory_movements m
       where m.order_id = p_order_id and m.reason = 'venda'
       group by m.product_id
      having -sum(m.delta) > 0
    loop
      update public.products
         set stock = stock + v_item.quantity,
             sold_count = greatest(sold_count - v_item.quantity, 0)
       where id = v_item.product_id
      returning stock into v_new;

      insert into public.inventory_movements(product_id, delta, stock_after, reason, order_id, note, created_by)
      values (v_item.product_id, v_item.quantity, v_new, 'cancelamento', p_order_id,
              'Cancelamento do pedido #' || v_order.number, auth.uid());
    end loop;
  end if;

  update public.orders set status = 'cancelado' where id = p_order_id;
  update public.payments set status = 'cancelado'
   where order_id = p_order_id and status = 'pendente';

  insert into public.order_status_history(order_id, status, note, created_by)
  values (p_order_id, 'cancelado', p_note, auth.uid());
end $$;

-- Dashboard: vendas por dia (somente admin)
create or replace function public.sales_by_day(p_days int default 30)
returns table(day date, revenue numeric, orders bigint)
language sql
stable
security definer
set search_path = public
as $$
  select d::date as day,
         coalesce(sum(o.total), 0) as revenue,
         count(o.id) as orders
    from generate_series(
           (now() at time zone 'America/Sao_Paulo')::date - (p_days - 1),
           (now() at time zone 'America/Sao_Paulo')::date,
           interval '1 day') d
    left join public.orders o
      on (o.paid_at at time zone 'America/Sao_Paulo')::date = d::date
     and o.paid_at is not null
     and o.status <> 'cancelado'
   where public.is_admin()
   group by d
   order by d;
$$;

-- Dashboard: métricas consolidadas (somente admin)
create or replace function public.dashboard_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;

  select jsonb_build_object(
    'revenue_total', coalesce((select sum(total) from orders where paid_at is not null and status <> 'cancelado'), 0),
    'revenue_today', coalesce((select sum(total) from orders where paid_at is not null and status <> 'cancelado'
                                and (paid_at at time zone 'America/Sao_Paulo')::date = v_today), 0),
    'revenue_month', coalesce((select sum(total) from orders where paid_at is not null and status <> 'cancelado'
                                and date_trunc('month', paid_at at time zone 'America/Sao_Paulo') = date_trunc('month', v_today::timestamp)), 0),
    'orders_today', (select count(*) from orders where paid_at is not null and status <> 'cancelado'
                      and (paid_at at time zone 'America/Sao_Paulo')::date = v_today),
    'orders_month', (select count(*) from orders where paid_at is not null and status <> 'cancelado'
                      and date_trunc('month', paid_at at time zone 'America/Sao_Paulo') = date_trunc('month', v_today::timestamp)),
    'orders_total', (select count(*) from orders),
    'orders_pending', (select count(*) from orders where status in ('aguardando_pagamento', 'pagamento_aprovado', 'em_preparacao')),
    'products_total', (select count(*) from products),
    'products_low_stock', (select count(*) from products where active and stock <= low_stock_threshold)
  ) into v_result;

  return v_result;
end $$;

-- #####################################################################
-- PARTE 2 — origem: supabase/migrations/0002_storage_and_settings.sql
-- #####################################################################

-- =====================================================================
-- LA LUZ — Storage (imagens) e configurações iniciais da loja
-- =====================================================================

-- Buckets públicos para leitura (as imagens aparecem na vitrine)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('products', 'products', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('site',     'site',     true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

-- Leitura pública dos dois buckets
drop policy if exists "laluz public read" on storage.objects;
create policy "laluz public read" on storage.objects
  for select using (bucket_id in ('products', 'site'));

-- Upload, alteração e exclusão: somente administradores
drop policy if exists "laluz admin insert" on storage.objects;
create policy "laluz admin insert" on storage.objects
  for insert with check (bucket_id in ('products', 'site') and public.is_admin());

drop policy if exists "laluz admin update" on storage.objects;
create policy "laluz admin update" on storage.objects
  for update using (bucket_id in ('products', 'site') and public.is_admin());

drop policy if exists "laluz admin delete" on storage.objects;
create policy "laluz admin delete" on storage.objects
  for delete using (bucket_id in ('products', 'site') and public.is_admin());

-- ---------------------------------------------------------------------
-- Categorias iniciais (estrutura da loja — não são produtos)
-- ---------------------------------------------------------------------
insert into public.categories (name, slug, description, position) values
  ('Importados', 'importados', 'As grandes maisons internacionais.', 1),
  ('Nacionais',  'nacionais',  'O melhor da perfumaria brasileira.', 2),
  ('Árabes',     'arabes',     'Intensidade, oud e tradição do Oriente.', 3)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Conteúdo editável da vitrine (alterado pelo painel /admin)
-- ---------------------------------------------------------------------
insert into public.store_settings (key, value) values
  ('hero', jsonb_build_object(
    'eyebrow', 'Perfumaria de luxo',
    'title', 'O luxo está na essência.',
    'subtitle', 'Fragrâncias importadas, nacionais e árabes selecionadas para quem reconhece o extraordinário.',
    'cta_label', 'Descobrir fragrâncias',
    'cta_href', '/perfumes',
    'image_url', null
  )),
  ('promo_banner', jsonb_build_object(
    'enabled', true,
    'eyebrow', 'Edição especial',
    'title', 'A arte do oud',
    'text', 'Conheça a seleção de perfumes árabes da LA LUZ.',
    'cta_label', 'Explorar árabes',
    'cta_href', '/perfumes?categoria=arabes',
    'image_url', null
  )),
  ('sections', jsonb_build_object(
    'bestsellers_title', 'Mais vendidos',
    'bestsellers_subtitle', 'As fragrâncias preferidas de nossos clientes.',
    'new_title', 'Lançamentos',
    'new_subtitle', 'As novidades que acabaram de chegar.',
    'featured_title', 'Seleção LA LUZ',
    'featured_subtitle', 'Escolhidos a dedo pela nossa curadoria.',
    'offers_title', 'Ofertas especiais',
    'offers_subtitle', 'Alta perfumaria com condições exclusivas.',
    'categories_title', 'Universos olfativos'
  )),
  ('contact', jsonb_build_object(
    'store_name', 'LA LUZ Perfumaria',
    'whatsapp', '',
    'instagram', '',
    'email', '',
    'phone', '',
    'address', '',
    'cnpj', '',
    'business_hours', 'Segunda a sábado, das 9h às 18h'
  )),
  ('shipping', jsonb_build_object(
    'flat_fee', 0,
    'free_shipping_above', 0,
    'delivery_info', 'Enviamos para todo o Brasil. O prazo de entrega é informado após a confirmação do pagamento.'
  )),
  ('policies', jsonb_build_object(
    'entrega', 'Edite esta política no painel administrativo, em Personalização > Políticas.',
    'trocas', 'Edite esta política no painel administrativo, em Personalização > Políticas.',
    'privacidade', 'Edite esta política no painel administrativo, em Personalização > Políticas.'
  ))
on conflict (key) do nothing;

-- #####################################################################
-- PARTE 3 — origem: supabase/create_admin.sql
-- #####################################################################

-- 1) No Supabase: Authentication > Users > "Add user" (e-mail + senha do proprietário).
-- 2) Troque o e-mail abaixo e execute no SQL Editor:
insert into public.admin_users (user_id, email, role)
select id, email, 'owner' from auth.users where email = 'proprietario@laluz.com.br'
on conflict (user_id) do nothing;
