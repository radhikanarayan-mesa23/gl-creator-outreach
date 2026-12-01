"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function TopBar() {
  const path = usePathname();
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    const saved = document.documentElement.getAttribute("data-theme") as "light" | "dark" | null;
    setTheme(saved === "light" ? "light" : "dark");
  }, []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("pp-theme", next); } catch {}
  }

  return (
    <header className="top glass">
      <a href="/" className="brand" aria-label="GL Creator Outreach, home">
        GL <small>Creator Outreach</small>
      </a>
      <nav className="nav" aria-label="Main">
        <a href="/" aria-current={path === "/" ? "page" : undefined}>Upload</a>
        <a href="/status" aria-current={path === "/status" ? "page" : undefined}>Status</a>
        <a href="/how-it-works" aria-current={path === "/how-it-works" ? "page" : undefined}><span className="long">How it works</span><span className="short">How</span></a>
        <button className="icon-btn" onClick={toggle} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title="Toggle theme">
          <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
        </button>
      </nav>
    </header>
  );
}
