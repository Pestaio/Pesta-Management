"use client";

import { useRouter } from "next/navigation";

export function PmSwitcher({ options, current }: { options: { id: string; name: string; href: string }[]; current: string }) {
  const router = useRouter();
  const name = options.find((o) => o.id === current)?.name ?? "";
  return (
    <label className="wt-switch">
      <span className="wt-avatar" aria-hidden>
        {current === "all" ? "All" : initials(name)}
      </span>
      <span className="wt-switch-text">
        <span className="wt-kicker">{current === "all" ? "Portfolio of" : "Town of"}</span>
        <select
          className="w-head wt-select"
          value={current}
          aria-label="Property manager"
          onChange={(e) => {
            const o = options.find((x) => x.id === e.target.value);
            if (o) router.push(o.href);
          }}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
