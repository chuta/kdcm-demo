"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLE_HOME } from "./client";

const LINKS: [string, string, string?][] = [
  ["/start", "Demo journey"],
  ["/admin", "Exchange admin", "admin"],
  ["/warehouse", "Warehouse", "warehouse"],
  ["/certification", "Certification", "certifier"],
  ["/cooperative", "Cooperative", "cooperative"],
  ["/buyer", "Buyer", "buyer"],
  ["/broker", "Broker", "broker"],
  ["/bank", "Settlement bank", "bank"],
  ["/lender", "Lender", "lender"],
  ["/compliance", "Compliance", "compliance"],
  ["/reconciliation", "Reconciliation"],
  ["/financing", "Financing"],
  ["/market", "Market data"],
  ["/notices", "Notices"],
  ["/members", "Members"],
  ["/regulations", "Regulations in practice"],
  ["/reports", "Reports"],
  ["/audit", "Audit log"],
  ["/membership", "Membership"],
];

export function NavLinks({ role, vertical }: { role?: string; vertical?: boolean }) {
  const path = usePathname();
  return (
    <nav className={vertical ? "grid grid-cols-2 gap-1 text-sm" : "mx-auto hidden max-w-[1240px] gap-1 overflow-x-auto px-3 pb-1.5 text-sm md:flex"}>
      {LINKS.map(([href, text, r]) => {
        const active = path === href || path.startsWith(href + "/");
        const mine = r && ROLE_HOME[role ?? ""] === href;
        return (
          <Link key={href} href={href} className={`whitespace-nowrap rounded-md px-2.5 ${vertical ? "py-2" : "py-1"} ${active ? "bg-stone-100 text-stone-900" : "text-stone-300 hover:bg-stone-800 hover:text-white"}`}>
            {text}
            {mine && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle" title="Your role" />}
          </Link>
        );
      })}
    </nav>
  );
}
