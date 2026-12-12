import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { currentMonthInKarachi } from "@/lib/dates";
import { getEntries } from "@/lib/data/entries";
import { supabaseAdmin } from "@/lib/supabase/server";
import EntriesClient, { type EntryFilter } from "./EntriesClient";
import { isUuid } from "@/lib/validate";

const FILTER_PARAMS: Record<string, EntryFilter> = {
  uncollected: "uncollected",
  short: "short",
  edited: "edited",
  no_sales: "no_sales",
};

export const preferredRegion = "sin1";

export default async function EntriesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[]; user?: string | string[] }>;
}) {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");
  if (session.role !== "owner") redirect("/entry");

  const month = currentMonthInKarachi();
  const [venueRes, initial] = await Promise.all([
    supabaseAdmin.from("venues").select("id, name, default_price").order("name"),
    getEntries(month),
  ]);
  const sp = await searchParams;
  const filterParam = typeof sp.filter === "string" ? sp.filter : "";
  const userParam = typeof sp.user === "string" && isUuid(sp.user) ? sp.user : null;
  const venues = (venueRes.data ?? []).map((v) => ({ id: v.id, name: v.name, defaultPrice: v.default_price }));

  return (
    <EntriesClient
      venues={venues}
      initialMonth={month}
      initial={initial}
      initialFilter={FILTER_PARAMS[filterParam] ?? "all"}
      initialUser={userParam}
    />
  );
}
