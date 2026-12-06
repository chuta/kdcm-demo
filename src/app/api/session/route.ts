import { NextResponse } from "next/server";
import { USER_COOKIE } from "@/server/session";
import { userById } from "@/server/market";

export async function POST(req: Request) {
  const { userId } = await req.json();
  const user = userById(userId);
  if (!user) return NextResponse.json({ ok: false, error: "Unknown user" }, { status: 400 });
  const res = NextResponse.json({ ok: true, role: user.role });
  res.cookies.set(USER_COOKIE, user.id, { path: "/", sameSite: "lax" });
  return res;
}
