import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { ResetButton, Toaster, UserPicker } from "@/ui/client";
import { dateTime } from "@/ui/format";
import { store } from "@/server/market";
import { currentUser } from "@/server/session";
import { pickerUsers } from "@/server/view";
import { NavLinks } from "@/ui/nav";

export const metadata = { title: "KDCM concept demonstrator" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  const cfg = store().getConfig();
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="bg-amber-300 px-4 py-1 text-center text-xs font-semibold text-amber-950" data-testid="demo-banner">
          Demo environment: illustrative data · Test environment · Not approved for live trading
        </div>
        <header className="bg-stone-900 text-stone-100">
          <div className="mx-auto flex max-w-[1240px] items-center gap-4 px-5 py-2">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-lg font-bold tracking-tight">KDCM</span>
              <span className="hidden text-xs text-stone-400 xl:inline">Kenya Digital Commodity Market (working name)</span>
            </Link>
            <div className="ml-auto flex items-center gap-3">
              <span className="num text-xs text-stone-300" title="Demo clock (EAT). The admin can advance it.">
                Demo clock <span className="font-semibold text-stone-50" data-testid="demo-clock">{dateTime(cfg.clock)}</span>
              </span>
              {cfg.sandbox.killSwitch && <span className="rounded bg-rose-600 px-2 py-0.5 text-xs font-bold">KILL SWITCH ON</span>}
              <UserPicker users={pickerUsers()} current={user?.id} />
              <ResetButton />
            </div>
          </div>
          <NavLinks role={user?.role} />
        </header>
        <main>{children}</main>
        <footer className="mx-auto max-w-[1240px] px-5 py-8 text-xs text-stone-500">
          Concept demonstrator by UTribe. All organizations, people and figures are invented or illustrative. Elements marked Simulated stand in for external systems.
        </footer>
        <Toaster />
      </body>
    </html>
  );
}
