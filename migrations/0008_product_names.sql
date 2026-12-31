-- People choose a product by its name, so two can't look the same. Capitals don't make a difference.
create unique index on products (lower(name));
