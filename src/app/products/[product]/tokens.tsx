import { writeDay } from "@/app/format";
import type { ListedToken } from "@/products/products";
import { withdrawTokenAction } from "../actions";
import { NewToken } from "./new-token";

const dayOf = (moment: Date) => writeDay(moment.toISOString());

export const Tokens = ({ product, tokens }: { product: string; tokens: ListedToken[] }) => (
  <section className="panel">
    <h2>Tokens</h2>
    <p>
      A product needs a token to send figures. Two tokens can work at the same time: make a new one,
      let the team use it, and then withdraw the old one.
    </p>
    {tokens.length > 0 && (
      <div className="table">
        <table>
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col">Made</th>
              <th scope="col">Last used</th>
              <th scope="col">Withdrawn</th>
            </tr>
          </thead>
          <tbody>
            {tokens.map(({ id, created_at, last_used_at, withdrawn_at }) => (
              <tr key={id}>
                <th scope="row">{id}</th>
                <td className="short">{dayOf(created_at)}</td>
                <td className="short">{last_used_at ? dayOf(last_used_at) : "Never"}</td>
                <td>
                  {withdrawn_at ? (
                    dayOf(withdrawn_at)
                  ) : (
                    <details>
                      <summary>Withdraw…</summary>
                      <form action={withdrawTokenAction} className="stack">
                        <p>Sending with token {id} stops at once.</p>
                        <input type="hidden" name="product" value={product} />
                        <input type="hidden" name="id" value={id} />
                        <button>Withdraw token {id}</button>
                      </form>
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    <NewToken
      product={product}
      withdrawn={tokens.filter(({ withdrawn_at }) => withdrawn_at).map(({ id }) => id)}
    />
  </section>
);
