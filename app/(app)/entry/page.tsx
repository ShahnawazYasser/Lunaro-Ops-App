import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { getCashHeld, getStaffVenues } from "@/lib/data/entries";
import EntryClient from "./EntryClient";

export const preferredRegion = "sin1";

export default async function EntryPage() {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");

  const [venues, holding] = await Promise.all([
    getStaffVenues(),
    // The line is a nice-to-have: if it can't load, the form still works.
    getCashHeld(session.userId).catch(() => ({ amount: 0, shifts: 0 })),
  ]);

  return (
    <EntryClient
      user={{ id: session.userId, name: session.name, role: session.role }}
      venues={venues}
      holding={holding}
    />
  );
}
