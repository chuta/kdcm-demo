import "server-only";
import { cookies } from "next/headers";
import { store, userById } from "./market";
import type { Participant, User } from "../domain/types";
import type { Store } from "../domain/store";

export const USER_COOKIE = "kdcm_user";

/** The demo user chosen in the picker. No passwords (PRD: demo user picker). */
export async function currentUser(): Promise<User | undefined> {
  const id = (await cookies()).get(USER_COOKIE)?.value;
  return userById(id);
}

/**
 * Nobody chosen yet: a public visitor, never the exchange administrator. A visitor sees what the
 * public sees (no reserves, no restricted screens) and cannot act: /api/command refuses without a user.
 */
export const VISITOR: User = { id: "visitor", name: "Visitor (no role chosen)", participantId: "visitor", role: "public" };
const VISITOR_ORG: Participant = { id: "visitor", name: "Public visitor", regNo: "", role: "public", address: "", contactName: "", contactEmail: "", status: "approved" };

export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? VISITOR;
}

/** The user's organization; the visitor has none in the store. */
export function participantOf(s: Store, user: User): Participant {
  return s.get("participants", user.participantId) ?? VISITOR_ORG;
}
