import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";

const THEME_STORAGE_KEY = "qr-studio-theme";
type Theme = "light" | "dark";

const THEME_COLORS: Readonly<Record<Theme, string>> = { light: "#f6f7f9", dark: "#0b0d12" };

// matchMedia is missing in some test and embedded environments
const systemQuery = (): MediaQueryList | undefined =>
  (window as Partial<Window>).matchMedia?.("(prefers-color-scheme: dark)");

function savedTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null; // storage can be unavailable (private mode)
  }
}

function initialTheme(): Theme {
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
  const [theme, setTheme] = useState<Theme>(initialTheme);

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
    const onChange = (e: MediaQueryListEvent) => {
      if (!savedTheme()) setTheme(e.matches ? "dark" : "light");
    };
    query.addEventListener("change", onChange);
    return () => {
      query.removeEventListener("change", onChange);
    };
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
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
