import { database } from "@/database/database";
import { addProduct, createToken, listTokens, withdrawToken } from "@/products/products";

const help = `Manage the products that send figures. Set DATABASE_URL first.

  pnpm products add <product> "<name>"    add a product, such as: add scriptureforge "Scripture Forge"
  pnpm products new-token <product>       make a token for it, shown only once
  pnpm products tokens <product>          list its tokens and when they were last used
  pnpm products withdraw-token <id>       stop a token from working`;

const [command, first, second] = process.argv.slice(2);

if (command === "add" && first && second) {
  await addProduct(database(), { slug: first, name: second });
  console.log(`Added ${second} as ${first}.`);
} else if (command === "new-token" && first) {
  console.log(await createToken(database(), first));
} else if (command === "tokens" && first) {
  console.table(await listTokens(database(), first));
} else if (command === "withdraw-token" && first) {
  await withdrawToken(database(), Number(first));
  console.log(`Token ${first} no longer works.`);
} else {
  console.log(help);
  process.exitCode = 1;
}
