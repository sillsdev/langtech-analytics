-- Every approval so far was given as owner. The department comes after that, for the same submission.
alter table approvals
  add column level text not null default 'owner' check (level in ('owner', 'department'));
alter table approvals alter column level drop default;
