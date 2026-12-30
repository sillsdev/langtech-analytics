"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

interface Menu {
  chosen: string;
  /** The quarters to choose from, each with the address of this page for that quarter. */
  quarters: { name: string; address: string }[];
}

export function QuarterMenu({ chosen, quarters }: Menu) {
  const menu = useRef<HTMLDetailsElement>(null);

  // A menu of the browser itself stays open until you click on it again.
  useEffect(() => {
    const close = (event: Event) => {
      const isInside = event.target instanceof Node && menu.current?.contains(event.target);
      const isEscape = event instanceof KeyboardEvent && event.key === "Escape";
      if (menu.current && (isEscape || (event.type === "pointerdown" && !isInside))) {
        menu.current.open = false;
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    // The key closes the menu when another quarter opens.
    <details className="menu" key={chosen} ref={menu}>
      <summary>
        Quarter: {chosen}
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </summary>
      <ul>
        {quarters.map(({ name, address }) => (
          <li key={name}>
            <Link href={address} aria-current={name === chosen ? "page" : undefined}>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
