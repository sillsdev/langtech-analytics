"use client";

import { useState, useTransition } from "react";
import { makeTokenAction } from "../actions";

/**
 * Makes a token and shows it. It is only in the memory of this page, so it is gone when someone leaves
 * the page or loads it again.
 */
export function NewToken({ product, withdrawn }: { product: string; withdrawn: number[] }) {
  const [last, setLast] = useState<{ id: number; token: string }>();
  const [copied, setCopied] = useState<"yes" | "failed">();
  const [isBusy, startTransition] = useTransition();

  // A token that no longer works is of no use to anyone.
  const made = last && !withdrawn.includes(last.id) ? last : undefined;

  const make = () => {
    startTransition(async () => {
      const next = await makeTokenAction(product);
      setLast(next);
      setCopied(undefined);
    });
  };
  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <div className="stack">
      <div role="status" className="stack">
        {made && (
          <>
            <p>
              <strong>Copy token {made.id} now: you can’t see it again.</strong> Whoever has it can
              send and read the figures of this product, so share it only in a safe way.
            </p>
            <code className="token">{made.token}</code>
          </>
        )}
      </div>
      {made && (
        <div className="row">
          <button type="button" className="primary" onClick={() => void copy(made.token)}>
            Copy token
          </button>
          <span role="status">
            {copied === "yes" && "Copied"}
            {copied === "failed" && "Copying did not work. Select the token and copy it."}
          </span>
        </div>
      )}
      <button type="button" disabled={isBusy} onClick={make}>
        Make a new token
      </button>
    </div>
  );
}
