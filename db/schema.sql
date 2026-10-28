-- UserVault A3 — schema de orders, order_products e messages.
-- Executar manualmente no SQL Editor do Supabase, nesta ordem:
-- orders -> order_products -> messages.
-- Idempotente: rodar duas vezes não falha. Não há DROP nem seed.

-- 1. orders
create table if not exists orders (
  id          serial primary key,
  order_price numeric(10,2),
  user_id     int not null references users(id) on delete cascade,
  status      varchar(30) not null default 'Processing pedido',
  created_at  timestamptz not null default now(),
  paid_at     timestamptz null
);

-- Aplica as colunas/constraint em bancos onde a tabela já existia.
alter table orders add column if not exists order_price numeric(10,2);
alter table orders add column if not exists paid_at timestamptz null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_status_valid'
      and conrelid = 'orders'::regclass
  ) then
    alter table orders
      add constraint orders_status_valid
      check (status in (
        'Processing pedido',
        'Pedido efetuado',
        'Aprovado',
        'Em separação',
        'Enviado',
        'Em rota de entrega',
        'Entregue',
        'Pagamento recusado'
      ));
  end if;
end
$$;

create index if not exists idx_orders_user_id on orders (user_id);

-- 2. order_products (depende de orders e products)
create table if not exists order_products (
  id          serial primary key,
  order_id    int references orders(id),
  product_id  bigint references products(id),
  quantity    int,
  total_price numeric(10,2)
);

create index if not exists idx_order_products_order_id on order_products (order_id);

-- 3. messages (depende de orders)
create table if not exists messages (
  id                 serial primary key,
  "order"            int references orders(id),
  status             varchar(30),
  update_status_date timestamptz default now()
);

create index if not exists idx_messages_order on messages ("order");
