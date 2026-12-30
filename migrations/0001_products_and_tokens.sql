create table products (
  id integer primary key generated always as identity,
  -- The name in web addresses, such as scriptureforge. Teams use it in their code, so it can stay the
  -- same when a product gets another name. Never give a slug that was in use to another product.
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null
);

create table product_tokens (
  id integer primary key generated always as identity,
  product_id integer not null references products (id),
  -- We can't show a token again: only this hash of it is stored.
  hash text not null unique,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
