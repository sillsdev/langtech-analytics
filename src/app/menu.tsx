"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

interface Option {
  name: string;
  address: string;
}

interface Menu {
  label: string;
  chosen: string;
  /** What to choose from, each with the address of this page after choosing it. */
  options: Option[];
  /** More to choose from, under a heading of its own. */
  more?: { heading: string; options: Option[] };
}

export function Menu({ label, chosen, options, more }: Menu) {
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
    // The key closes the menu after choosing.
    <details className="menu" key={chosen} ref={menu}>
      <summary>
        {label}: {chosen}
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </summary>
      <div className="options">
        <Options chosen={chosen} options={options} />
        {more && more.options.length > 0 && (
          <>
            <p className="heading">{more.heading}</p>
            <Options chosen={chosen} options={more.options} />
          </>
        )}
      </div>
    </details>
  );
}

const Options = ({ chosen, options }: { chosen: string; options: Option[] }) => (
  <ul>
    {options.map(({ name, address }) => (
      <li key={name}>
        <Link
          href={address}
          // Choosing changes a part of the page, so stay at that part.
          scroll={false}
          aria-current={name === chosen ? "page" : undefined}
        >
          {name}
        </Link>
      </li>
    ))}
  </ul>
);
