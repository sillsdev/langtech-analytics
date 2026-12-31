import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import { writeLog } from "./log";
import type { Role } from "./permissions";

interface Person {
  email: string;
  name: string;
}

interface NewPerson extends Person {
  /** Who does this, for the log. */
  by: string;
}

/**
 * Adds a person. Refuses an address that is in use, or a new colleague could get the roles of someone
 * who had it before.
 */
export async function addPerson(database: Pool, { by, email, name }: NewPerson) {
  await transaction(database, async (client) => {
    await client.query("insert into people (email, name) values ($1, $2)", [email, name]);
    await writeLog(client, by, `added ${email}`);
  });
}

export async function listPeople(database: Pool): Promise<Person[]> {
  const { rows } = await database.query<Person>("select email, name from people order by name, id");
  return rows;
}

/** The names of the owners of each product, by the id of the product. */
export async function listOwners(database: Pool): Promise<Map<number, string[]>> {
  const { rows } = await database.query<{ productId: number; names: string[] }>(
    `select product_id as "productId", array_agg(name order by name) as names
    from roles join people on people.id = person_id
    where role = 'owner'
    group by product_id`,
  );
  return new Map(rows.map(({ productId, names }) => [productId, names]));
}

/** Someone we know, with the roles they have now. */
export async function findPerson(
  database: Pool,
  email: string,
): Promise<(Person & { roles: Role[] }) | undefined> {
  const { rows } = await database.query<Person>("select email, name from people where email = $1", [
    email,
  ]);
  return rows[0] && { ...rows[0], roles: await rolesOf(database, email) };
}

/** The roles that someone has now. Someone we don't know has none. */
export async function rolesOf(database: Pool | PoolClient, email: string): Promise<Role[]> {
  const { rows } = await database.query<{ role: Role }>(
    `select json_strip_nulls(json_build_object('role', role, 'productId', product_id)) as role
    from roles join people on people.id = roles.person_id
    where email = $1
    order by roles.role, roles.product_id`,
    [email],
  );
  return rows.map(({ role }) => role);
}

interface RoleChange {
  /** Who does this, for the log. */
  by: string;
  /** Whose role it is. */
  email: string;
  role: Role;
}

/** Gives someone a role. */
export async function giveRole(database: Pool, { by, email, role }: RoleChange) {
  await transaction(database, async (client) => {
    const { rowCount } = await client.query(
      `insert into roles (person_id, role, product_id) values ($1, $2, $3)
      on conflict do nothing`,
      await columnsOf(client, email, role),
    );
    if (rowCount) {
      await writeLog(client, by, `gave ${email} the role ${await nameOf(client, role)}`);
    }
  });
}

/** Takes a role away. */
export async function takeRole(database: Pool, { by, email, role }: RoleChange) {
  await transaction(database, async (client) => {
    const { rowCount } = await client.query(
      `delete from roles
      where person_id = $1 and role = $2 and product_id is not distinct from $3`,
      await columnsOf(client, email, role),
    );
    if (rowCount) {
      await writeLog(client, by, `took from ${email} the role ${await nameOf(client, role)}`);
    }
  });
}

async function columnsOf(client: PoolClient, email: string, role: Role) {
  const { rows } = await client.query<{ id: number }>("select id from people where email = $1", [
    email,
  ]);
  if (!rows[0]) throw new Error(`There is no person ${email}.`);
  return [rows[0].id, role.role, productOf(role)];
}

const productOf = (role: Role) => ("productId" in role ? role.productId : null);

/** The role in words, such as "owner of Scripture Forge (scriptureforge)". Names can be the same. */
async function nameOf(client: PoolClient, role: Role): Promise<string> {
  const { rows } = await client.query<{ name: string; slug: string }>(
    "select name, slug from products where id = $1",
    [productOf(role)],
  );
  return rows[0] ? `${role.role} of ${rows[0].name} (${rows[0].slug})` : role.role;
}
