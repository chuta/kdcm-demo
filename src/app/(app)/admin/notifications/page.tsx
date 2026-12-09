import Link from "next/link";
import { ActionButton } from "@/ui/client";
import { dateTime } from "@/ui/format";
import { Card, Page, Sim, Stat, Status, Table, Tabs } from "@/ui/kit";
import { EventEditor } from "@/ui/notifications";
import { EVENTS, eventSettings } from "@/domain/notify";
import { ADMIN_TABS } from "@/ui/tabs";
import { store } from "@/server/market";
import { requireUser } from "@/server/session";

const CH: Record<string, string> = { in_app: "In-app", email: "Email", sms: "SMS" };

// D51: the event catalogue (configuration, not code) and the delivery log.
export default async function Notifications({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
  const { failed } = await searchParams;
  const s = store();
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const all = s.list("deliveries");
  const log = (failed ? all.filter((d) => d.status !== "delivered") : all).sort((a, b) => Number(b.id.slice(3)) - Number(a.id.slice(3))).slice(0, 40);
  const count = (st: string) => all.filter((d) => d.status === st).length;
  const retried = all.filter((d) => d.attempts > 1).length;
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const notes = new Map(s.list("notifications").map((n) => [n.id, n]));
  return (
    <Page title="Exchange administrator" subtitle="Notifications: event catalogue and delivery log">
      <Tabs items={ADMIN_TABS} active="/admin/notifications" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Messages sent" value={s.list("notifications").length.toLocaleString()} />
        <Stat label="Deliveries" value={all.length.toLocaleString()} hint="in-app, email and SMS" />
        <Stat label="Delivered after a retry" value={retried} />
        <Stat label="Failing now" value={<span data-testid="deliveries-failing">{count("failed") + count("flagged")}</span>} hint={`${count("flagged")} flagged after 3 attempts`} />
      </div>
      <Card title="Event catalogue" actions={<span className="text-xs text-stone-500">Held in configuration: change channels, recipients and whether an event is mandatory without code.</span>}>
        <div data-testid="event-catalogue">
          <Table
            head={["Event", "Group", "Channels, recipients and mandatory"]}
            rows={EVENTS.map((ev) => {
              const set = eventSettings(s, ev);
              return [
                <span key="l" className="font-medium">{ev.label}</span>,
                <span key="g" className="text-xs text-stone-500">{ev.group}</span>,
                isAdmin ? <EventEditor key="e" code={ev.code} channels={set.channels} recipients={set.recipients} mandatory={set.mandatory} options={ev.options} />
                  : <span key="e" className="text-xs">{set.channels.map((c) => CH[c]).join(", ")} · {set.recipients.map((r) => ev.options[r]).join(", ")}{set.mandatory ? " · mandatory" : ""}</span>,
              ];
            })}
          />
        </div>
        <p className="mt-2 text-xs text-stone-500">Messages never carry another party&apos;s confidential data: a buyer&apos;s message has no reserve price or anyone else&apos;s balance. Templates exist in English and, for money and market events, Swahili.</p>
      </Card>
      <Card title={<>Delivery log <Sim what="Email and SMS provider" /></>} actions={<span className="flex items-center gap-3 text-sm">
        <Link href={failed ? "/admin/notifications" : "/admin/notifications?failed=1"} className="text-emerald-800 underline">{failed ? "Show all" : "Show failures only"}</Link>
        {isAdmin && <ActionButton cmd="notifications.retry" label="Retry failed now" success="Retry run finished." testId="retry-deliveries" />}
      </span>}>
        <div data-testid="delivery-log">
          <Table
            empty={failed ? "No failed deliveries." : "Nothing sent yet."}
            head={["Last attempt", "Event", "Recipient", "Channel", "To", "Attempts", "Status"]}
            rows={log.map((d) => [
              dateTime(d.lastAttemptAt),
              <span key="e" className="text-xs">{notes.get(d.notificationId)?.title ?? d.event}</span>,
              name(d.participantId),
              CH[d.channel],
              <span key="t" className="text-xs text-stone-600">{d.to}</span>,
              d.attempts,
              <span key="s" className="flex flex-col"><Status s={d.status === "failed" ? "retrying" : d.status} tone={d.status === "delivered" ? "green" : d.status === "flagged" ? "red" : "amber"} />{d.error && <span className="text-[11px] text-rose-800">{d.error}</span>}</span>,
            ])}
          />
        </div>
        <p className="mt-2 text-xs text-stone-500">Latest 40 deliveries, newest first. Failed email and SMS are retried each time the demo clock moves, or now with the button. After three failed attempts a delivery is flagged here for the exchange to follow up.</p>
      </Card>
    </Page>
  );
}
