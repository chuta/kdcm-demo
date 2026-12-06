// Shared pieces of the public site (landing and membership pages).
import Link from "next/link";
import type { ReactNode } from "react";
import { MobileMenu } from "./mobileMenu";

export function DemoBanner() {
  return (
    <div className="bg-amber-300 px-4 py-1 text-center text-xs font-semibold text-amber-950" data-testid="demo-banner">
      Demo environment: illustrative data · Test environment · Not approved for live trading
    </div>
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0" aria-hidden>
      <rect width="40" height="40" rx="11" fill="#047857" />
      <ellipse cx="20" cy="20" rx="9" ry="12.5" transform="rotate(35 20 20)" fill="#fcd34d" />
      <path d="M14.5 27.5c4-3 3-9 0-11.5M14.5 16c3.5-4 9-4.5 11-1.5" transform="rotate(8 20 20)" fill="none" stroke="#047857" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Top navigation on a dark green background. `home` marks the landing page, whose section links are anchors. */
export function SiteNav({ home }: { home?: boolean }) {
  const a = (hash: string) => (home ? hash : `/${hash}`);
  return (
    <nav className="relative z-30 mx-auto flex max-w-[1320px] items-center gap-8 px-6 py-5 lg:px-10">
      <Link href="/" className="flex items-center gap-3">
        <Logo />
        <span className="leading-tight">
          <span className="block text-lg font-bold tracking-tight">KDCM</span>
          <span className="hidden text-[11px] text-emerald-100/70 sm:block">Kenya Digital Commodity Exchange Market</span>
        </span>
      </Link>
      <div className="ml-auto hidden items-center gap-7 text-sm text-emerald-50/80 md:flex">
        <a href={a("#how")} className="hover:text-white">How it works</a>
        <a href={a("#products")} className="hover:text-white">Products</a>
        <Link href="/membership" className="hover:text-white">Membership</Link>
        <Link href="/market" className="hover:text-white">Market data</Link>
      </div>
      <Link href="/start?intro=1" className="ml-auto whitespace-nowrap rounded-full border border-white/25 px-4 py-2 text-sm font-medium hover:bg-white/10 md:ml-0">
        Access KDCM
      </Link>
      <MobileMenu buttonClassName="-mr-2 text-white hover:bg-white/10" panelClassName="border-t border-white/10 bg-[#0a2a1f] px-6 pb-3 pt-1 text-white">
        <ul className="divide-y divide-white/10 text-base" aria-label="Site menu">
          {[
            [a("#how"), "How it works"],
            [a("#products"), "Products"],
            ["/membership", "Membership"],
            ["/market", "Market data"],
            ["/notices", "Notices"],
            ["/members", "Members register"],
            ["/regulations", "Regulations in practice"],
          ].map(([href, text]) => (
            <li key={href}><Link href={href} className="block py-3 text-emerald-50/90 hover:text-white">{text}</Link></li>
          ))}
        </ul>
      </MobileMenu>
    </nav>
  );
}

/** A compact dark page header for inner site pages. */
export function SiteHero({ eyebrow, title, text, children }: { eyebrow: string; title: ReactNode; text: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden bg-[#0a2a1f] text-white">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_80%_0%,rgba(16,185,129,0.25),transparent_60%),radial-gradient(40%_60%_at_0%_100%,rgba(252,211,77,0.10),transparent_70%)]" />
      <SiteNav />
      <div className="mx-auto max-w-[1320px] px-6 pb-16 pt-8 lg:px-10 lg:pb-20">
        <p className="text-sm font-semibold text-amber-300">{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance lg:text-5xl">{title}</h1>
        <div className="mt-5 max-w-2xl text-lg leading-relaxed text-emerald-50/80">{text}</div>
        {children}
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-[#071d16] text-emerald-50/60">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-6 px-6 py-12 text-sm md:flex-row md:items-start lg:px-10">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="leading-tight">
            <span className="block font-semibold text-white">KDCM</span>
            <span className="block text-xs">Kenya Digital Commodity Exchange Market (working name)</span>
          </span>
        </div>
        <p className="max-w-xl text-xs leading-relaxed md:ml-auto">
          A concept demonstrator. All organizations, people and figures are invented or illustrative, and nothing here is approved for live
          trading. Concept demonstrator by UTribe.
        </p>
      </div>
    </footer>
  );
}

export function Check({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
