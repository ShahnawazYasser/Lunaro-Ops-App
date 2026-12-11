import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { currentMonthInKarachi } from "@/lib/dates";
import { getMyEntries, getStaffVenues } from "@/lib/data/entries";
import MyEntriesClient from "./MyEntriesClient";

export const preferredRegion = "sin1";

export default async function MyEntriesPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const month = currentMonthInKarachi();
  const [venues, initial] = await Promise.all([
    // Same venue list as /entry: active, and never a payout venue (Lanes).
    getStaffVenues(),
    getMyEntries(session.userId, month),
  ]);

  return (
    <MyEntriesClient
      user={{ id: session.userId, name: session.name, role: session.role }}
      venues={venues}
      initialMonth={month}
      initial={initial}
    />
  );
}
