// D51: member inbox, preferences, and the exchange's control of the event catalogue.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { EVENTS, eventSettings, retryFailed } from "../notify";
import type { Channel, NotificationEventSettings } from "../types";

const CHANNELS: Channel[] = ["in_app", "email", "sms"];

/** Mark one message, or all of the member's messages, as read. */
export function markRead(ctx: Ctx, id?: string): number {
  ctx.authorize("notifications.read");
  const pid = ctx.actor.participantId;
  const unread = ctx.filter("notifications", (n) => n.participantId === pid && !n.readAt && (!id || n.id === id));
  if (id && !unread.length && !ctx.find("notifications", (n) => n.id === id && n.participantId === pid)) refuse("not_found", "Message not found.");
  for (const n of unread) ctx.store.put("notifications", { ...n, readAt: ctx.now() });
  if (unread.length) ctx.audit("notifications.read", "notifications", id ?? pid, `${unread.length} marked read`);
  return unread.length;
}

/** A member switches an optional event's channel on or off, or picks a language. Mandatory events cannot be switched off. */
export function setPreference(ctx: Ctx, input: { event?: string; channel?: Channel; on?: boolean; lang?: "en" | "sw" }) {
  ctx.authorize("notifications.read");
  const p = ctx.participant();
  const prefs = { ...(p.notificationPrefs ?? {}) };
  if (input.lang) {
    if (!["en", "sw"].includes(input.lang)) refuse("invalid", "Choose English or Swahili.");
    prefs.lang = input.lang;
  }
  if (input.event) {
    const ev = EVENTS.find((e) => e.code === input.event) ?? refuse("not_found", `No event ${input.event}.`);
    if (!input.channel || !CHANNELS.includes(input.channel)) refuse("invalid", "Choose a channel.");
    const set = eventSettings(ctx.store, ev);
    if (set.mandatory && input.on === false) refuse("mandatory", `"${ev.label}" is mandatory and cannot be switched off.`);
    const key = `${ev.code}:${input.channel}`;
    const off = new Set(prefs.off ?? []);
    if (input.on === false) off.add(key); else off.delete(key);
    prefs.off = [...off];
  }
  return ctx.save("participants", { ...p, notificationPrefs: prefs }, "participant.notification_preferences", input.event ? `${input.event} ${input.channel} ${input.on === false ? "off" : "on"}` : `language ${input.lang}`);
}

/** The exchange changes an event's channels, recipients or mandatory flag, without code. */
export function configureEvent(ctx: Ctx, code: string, changes: Partial<NotificationEventSettings>) {
  ctx.authorize("notifications.configure");
  const ev = EVENTS.find((e) => e.code === code) ?? refuse("not_found", `No event ${code}.`);
  const next: NotificationEventSettings = { ...eventSettings(ctx.store, ev), ...changes };
  if (next.channels.some((c) => !CHANNELS.includes(c))) refuse("invalid", "Unknown channel.");
  if (next.recipients.some((r) => !(r in ev.options))) refuse("invalid", `Recipients must be among: ${Object.keys(ev.options).join(", ")}.`);
  if (!next.recipients.length) refuse("invalid", "An event needs at least one recipient.");
  if (next.mandatory && !next.channels.length) refuse("invalid", "A mandatory event needs at least one channel.");
  const cfg = ctx.config;
  ctx.store.putConfig({ ...cfg, notificationEvents: { ...(cfg.notificationEvents ?? {}), [code]: next } });
  ctx.audit("notifications.configured", "config", code, `${ev.label}: ${next.channels.join(", ") || "no channels"}; ${next.recipients.join(", ")}${next.mandatory ? "; mandatory" : ""}`, next);
  return next;
}

export function retryNow(ctx: Ctx) {
  ctx.authorize("notifications.configure");
  const r = retryFailed(ctx.store, ctx.now());
  ctx.audit("notifications.retried", "deliveries", "-", `${r.retried} retried, ${r.delivered} delivered, ${r.flagged} flagged`);
  return r;
}
