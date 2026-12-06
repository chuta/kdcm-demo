import "server-only";
import { cookies } from "next/headers";
import { store, userById } from "./market";
import type { User } from "../domain/types";

export const USER_COOKIE = "kdcm_user";

/** The demo user chosen in the picker. No passwords (PRD: demo user picker). */
export async function currentUser(): Promise<User | undefined> {
  const id = (await cookies()).get(USER_COOKIE)?.value;
  return userById(id);
}

export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? store().get("users", "u-ops")!;
}
