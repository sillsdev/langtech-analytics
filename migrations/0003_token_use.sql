-- To see whether a token can be withdrawn without stopping a product.
alter table product_tokens add column last_used_at timestamptz;

-- To see which figures to check when a token has leaked. Empty for figures that did not come through
-- the API. Both columns together, so that it is always a token of the same product.
alter table product_tokens add unique (id, product_id);
alter table submissions add column token_id integer;
alter table submissions
  add foreign key (token_id, product_id) references product_tokens (id, product_id);
