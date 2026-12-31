"use client";

import { useActionState, type ReactNode } from "react";
import type { Refused } from "./actions";

interface MetricForm {
  save: (before: Refused | undefined, form: FormData) => Promise<Refused>;
  /** What the fields start with. */
  start: Refused["typed"];
  /** The products that a new metric can be for. Without it, the product can't change. */
  products?: { slug: string; name: string }[];
  /** Whether figures came in, so that products must go on sending it in the same way. */
  isFixed?: boolean;
  topics: readonly string[];
  button: string;
  children?: ReactNode;
}

/** The fields of a new metric, or of one that we have. */
export function MetricForm(props: MetricForm) {
  const { save, start, products, isFixed = false, topics, button, children } = props;
  const [refused, action, isBusy] = useActionState(save, undefined);
  const typed = refused?.typed ?? start;

  return (
    <form action={action} className="stack">
      {children}
      {refused && (
        <p role="alert" className="missing">
          The metric was not saved. {refused.problem}
        </p>
      )}
      {products ? (
        <label className="field">
          For
          <select key={typed.product} name="product" defaultValue={typed.product}>
            <option value="">All products</option>
            {products.map(({ slug, name }) => (
              <option key={slug} value={slug}>
                Only {name}
              </option>
            ))}
          </select>
          <span className="quiet">This can’t change later.</span>
        </label>
      ) : (
        <input type="hidden" name="product" value={typed.product} />
      )}
      <label className="field">
        Name
        <input name="name" required maxLength={100} defaultValue={typed.name} />
      </label>
      <label className="field">
        Name in the API
        <input
          name="apiName"
          required
          maxLength={50}
          pattern="[a-z][a-z0-9]*(_[a-z0-9]+)*"
          title="Small letters and digits, with _ between words"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={isFixed}
          defaultValue={typed.apiName}
        />
        <span className="quiet">
          {isFixed
            ? "Figures came in with this name, so it can’t change any more."
            : "Small letters and digits, with _ between words, such as printed_books. This can’t change once figures came in."}
        </span>
      </label>
      <label className="field">
        What it counts
        <input name="counts" required maxLength={500} defaultValue={typed.counts} />
      </label>
      <label className="field">
        About
        <select key={typed.about} name="about" defaultValue={typed.about}>
          {topics.map((topic) => (
            <option key={topic}>{topic}</option>
          ))}
        </select>
      </label>
      {isFixed ? (
        <p>
          <input type="hidden" name="addsUp" value={typed.addsUp} />
          {typed.addsUp === "yes" ? "Months add up." : "Months don’t add up."}{" "}
          <span className="quiet">This can’t change any more, because figures came in.</span>
        </p>
      ) : (
        <label className="field">
          Do months add up to a quarter?
          <select key={typed.addsUp} name="addsUp" defaultValue={typed.addsUp}>
            <option value="yes">Yes, like downloads</option>
            <option value="no">No, like users: one person can be active in three months</option>
          </select>
          <span className="quiet">This can’t change once figures came in.</span>
        </label>
      )}
      <button className="primary" disabled={isBusy}>
        {button}
      </button>
    </form>
  );
}
