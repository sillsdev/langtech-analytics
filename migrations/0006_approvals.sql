alter table submissions add unique (id, product_id);

-- That someone approved the figures of a product in a quarter, as its owner. Who it was is in the log.
create table approvals (
  id integer primary key generated always as identity,
  product_id integer not null references products (id),
  quarter_first_day date not null
    check (quarter_first_day = date_trunc('quarter', quarter_first_day::timestamp)::date),
  -- The newest submission that was approved. Anything newer for the quarter makes it a draft again.
  up_to_submission_id integer not null,
  approved_at timestamptz not null default now(),
  foreign key (up_to_submission_id, product_id) references submissions (id, product_id)
);

create index on approvals (product_id, quarter_first_day);
