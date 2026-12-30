-- What a product sent for one period at one moment. The newest one counts; none is ever changed.
create table submissions (
  id integer primary key generated always as identity,
  product_id integer not null references products (id),
  period_kind text not null check (period_kind in ('day', 'week', 'month', 'quarter')),
  period_first_day date not null,
  received_at timestamptz not null default now(),
  -- The kinds are also the names that Postgres uses, and a fiscal quarter starts on the same day as one
  -- of the calendar. A wrong first day would become a second period next to the right one.
  check (period_first_day = date_trunc(period_kind, period_first_day::timestamp)::date)
);

create index on submissions (product_id, period_kind, period_first_day, id);

create table figures (
  submission_id integer not null references submissions (id),
  metric text not null,
  -- JavaScript can't hold larger whole numbers exactly.
  value bigint not null check (value between 0 and 9007199254740991),
  primary key (submission_id, metric)
);
