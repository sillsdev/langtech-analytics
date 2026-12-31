-- That someone approved the figures of a quarter, as the owner of the product. It covers this submission
-- and every earlier one for the same quarter, so anything newer makes the quarter a draft again. Who it
-- was is in the log.
create table approvals (
  submission_id integer primary key references submissions (id),
  approved_at timestamptz not null default now()
);
