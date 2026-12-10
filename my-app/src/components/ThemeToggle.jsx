import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons.jsx";

const THEME_STORAGE_KEY = "qr-studio-theme";
const THEME_COLORS = { light: "#f6f7f9", dark: "#0b0d12" };

const systemQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

function savedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null; // storage can be unavailable (private mode)
  }
}

function initialTheme() {
  // index.html sets data-theme before first paint; fall back to the OS setting
  const preset = document.documentElement.dataset.theme;
  if (preset === "dark" || preset === "light") return preset;
  return systemQuery()?.matches ? "dark" : "light";
}

/**
 * Follows the system theme until the visitor picks one; that choice is remembered
 * in localStorage and wins from then on.
 */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Both theme-color tags (light and dark media) follow the theme in use
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", THEME_COLORS[theme]);
    });
  }, [theme]);

  // Track live OS changes (such as automatic dark mode at sunset) while no choice is saved
  useEffect(() => {
    const query = systemQuery();
    if (!query) return undefined;
    const onChange = (e) => {
      if (!savedTheme()) setTheme(e.matches ? "dark" : "light");
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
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
