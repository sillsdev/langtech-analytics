import { database } from "@/database/database";
import { approveAsDepartment, approveAsOwner } from "@/figures/approve";
import type { Figures } from "@/figures/figures";
import { addMetric } from "@/figures/manage-metrics";
import { loadReview } from "@/figures/review";
import { storeFigures } from "@/figures/store";
import { giveRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import {
  daysOf,
  hasEnded,
  lastEndedQuarter,
  monthsOf,
  moveQuarter,
  quarterName,
  quarterOf,
  type Period,
} from "@/periods/period";
import { addProduct, checkToken, createToken, listProducts } from "@/products/products";

/** Adds Maple and Birch, with a role for each made-up person except Sam. Add the people first. */
export async function addMadeUpProducts() {
  await addProduct(database(), { slug: "maple", name: "Maple" });
  await addProduct(database(), { slug: "birch", name: "Birch" });
  const maple = (await listProducts(database())).find(({ slug }) => slug === "maple");
  if (!maple) throw new Error("Maple was not added.");

  const owner: Role = { role: "owner", productId: maple.id };
  const roles: [name: string, role: Role][] = [
    ["adam", { role: "administrator" }],
    ["petra", { role: "approver" }],
    ["owen", owner],
    ["mia", { role: "member", productId: maple.id }],
  ];
  for (const [name, role] of roles) {
    await giveRole(database(), { by: "command line", email: `${name}@example.org`, role });
  }

  await addMetric(database(), {
    by: "adam@example.org",
    product: "maple",
    apiName: "books",
    name: "Books",
    counts: "Books that people published with the product.",
    about: "Projects",
    addsUp: "yes",
  });

  const sendMaple = await senderFor("maple");
  const sendBirch = await senderFor("birch");
  const thisQuarter = quarterOf(new Date());
  const lastQuarter = lastEndedQuarter(new Date());

  for (const [index, quarters] of [-5, -4, -3, -2].entries()) {
    const quarter = moveQuarter(thisQuarter, quarters);
    await sendMaple(quarter, earlierFigures(index));
    for (const [number, month] of monthsOf(quarter).entries()) {
      await sendMaple(month, { active_users: 190 + 8 * index + 5 * number });
    }
    await sendBirch(quarter, { active_users: 60 + index, languages: 12, downloads: 340 });
  }

  // The last quarter of Maple shows every way in which we get a figure, or miss one.
  await sendMaple(lastQuarter, { active_users: 480, languages: 102, books: 37 });
  const [first, second, third] = monthsOf(lastQuarter) as [Period, Period, Period];
  await sendMaple(first, {
    active_users: 231,
    active_projects: 98,
    new_projects: 3,
    releases: 0,
    support_tickets: 6,
  });
  await sendMaple(second, {
    active_users: 224,
    active_projects: 104,
    new_projects: 5,
    releases: 0,
    community_topics: 410,
  });
  await sendMaple(third, {
    active_users: 240,
    active_projects: 101,
    new_projects: 4,
    releases: 0,
    support_tickets: 8,
    community_topics: 395,
  });
  for (const day of daysOf(first)) await sendMaple(day, { community_topics: 14 });

  for (const month of monthsOf(thisQuarter).filter((month) => hasEnded(month, new Date()))) {
    await sendMaple(month, {
      active_users: 236,
      active_projects: 99,
      new_projects: 2,
      releases: 1,
      support_tickets: 5,
    });
  }

  const oldest = moveQuarter(lastQuarter, -3);
  for (const quarter of [oldest, moveQuarter(lastQuarter, -2), moveQuarter(lastQuarter, -1)]) {
    const seen = await look("owen", owner, quarter);
    await approveAsOwner(database(), { ...seen, acceptsMissing: true });
  }
  await approveAsDepartment(database(), await look("petra", { role: "approver" }, oldest));
  await sendMaple(moveQuarter(lastQuarter, -2), { ...earlierFigures(2), languages: 96 });

  await database().query(
    `insert into metric_settings (product_id, metric, setting) values
    ($1, 'downloads', 'not applicable'),
    ($1, 'installs', 'not applicable'),
    ($1, 'user_countries', 'desired')`,
    [maple.id],
  );
}

async function senderFor(slug: string) {
  const token = await checkToken(database(), (await createToken(database(), slug)).token);
  if (!token) throw new Error(`There is no token for ${slug}.`);
  const sender = { productId: token.productId, tokenId: token.id };
  return (period: Period, figures: Figures) => storeFigures(database(), sender, period, figures);
}

const earlierFigures = (index: number) => ({
  active_users: 410 + 17 * index,
  active_projects: 150 + 5 * index,
  new_projects: 9 + index,
  languages: 88 + 3 * index,
  releases: 4,
  support_tickets: 21 - index,
  community_topics: 1200 + 40 * index,
  books: 25 + 3 * index,
});

/** Someone's look at a quarter of Maple, for them to approve. */
async function look(name: string, role: Role, quarter: Period) {
  const asked = {
    roles: [role],
    product: "maple",
    quarter: quarterName(quarter),
    now: new Date(),
  };
  const upTo = (await loadReview(database(), asked))?.approval.newestId ?? 0;
  return { ...asked, by: `${name}@example.org`, upTo };
}
