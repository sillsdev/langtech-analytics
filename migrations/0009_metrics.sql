-- What products can send. Figures and settings point to a metric by its name in the API.
create table metrics (
  id integer primary key generated always as identity,
  -- The only product that can send it, or empty when all products can. Not a foreign key: emptying the
  -- products with "truncate ... cascade" would then remove every metric.
  product_id integer,
  api_name text not null check (api_name ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'),
  name text not null,
  -- What it counts, for people.
  counts text not null,
  about text not null check (about in ('Product', 'Projects', 'Users')),
  -- Whether the figures of shorter periods add up to a longer one.
  adds_up boolean not null,
  -- Empty for the metrics that were there from the start. Those are required unless a setting says
  -- otherwise. A later one is desired, and is never missing in a quarter that ended before this.
  added_at timestamptz default now(),
  unique nulls not distinct (product_id, api_name)
);

insert into metrics (api_name, name, counts, about, adds_up, added_at) values
  ('active_users', 'Active users', 'People who used the product at least once. Signed-in users where possible, otherwise an approximation, such as the number of devices.', 'Users', false, null),
  ('active_projects', 'Active projects', 'Projects with at least one meaningful event. A product without projects counts languages.', 'Projects', false, null),
  ('new_projects', 'New projects', 'Projects created.', 'Projects', true, null),
  ('user_countries', 'User countries', 'Different countries where users are.', 'Users', false, null),
  ('languages', 'Languages', 'Different project languages worked on, not the language of the screens.', 'Projects', false, null),
  ('downloads', 'Downloads', 'Downloads of the product.', 'Product', true, null),
  ('installs', 'Installs', 'First runs on a device.', 'Users', true, null),
  ('releases', 'Releases', 'Releases of any type: stable, beta and alpha.', 'Product', true, null),
  ('support_tickets', 'Support tickets', 'New support requests, without internal development issues.', 'Product', true, null),
  ('community_topics', 'Community topics', 'New support topics started by the community.', 'Product', true, null);

-- A metric that was added later starts as desired, so that it is required has to be stored.
alter table metric_settings
  drop constraint metric_settings_setting_check,
  add check (setting in ('required', 'desired', 'not applicable'));
