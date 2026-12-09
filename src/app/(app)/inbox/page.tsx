import Link from "next/link";
import { ActionButton } from "@/ui/client";
import { dateTime } from "@/ui/format";
import { Card, Note, Page, Sim, Table } from "@/ui/kit";
import { LangPicker, PrefToggle } from "@/ui/notifications";
import { EVENTS, eventSettings, inbox } from "@/domain/notify";
import { store } from "@/server/market";
import { requireUser } from "@/server/session";

const CH: Record<string, string> = { in_app: "In-app", email: "Email", sms: "SMS" };

// D51: a member's messages and notification preferences.
export default async function Inbox({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { all } = await searchParams;
  const s = store();
  const user = await requireUser();
  const me = s.get("participants", user.participantId)!;
  const messages = inbox(s, me.id);
  const shown = all ? messages : messages.slice(0, 30);
  const unread = messages.filter((n) => !n.readAt).length;
  const deliveries = s.list("deliveries").filter((d) => d.participantId === me.id);
  const byNote = new Map<string, typeof deliveries>();
  for (const d of deliveries) byNote.set(d.notificationId, [...(byNote.get(d.notificationId) ?? []), d]);
  const off = new Set(me.notificationPrefs?.off ?? []);
  const codes = EVENTS.filter((e) => e.code !== "security.code");
  return (
    <Page title="Messages" subtitle={`${me.name} · ${unread} unread`} actions={unread ? <ActionButton cmd="notifications.markRead" label="Mark all read" success="All messages marked read." testId="mark-all-read" /> : undefined}>
      <Note>Every change to your money, stock, receipts, orders, membership or obligations sends you a message. Email and SMS are <Sim what="Email and SMS provider" />: the log shows where each would go.</Note>
      <Card>
        {shown.length === 0 ? <p className="text-sm text-stone-500">No messages yet.</p> : (
          <ol className="divide-y divide-stone-100" data-testid="inbox">
            {shown.map((n) => (
              <li key={n.id} className={`grid gap-1 py-3 sm:grid-cols-[150px_1fr_auto] ${n.readAt ? "" : "bg-amber-50/60 -mx-4 px-4"}`} data-testid={`msg-${n.event}`}>
                <div className="text-xs text-stone-500 num">{dateTime(n.at)}</div>
                <div>
                  <div className="font-semibold">{!n.readAt && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle" aria-label="unread" />}{n.title}</div>
                  <p className="text-sm text-stone-700">{n.body} {n.link && <Link href={n.link} className="text-emerald-800 underline">Open</Link>}</p>
                </div>
                <div className="flex flex-wrap items-start gap-1 text-[11px] text-stone-500">
                  {(byNote.get(n.id) ?? []).filter((d) => d.channel !== "in_app").map((d) => (
                    <span key={d.id} title={`${d.to}${d.error ? ` · ${d.error}` : ""}`} className={`rounded px-1.5 py-0.5 ring-1 ring-inset ${d.status === "delivered" ? "ring-stone-300" : "bg-rose-50 text-rose-800 ring-rose-300"}`}>
                      {CH[d.channel]} {d.status === "delivered" ? "sent" : d.status}{d.attempts > 1 ? ` (${d.attempts} tries)` : ""}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}
        {!all && messages.length > shown.length && <p className="mt-2 text-xs text-stone-500">Showing the latest 30 of {messages.length}. <Link href="/inbox?all=1" className="underline">Show all</Link></p>}
      </Card>
      <Card title="What you receive" actions={<span className="flex items-center gap-2 text-xs text-stone-600">Language <LangPicker lang={me.notificationPrefs?.lang ?? "en"} /></span>}>
        <p className="mb-2 text-xs text-stone-500">Mandatory messages (money, obligations, suspensions, halts and one-time codes) cannot be switched off. The exchange sets which channels each event uses.</p>
        <div data-testid="prefs">
          <Table
            head={["Event", "In-app", "Email", "SMS", ""]}
            rows={codes.map((ev) => {
              const set = eventSettings(s, ev);
              const cell = (c: string) => set.channels.includes(c as never) ? <PrefToggle key={c} event={ev.code} channel={c} on={set.mandatory || !off.has(`${ev.code}:${c}`)} locked={set.mandatory} /> : <span key={c} className="text-stone-300">—</span>;
              return [ev.label, cell("in_app"), cell("email"), cell("sms"), set.mandatory ? <span key="m" className="text-xs font-medium text-stone-600">Mandatory</span> : null];
            })}
          />
        </div>
        <p className="mt-2 text-xs text-stone-500">One-time codes for withdrawals go by SMS only and are never kept in the inbox.</p>
      </Card>
    </Page>
  );
}
