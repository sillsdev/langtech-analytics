import type { ReactNode } from "react";

const icons = {
  info: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 11v5M12 8v0" />
    </>
  ),
  good: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="16 9 11 15 8 12" />
    </>
  ),
  warning: <path d="M12 3 2 20h20L12 3zM12 10v4M12 17v0" />,
};

interface Notice {
  kind: keyof typeof icons;
  title: string;
  children?: ReactNode;
}

export function Notice({ kind, title, children }: Notice) {
  return (
    <div className={`notice ${kind}`}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        {icons[kind]}
      </svg>
      <div>
        <p className="notice-title">{title}</p>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}
