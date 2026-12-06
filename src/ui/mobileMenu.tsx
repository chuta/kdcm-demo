"use client";
// Hamburger menu for small screens. The panel opens below the header (which must be `relative`),
// closes on navigation, on a link click, on Escape, and when the button is pressed again.
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";

export function MobileMenu({ children, panelClassName = "", buttonClassName = "" }: { children: ReactNode; panelClassName?: string; buttonClassName?: string }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const id = useId();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((o) => !o)}
        data-testid="menu-toggle"
        className={`inline-flex h-10 w-10 items-center justify-center rounded-md md:hidden ${buttonClassName}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <div
          id={id}
          data-testid="mobile-menu"
          className={`absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-7rem)] overflow-y-auto shadow-xl md:hidden ${panelClassName}`}
          onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}
        >
          {children}
        </div>
      )}
    </>
  );
}
