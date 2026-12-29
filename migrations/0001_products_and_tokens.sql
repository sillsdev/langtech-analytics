create table products (
  -- The fixed name in addresses, such as scriptureforge.
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null
);

create table product_tokens (
  id integer primary key generated always as identity,
  product_id text not null references products (id),
  -- We can't show a token again: only this hash of it is stored.
  hash text not null unique,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create index on product_tokens (product_id);
