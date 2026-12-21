import { NextResponse } from "next/server";
import { DEMO } from "@/lib/config";
import { serverEngine, userFromRequest } from "@/lib/server/engine";

// Verwijdert het inlog-account. De gegevens in public zijn dan al weg (delete_my_account),
// en wat er nog over is verdwijnt via "on delete cascade".
export async function DELETE(req: Request) {
  if (DEMO) return NextResponse.json({ demo: true });
  const { admin } = serverEngine();
  const user = await userFromRequest(req, admin);
  if (!user) return NextResponse.json({ error: "niet ingelogd" }, { status: 401 });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
