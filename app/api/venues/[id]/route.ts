import { NextRequest, NextResponse } from "next/server";
import { requireOwner, fail, dbError } from "@/lib/api";
import { int, money } from "@/lib/validate";
import { supabaseAdmin } from "@/lib/supabase/server";

export const preferredRegion = "sin1";

// PATCH /api/venues/[id] — owner-only. Venue settings shown on Fixed costs:
//   defaultPrice   usual price per print (pre-fills the entry form), or null
//   paperReorderAt warn on the dashboard when prints left on the roll fall to this, or null
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  if (!/^[a-z0-9_-]{1,40}$/.test(id)) return fail(400, "Unknown venue");

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail(400, "Invalid request body");
  }
  const b = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};

  const update: { default_price?: number | null; paper_reorder_at?: number | null } = {};
  if ("defaultPrice" in b) {
    if (b.defaultPrice === null || b.defaultPrice === "") update.default_price = null;
    else {
      const v = money(b.defaultPrice, 1, 100_000);
      if (v === null) return fail(400, "Price per print must be from 1 to 100,000.");
      update.default_price = v;
    }
  }
  if ("paperReorderAt" in b) {
    if (b.paperReorderAt === null || b.paperReorderAt === "") update.paper_reorder_at = null;
    else {
      const v = int(b.paperReorderAt, 0, 5000);
      if (v === null) return fail(400, "Paper warning must be a whole number from 0 to 5,000.");
      update.paper_reorder_at = v;
    }
  }
  if (Object.keys(update).length === 0) return fail(400, "Nothing to change");

  const { data, error } = await supabaseAdmin
    .from("venues")
    .update(update)
    .eq("id", id)
    .select("id, default_price, paper_reorder_at")
    .maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail(404, "Venue not found");

  return NextResponse.json({ venue: data });
}
