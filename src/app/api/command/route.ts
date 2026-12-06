import { NextResponse } from "next/server";
import { runCommand, resetDemo } from "@/server/market";
import { currentUser } from "@/server/session";

export async function POST(req: Request) {
  const { name, args } = await req.json();
  if (name === "demo.reset") {
    const t = Date.now();
    resetDemo();
    return NextResponse.json({ ok: true, result: { ms: Date.now() - t } });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Choose a demo user first.", code: "no_user" });
  return NextResponse.json(await runCommand(user, name, args));
}
