import type { ReactNode } from "react";

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CalendarDays, Clock3, Gift, Wallet, WalletCards, RefreshCw } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { RequireAuth } from "@/components/SiteChrome";
import { StaffShell, type StaffSection } from "@/components/staff/StaffShell";
import { Pagination } from "@/components/Pagination";

export const Route = createFileRoute("/staff-salary")({
  head: () => ({
    meta: [
      { title: "My Salary — SONARA" },
      {
        name: "description",
        content: "View your salary, pay rate, and bonus history.",
      },
    ],
  }),
  component: StaffSalaryPage,
});

type SalaryRate = {
  id: string;
  staff_id: string;
  staff_name?: string | null;
  monthly_salary?: number | string | null;
  working_days_per_week?: number | string | null;
  working_hours_per_day?: number | string | null;
  daily_rate?: number | string | null;
  effective_from?: string | null;
  effective_to?: string | null;
};

type ExpenseRecord = {
  id: string;
  staff_id: string | null;
  category: string;
  description: string;
  amount: number | string;
  expense_date: string;
};

const peso = (value: number | string | null | undefined) =>
  `₱${Number(value ?? 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const currentMonth = () => {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

function StaffSalaryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [selectedMonth, setSelectedMonth] = useState(currentMonth());

  // Salary and bonus history pagination
  const [salaryPage, setSalaryPage] = useState(1);
  const [salaryPageSize, setSalaryPageSize] = useState(5);

  // Pay rate history pagination
  const [ratePage, setRatePage] = useState(1);
  const [ratePageSize, setRatePageSize] = useState(5);

  const staffRoleQuery = useQuery({
    queryKey: ["my-staff-role", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id)
        .eq("role", "staff")
        .maybeSingle();

      if (error) throw error;

      return !!data;
    },
  });

  const isStaff = staffRoleQuery.data === true;

  const ratesQuery = useQuery({
    queryKey: ["my-salary-rates", user?.id],
    enabled: !!user?.id && isStaff,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_salary_rates")
        .select("*")
        .eq("staff_id", user!.id)
        .order("effective_from", { ascending: false });

      if (error) throw error;

      return (data ?? []) as SalaryRate[];
    },
  });

  const expensesQuery = useQuery({
    queryKey: ["my-salary-records", user?.id],
    enabled: !!user?.id && isStaff,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("business_expenses")
        .select("id, staff_id, category, description, amount, expense_date")
        .eq("staff_id", user!.id)
        .in("category", ["salary", "bonus"])
        .order("expense_date", { ascending: false });

      if (error) throw error;

      return (data ?? []) as ExpenseRecord[];
    },
  });

  const rates = ratesQuery.data ?? [];
  const records = expensesQuery.data ?? [];

  const currentRate = rates.find((rate) => !rate.effective_to) ?? rates[0] ?? null;

  const monthlyRecords = records.filter(
    (record) => record.expense_date?.slice(0, 7) === selectedMonth,
  );

  const monthlySalary = monthlyRecords
    .filter((record) => record.category === "salary")
    .reduce((total, record) => total + Number(record.amount || 0), 0);

  const monthlyBonus = monthlyRecords
    .filter((record) => record.category === "bonus")
    .reduce((total, record) => total + Number(record.amount || 0), 0);

  const isLoading =
    staffRoleQuery.isLoading || (isStaff && (ratesQuery.isLoading || expensesQuery.isLoading));

  const hasError = staffRoleQuery.isError || ratesQuery.isError || expensesQuery.isError;

  const refresh = () => {
    void staffRoleQuery.refetch();
    void ratesQuery.refetch();
    void expensesQuery.refetch();
  };

  // Keep the current page valid if the number of records changes.
  const safeSalaryPage = Math.min(
    salaryPage,
    Math.max(1, Math.ceil(records.length / salaryPageSize)),
  );

  const safeRatePage = Math.min(ratePage, Math.max(1, Math.ceil(rates.length / ratePageSize)));

  const paginatedRecords = records.slice(
    (safeSalaryPage - 1) * salaryPageSize,
    safeSalaryPage * salaryPageSize,
  );

  const paginatedRates = rates.slice(
    (safeRatePage - 1) * ratePageSize,
    safeRatePage * ratePageSize,
  );

  const handleSectionChange = (nextSection: StaffSection) => {
    if (nextSection === "salary") return;

    navigate({
      to: "/staff",
      search: (previous) => ({
        ...previous,
        section: nextSection,
      }),
    });
  };

  return (
    <RequireAuth>
      <StaffShell section="salary" onSectionChange={handleSectionChange} title="My Salary">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Page Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                Staff Portal
              </p>

              <h1 className="mt-1 font-display text-2xl font-bold">My Salary</h1>

              <p className="mt-1 text-sm text-muted-foreground">
                View your current pay rate, salary payments, and bonuses.
              </p>
            </div>

            <button
              type="button"
              onClick={refresh}
              disabled={isLoading}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {/* Loading */}
          {isLoading && (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              Loading your salary information…
            </div>
          )}

          {/* Staff Access Check */}
          {!isLoading && !isStaff && (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <WalletCards className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />

              <h2 className="font-semibold">Staff access only</h2>

              <p className="mt-1 text-sm text-muted-foreground">
                This page is available to staff accounts.
              </p>
            </div>
          )}

          {/* Error */}
          {!isLoading && isStaff && hasError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
              <p className="font-semibold text-destructive">
                Could not load your salary information.
              </p>

              <p className="mt-1 text-sm text-muted-foreground">
                Please refresh the page. If the problem continues, contact an administrator.
              </p>
            </div>
          )}

          {/* Salary Dashboard */}
          {!isLoading && isStaff && !hasError && (
            <>
              {/* Current Pay Rate */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">Monthly Salary</p>

                    <Wallet className="h-5 w-5 text-primary" />
                  </div>

                  <p className="mt-3 font-display text-2xl font-bold">
                    {currentRate?.monthly_salary != null ? peso(currentRate.monthly_salary) : "—"}
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Current recorded monthly rate
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">Daily Rate</p>

                    <CalendarDays className="h-5 w-5 text-primary [color-scheme:dark]" />
                  </div>

                  <p className="mt-3 font-display text-2xl font-bold">
                    {currentRate?.daily_rate != null ? peso(currentRate.daily_rate) : "—"}
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">Current recorded daily rate</p>
                </div>

                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">Working Schedule</p>

                    <Clock3 className="h-5 w-5 text-primary" />
                  </div>

                  <p className="mt-3 font-display text-2xl font-bold">
                    {currentRate?.working_days_per_week != null
                      ? `${currentRate.working_days_per_week} days`
                      : "—"}
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">
                    {currentRate?.working_hours_per_day != null
                      ? `${currentRate.working_hours_per_day} hours per day`
                      : "Working hours not set"}
                  </p>
                </div>
              </section>

              {/* Monthly Summary */}
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold">Monthly Summary</h2>

                    <p className="text-sm text-muted-foreground">
                      Your recorded salary and bonuses for the selected month.
                    </p>
                  </div>

                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(event) => setSelectedMonth(event.target.value)}
                    className="h-10 rounded-lg border border-input bg-background px-3 text-sm [color-scheme:dark]"
                    aria-label="Select salary summary month"
                  />
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <SummaryCard
                    label="Salary"
                    amount={monthlySalary}
                    icon={<Wallet className="h-4 w-4" />}
                  />

                  <SummaryCard
                    label="Bonuses"
                    amount={monthlyBonus}
                    icon={<Gift className="h-4 w-4" />}
                  />

                  <SummaryCard
                    label="Total"
                    amount={monthlySalary + monthlyBonus}
                    icon={<WalletCards className="h-4 w-4" />}
                  />
                </div>
              </section>

              {/* Salary and Bonus History */}
              <section className="rounded-xl border border-border bg-card">
                <div className="border-b border-border p-5">
                  <h2 className="font-display text-lg font-bold">Salary & Bonus History</h2>

                  <p className="mt-1 text-sm text-muted-foreground">
                    Payments recorded for your staff account by an administrator.
                  </p>
                </div>

                {records.length === 0 ? (
                  <div className="p-8 text-center">
                    <WalletCards className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />

                    <p className="font-medium">No salary records yet</p>

                    <p className="mt-1 text-sm text-muted-foreground">
                      Your salary and bonus records will appear here once they have been recorded.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-sm">
                        <thead>
                          <tr className="border-b border-border bg-muted/40 text-left text-muted-foreground">
                            <th className="px-5 py-3 font-medium">Date</th>
                            <th className="px-5 py-3 font-medium">Type</th>
                            <th className="px-5 py-3 font-medium">Description</th>
                            <th className="px-5 py-3 text-right font-medium">Amount</th>
                          </tr>
                        </thead>

                        <tbody>
                          {paginatedRecords.map((record) => (
                            <tr key={record.id} className="border-b border-border last:border-0">
                              <td className="whitespace-nowrap px-5 py-4">
                                {formatDate(record.expense_date)}
                              </td>

                              <td className="px-5 py-4">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                    record.category === "bonus"
                                      ? "bg-primary/15 text-primary"
                                      : "bg-muted text-foreground"
                                  }`}
                                >
                                  {record.category === "bonus" ? "Bonus" : "Salary"}
                                </span>
                              </td>

                              <td className="px-5 py-4 text-muted-foreground">
                                {record.description || "—"}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-right font-semibold tabular-nums">
                                {peso(record.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="border-t border-border px-5 py-3">
                      <Pagination
                        page={safeSalaryPage}
                        pageSize={salaryPageSize}
                        totalItems={records.length}
                        onPageChange={setSalaryPage}
                        onPageSizeChange={(size) => {
                          setSalaryPageSize(size);
                          setSalaryPage(1);
                        }}
                        pageSizeOptions={[5, 10]}
                        itemLabel="salary records"
                      />
                    </div>
                  </>
                )}
              </section>

              {/* Pay Rate History */}
              <section className="rounded-xl border border-border bg-card">
                <div className="border-b border-border p-5">
                  <h2 className="font-display text-lg font-bold">Pay Rate History</h2>

                  <p className="mt-1 text-sm text-muted-foreground">
                    Your recorded pay rates and their effective dates.
                  </p>
                </div>

                {rates.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    No pay rate has been recorded for your account yet.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-sm">
                        <thead>
                          <tr className="border-b border-border bg-muted/40 text-left text-muted-foreground">
                            <th className="px-5 py-3 font-medium">Effective From</th>

                            <th className="px-5 py-3 font-medium">Effective To</th>

                            <th className="px-5 py-3 text-right font-medium">Monthly Rate</th>

                            <th className="px-5 py-3 text-right font-medium">Daily Rate</th>
                          </tr>
                        </thead>

                        <tbody>
                          {paginatedRates.map((rate) => (
                            <tr key={rate.id} className="border-b border-border last:border-0">
                              <td className="whitespace-nowrap px-5 py-4">
                                {formatDate(rate.effective_from)}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4">
                                {rate.effective_to ? formatDate(rate.effective_to) : "Current"}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums">
                                {peso(rate.monthly_salary)}
                              </td>

                              <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums">
                                {peso(rate.daily_rate)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="border-t border-border px-5 py-3">
                      <Pagination
                        page={safeRatePage}
                        pageSize={ratePageSize}
                        totalItems={rates.length}
                        onPageChange={setRatePage}
                        onPageSizeChange={(size) => {
                          setRatePageSize(size);
                          setRatePage(1);
                        }}
                        pageSizeOptions={[5, 10]}
                        itemLabel="pay rates"
                      />
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </StaffShell>
    </RequireAuth>
  );
}

function SummaryCard({ label, amount, icon }: { label: string; amount: number; icon: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {icon}
        {label}
      </div>

      <p className="mt-2 font-display text-xl font-bold tabular-nums">{peso(amount)}</p>
    </div>
  );
}
