"use client";

import { useSyncExternalStore } from "react";

const changeEvent = "tamed-site-theme-change";
const preferenceKey = "tamed.site-theme";
const systemQuery = "(prefers-color-scheme: dark)";

function isDark() {
  const theme = document.documentElement.dataset.siteTheme;
  return theme ? theme === "dark" : window.matchMedia(systemQuery).matches;
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(systemQuery);
  query.addEventListener("change", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    query.removeEventListener("change", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const theme = isDark() ? "light" : "dark";
    document.documentElement.dataset.siteTheme = theme;
    try {
      localStorage.setItem(preferenceKey, theme);
    } catch {
      // The theme still works for the current page when storage is unavailable.
    }
    window.dispatchEvent(new Event(changeEvent));
  }

  return (
    <button type="button" className="site-theme-toggle" aria-label="Dark mode" aria-pressed={dark} onClick={toggle}>
      <svg className="site-theme-moon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M20.5 15A8.8 8.8 0 0 1 9 3.5 8.8 8.8 0 1 0 20.5 15Z" />
      </svg>
      <svg className="site-theme-sun" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" />
      </svg>
    </button>
  );
}

