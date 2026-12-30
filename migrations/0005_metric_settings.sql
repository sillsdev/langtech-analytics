-- Which metrics a product doesn't have to send. Every metric that isn't here is required, so that a new
-- product can't leave something out without anyone noticing.
create table metric_settings (
  product_id integer not null references products (id),
  metric text not null,
  -- Desired: we would like it, but the product may not be able to measure it yet.
  setting text not null check (setting in ('desired', 'not applicable')),
  primary key (product_id, metric)
);
