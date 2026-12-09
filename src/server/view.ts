import "server-only";
import { ROLE_LABELS } from "@/domain/permissions";
import type { Role, User } from "@/domain/types";
import { canSeeReserve } from "@/domain/reserve";
import { money } from "@/ui/format";
import type { Store } from "@/domain/store";
import { store } from "./market";
import { requireUser } from "./session";

const DEFAULT_PERSONA: Record<Role, string> = {
  cooperative: "u-grace", warehouse: "u-samuel", certifier: "u-joyce", buyer: "u-daniel", broker: "u-brian",
  bank: "u-esther", admin: "u-ops", compliance: "u-comp", lender: "u-wanjiru", public: "u-ops",
};

/**
 * Who a workspace shows. If the chosen demo user has this role, it is them; otherwise the
 * default persona, shown read-only with a note (any action is still checked on the server).
 */
export async function workspace(role: Role) {
  const user = await requireUser();
  const s = store();
  const viewing: User = user.role === role ? user : s.get("users", DEFAULT_PERSONA[role])!;
  const participant = s.get("participants", viewing.participantId)!;
  return { s, user, viewing, participant, isSelf: user.role === role, roleLabel: ROLE_LABELS[role] };
}

export function pickerUsers() {
  const s = store();
  const main = new Set(Object.values(DEFAULT_PERSONA).concat(["u-amina"]));
  return s.list("users").map((u) => ({
    id: u.id,
    name: u.name,
    role: ROLE_LABELS[u.role],
    org: s.get("participants", u.participantId)!.name,
    group: main.has(u.id) ? "Demo roles" : "More participants",
  }));
}

/** D50: a reserve cell for a table. The signed-in user's own rights decide, never the persona shown. */
export function reserveText(s: Store, user: { role: Role; participantId: string }, l: { reservePrice: number; sellerId: string }): string {
  return canSeeReserve(s, user, l.sellerId) ? money(l.reservePrice) : "Sealed";
}
