// Unit of work for one command: who is acting, on which store, at what (demo) time.
// Every write goes through save()/create(), which append an audit event (rule 12).
import { refuse } from "./errors";
import { dispatch } from "./notify";
import { roleCan, ROLE_LABELS, type Action } from "./permissions";
import type { Collections, CollectionName, Store } from "./store";
import type { Actor, MarketConfig, Participant } from "./types";

export const SYSTEM_ACTOR: Actor = { userId: "system", participantId: "kdcm", role: "admin" };

export class Ctx {
  constructor(
    public readonly store: Store,
    public readonly actor: Actor,
    private readonly isSystem = false,
  ) {}

  static system(store: Store): Ctx {
    return new Ctx(store, SYSTEM_ACTOR, true);
  }

  get config(): MarketConfig {
    return this.store.getConfig();
  }

  now(): string {
    return this.store.getConfig().clock;
  }

  get<C extends CollectionName>(c: C, id: string, label = "Record"): Collections[C] {
    const v = this.store.get(c, id);
    if (!v) refuse("not_found", `${label} ${id} was not found.`);
    return v;
  }

  find<C extends CollectionName>(c: C, pred: (v: Collections[C]) => boolean): Collections[C] | undefined {
    return this.store.list(c).find(pred);
  }

  filter<C extends CollectionName>(c: C, pred: (v: Collections[C]) => boolean): Collections[C][] {
    return this.store.list(c).filter(pred);
  }

  /** Write an entity and record before/after in the audit log. */
  save<C extends CollectionName>(c: C, obj: Collections[C], action: string, note?: string): Collections[C] {
    const id = (obj as { id: string }).id;
    const before = this.store.get(c, id) ?? null;
    this.store.put(c, obj);
    const ev = this.store.appendAudit({
      at: this.now(),
      actorId: this.actor.userId,
      role: this.isSystem ? "system" : this.actor.role,
      action,
      entity: c,
      entityId: id,
      before,
      after: obj,
      note,
    });
    dispatch(this.store, ev); // D51: notices raised by this change, in the same transaction
    return obj;
  }

  audit(action: string, entity: string, entityId: string, note?: string, after: unknown = null) {
    const ev = this.store.appendAudit({
      at: this.now(),
      actorId: this.actor.userId,
      role: this.isSystem ? "system" : this.actor.role,
      action,
      entity,
      entityId,
      before: null,
      after,
      note,
    });
    dispatch(this.store, ev);
  }

  /** Reference like TR-2026-000001, numbered per prefix. */
  ref(prefix: string): string {
    const n = this.store.nextSeq(prefix);
    return `${prefix}-${this.now().slice(0, 4)}-${String(n).padStart(6, "0")}`;
  }

  id(prefix: string): string {
    return `${prefix.toLowerCase()}_${this.store.nextSeq("id:" + prefix)}`;
  }

  participant(id = this.actor.participantId): Participant {
    return this.get("participants", id, "Participant");
  }

  /**
   * Permission check plus rule 1: only approved participants act; suspended ones only view.
   */
  authorize(action: Action): void {
    if (this.isSystem) return;
    if (!roleCan(this.actor.role, action)) {
      refuse("forbidden", `The ${ROLE_LABELS[this.actor.role]} role cannot do this (${action}).`);
    }
    if (this.actor.role === "public") return;
    const p = this.participant();
    assertParticipantActive(p);
  }

  history<S extends string>(status: S, note?: string) {
    return { status, at: this.now(), by: this.actor.userId, note };
  }
}

export function assertParticipantActive(p: Participant): void {
  if (p.status === "suspended") {
    refuse("participant_suspended", `${p.name} is suspended and can only view.${p.statusReason ? ` Reason: ${p.statusReason}` : ""}`);
  }
  if (p.status !== "approved") {
    refuse("participant_not_approved", `${p.name} is not approved yet (status: ${p.status}).`);
  }
}
