create table people (
  id integer primary key generated always as identity,
  -- Only plain small letters, digits and signs. Capitals, or a letter that only looks the same, would
  -- let two people seem to have one address.
  email text not null unique check (email ~ '^[a-z0-9._%+''-]+@[a-z0-9.-]+$'),
  name text not null
);

create table roles (
  -- A person can't be deleted while having a role, so that taking it away is always in the log.
  person_id integer not null references people (id),
  role text not null,
  product_id integer references products (id),
  unique nulls not distinct (person_id, role, product_id),
  check (
    case
      when role in ('administrator', 'approver') then product_id is null
      when role in ('owner', 'member') then product_id is not null
      else false
    end
  )
);

-- Who did what.
create table log (
  id integer primary key generated always as identity,
  at timestamptz not null default now(),
  -- The address itself, so that a line stays readable when the person is gone, or "command line".
  by text not null,
  action text not null
);
