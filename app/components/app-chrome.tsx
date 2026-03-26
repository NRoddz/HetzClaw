"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type AppChromeProps = {
  children: ReactNode;
  latestVersion: string | null;
  checkedAt: string | null;
  versionError: string | null;
};

type NavItem = {
  label: string;
  href: string;
  active: boolean;
};

function formatCheckedAt(value: string | null) {
  if (!value) return "No version check yet";

  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC"
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function AppChrome({ children, latestVersion, checkedAt, versionError }: AppChromeProps) {
  const pathname = usePathname();
  const currentInstanceHref = pathname.startsWith("/instances/") ? pathname.split("/history")[0] : null;

  const navItems: NavItem[] = [
    {
      label: "Fleet",
      href: "/",
      active: pathname === "/"
    },
    {
      label: "Imports",
      href: "/#imports",
      active: false
    },
    {
      label: "Instance",
      href: currentInstanceHref ?? "/",
      active: pathname.startsWith("/instances/")
    }
  ];

  return (
    <div className="shell-frame">
      <aside className="shell-rail">
        <div className="rail-brand">
          <Link href="/" className="brand-link">
            <span className="brand-kicker">HetzClaw</span>
            <strong className="brand-title">Control Plane</strong>
          </Link>
          <p className="rail-copy">Editorial ops shell for managing instances, drift, onboarding, and runtime updates.</p>
        </div>

        <nav className="rail-nav" aria-label="Primary">
          {navItems.map((item) => (
            <Link key={item.label} href={item.href} className={`rail-link ${item.active ? "is-active" : ""}`}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="rail-status surface surface-quiet">
          <span className="mini-label">Latest release</span>
          <strong className="rail-status-value">{latestVersion ?? "Unavailable"}</strong>
          <p className="rail-status-meta">
            {versionError ? versionError : `Checked ${formatCheckedAt(checkedAt)}`}
          </p>
        </div>
      </aside>

      <div className="shell-stage">
        <header className="shell-topbar">
          <div>
            <p className="mini-label">HetzClaw</p>
            <div className="topbar-path">{pathname.startsWith("/instances/") ? "Instance workspace" : "Fleet overview"}</div>
          </div>

          <div className="topbar-actions">
            <div className={`topbar-release ${latestVersion ? "is-live" : "is-muted"}`}>
              <span className="status-dot" aria-hidden="true" />
              <span>{latestVersion ?? "Latest version unavailable"}</span>
            </div>
            <Link className="button" href="/#create-instance">
              Create instance
            </Link>
          </div>
        </header>

        <div className="shell-content">{children}</div>
      </div>
    </div>
  );
}
