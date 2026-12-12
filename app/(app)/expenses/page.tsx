import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth";
import { currentMonthInKarachi } from "@/lib/dates";
import { getExpenses, getOwedExpenses } from "@/lib/data/expenses";
import { supabaseAdmin } from "@/lib/supabase/server";
import ExpensesClient from "./ExpensesClient";

export const preferredRegion = "sin1";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ paidBy?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session) redirect("/login");
  if (session.role !== "owner") redirect("/entry");

  const month = currentMonthInKarachi();
  // The dashboard links here with ?paidBy=owed to show every staff expense
  // still waiting to be paid back, from any month.
  const { paidBy: rawPaidBy } = await searchParams;
  const paidBy =
    rawPaidBy === "employee" || rawPaidBy === "company" || rawPaidBy === "owed" ? rawPaidBy : "all";
  const [venueRes, employeeRes, initial] = await Promise.all([
    supabaseAdmin.from("venues").select("id, name").order("name"),
    // Pickers (who paid, salary for): active staff only. Past rows keep showing
    // their person via the API join, active or not.
    supabaseAdmin.from("users").select("id, name").eq("role", "employee").eq("active", true).order("name"),
    paidBy === "owed" ? getOwedExpenses() : getExpenses(session, month, { paidBy, userId: "all" }),
  ]);

  return (
    <ExpensesClient
      venues={venueRes.data ?? []}
      employees={employeeRes.data ?? []}
      initialMonth={month}
      initial={initial}
      initialPaidBy={paidBy}
    />
  );
}
