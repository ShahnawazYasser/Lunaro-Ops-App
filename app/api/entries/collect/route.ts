import { NextRequest, NextResponse } from "next/server";
import { requireOwner, fail, dbError } from "@/lib/api";
import { isIsoDate, isUuid } from "@/lib/validate";
import { supabaseAdmin, supabaseAsActor } from "@/lib/supabase/server";

export const preferredRegion = "sin1";

// Bulk "Collect all from <name>" (Chunk 15b). Owner-only.
//   GET  ?userId=&upTo=YYYY-MM-DD → { count, cash } the owner is about to collect
//   POST { userId, upTo }         → marks every uncollected entry of that person
//                                    dated on or before upTo as collected

function parse(userId: unknown, upTo: unknown): { userId: string; upTo: string } | null {
  if (!isUuid(userId) || !isIsoDate(upTo)) return null;
  return { userId, upTo };
}

export async function GET(request: NextRequest) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;

  const sp = request.nextUrl.searchParams;
  const args = parse(sp.get("userId"), sp.get("upTo"));
  if (!args) return fail(400, "Pick a person and a date.");

  const { data, error } = await supabaseAdmin
    .from("shift_entries")
    .select("cash_received")
    .eq("user_id", args.userId)
    .eq("cash_collected", false)
    .lte("entry_date", args.upTo);
  if (error) return dbError(error);

  const rows = data ?? [];
  return NextResponse.json({ count: rows.length, cash: rows.reduce((s, r) => s + r.cash_received, 0) });
}

export async function POST(request: NextRequest) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail(400, "Invalid request body");
  }
  const b = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const args = parse(b.userId, b.upTo);
  if (!args) return fail(400, "Pick a person and a date.");

  // As the owner, so each row's change history records who collected it.
  const { data, error } = await supabaseAsActor(session.userId)
    .from("shift_entries")
    .update({ cash_collected: true, cash_collected_at: new Date().toISOString() })
    .eq("user_id", args.userId)
    .eq("cash_collected", false)
    .lte("entry_date", args.upTo)
    .select("cash_received");
  if (error) return dbError(error);

  const rows = data ?? [];
  return NextResponse.json({ count: rows.length, cash: rows.reduce((s, r) => s + r.cash_received, 0) });
}
