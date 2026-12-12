import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/server";
import RecurringClient from "./RecurringClient";

export const preferredRegion = "sin1";

export default async function RecurringPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");
  if (session.role !== "owner") redirect("/entry");

  const venueRes = await supabaseAdmin
    .from("venues")
    .select("id, name, active, collects_payments, default_price, paper_reorder_at")
    .order("name");
  const all = venueRes.data ?? [];
  // Settings only matter where staff log shifts: active, non-payout venues.
  const settings = all
    .filter((v) => v.active && !v.collects_payments)
    .map((v) => ({ id: v.id, name: v.name, defaultPrice: v.default_price, paperReorderAt: v.paper_reorder_at }));

  return (
    <RecurringClient
      venues={all.map((v) => ({ id: v.id, name: v.name }))}
      venueSettings={settings}
    />
  );
}
