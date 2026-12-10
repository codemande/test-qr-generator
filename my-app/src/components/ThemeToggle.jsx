import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons.jsx";

const STORAGE_KEY = "qr-studio-theme";

function initialTheme() {
  // index.html sets data-theme before first paint; fall back to the OS setting
  const preset = document.documentElement.dataset.theme;
  if (preset === "dark" || preset === "light") return preset;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      theme === "dark" ? "#0b0d12" : "#f6f7f9"
    );
  }, [theme]);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // storage can be unavailable (private mode); the toggle still works
    }
  };

  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      onClick={toggle}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Light theme" : "Dark theme"}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
