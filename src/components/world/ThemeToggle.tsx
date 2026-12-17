"use client";

import { useState } from "react";

export type ThemeChoice = "auto" | "light" | "dark";
const NEXT: Record<ThemeChoice, ThemeChoice> = { auto: "light", light: "dark", dark: "auto" };
const WORD: Record<ThemeChoice, string> = { auto: "Auto", light: "Light", dark: "Dark" };

export function ThemeToggle({ initial }: { initial: ThemeChoice }) {
  const [theme, setTheme] = useState(initial);
  return (
    <button
      type="button"
      className="wt-btn"
      aria-label={`Theme: ${WORD[theme]}. Change theme`}
      onClick={(e) => {
        const t = NEXT[theme];
        setTheme(t);
        document.cookie = `w-theme=${t}; path=/; max-age=31536000; samesite=lax`;
        (e.currentTarget.closest(".world") as HTMLElement | null)?.setAttribute("data-theme", t);
      }}
    >
      <span aria-hidden>{theme === "dark" ? "☾" : theme === "light" ? "☀" : "◐"}</span>
      <span className="wt-btn-word">{WORD[theme]}</span>
    </button>
  );
}
