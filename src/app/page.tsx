import { database } from "@/database/database";
import { mayApproveInside, mayApproveOutside, mayManage, maySeeDrafts } from "@/people/permissions";
import { requirePerson } from "@/people/sign-in";
import { listProducts } from "@/products/products";
import { signOutAction } from "./sign-in/actions";

export default async function HomePage() {
  const { name, roles } = await requirePerson(database());
  const products = await listProducts(database());

  return (
    <main>
      <h1>LangTech Analytics</h1>
      <form action={signOutAction}>
        <p>
          You are signed in as {name}. <button>Sign out</button>
        </p>
      </form>
      <h2>What you may do</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">See drafts</th>
            <th scope="col">Approve for use inside SIL</th>
            <th scope="col">Approve for use outside SIL</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <th scope="row">{product.name}</th>
              <td>{yesOrNo(maySeeDrafts(roles, product.id))}</td>
              <td>{yesOrNo(mayApproveInside(roles, product.id))}</td>
              <td>{yesOrNo(mayApproveOutside(roles))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Manage roles, products and tokens: {yesOrNo(mayManage(roles))}</p>
    </main>
  );
}

const yesOrNo = (allowed: boolean) => (allowed ? "Yes" : "No");
