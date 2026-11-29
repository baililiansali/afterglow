import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Wallet,
  Wrench,
  AlertTriangle,
  Plus,
  Trash2,
  Loader2,
  ReceiptText,
  Users,
  CalendarDays,
  Eye,
  X,
  Gift,
  Tags,
  Pencil,
  Check,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination } from "@/components/Pagination";

type ViewFilter = "all" | "salary" | "bonus" | "maintenance" | "damage";

type ExpenseCategoryOption = {
  id: string;
  name: string;
  slug: string;
};

type StaffOption = {
  id: string;
  full_name: string | null;
  email: string | null;
  is_active: boolean | null;
};

type MaintenanceRoomOption = {
  id: string;
  name: string;
  room_number: string | null;
  maintenance_status: boolean;
};

type ExpenseRow = {
  id: string;
  category: string;
  description: string | null;
  amount: number | string;
  expense_date: string;
  created_at: string;
  staff_id: string | null;
  damage_room_name: string | null;
  damage_item: string | null;
  damage_quantity: number | string | null;
  damage_unit_price: number | string | null;
};

// Salary and bonus are no longer entered here. They are recorded under Staff → Salary & Bonus.
type ExpenseForm = {
  category: string;
  description: string;
  amount: string;
  expenseDate: string;
  maintenanceRoomId: string;
  roomName: string;
  damageItem: string;
  quantity: string;
  unitPrice: string;
};

const BUILT_IN_CATEGORIES = [
  { value: "maintenance", label: "Maintenance" },
  { value: "damage", label: "Damages" },
];

// Keeps administrators from creating a custom category that collides with a built-in one,
// including salary and bonus, which are now managed in the Staff tab.
const RESERVED_CATEGORY_SLUGS = [
  "salary",
  "bonus",
  "maintenance",
  "damage",
  "damages",
  "tax",
  "other",
];

const today = () => {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const initialForm = (): ExpenseForm => ({
  category: "maintenance",
  description: "",
  amount: "",
  expenseDate: today(),
  maintenanceRoomId: "",
  roomName: "",
  damageItem: "",
  quantity: "1",
  unitPrice: "",
});

function isBuiltInCategory(category: string) {
  return BUILT_IN_CATEGORIES.some((item) => item.value === category);
}

function money(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  if (!value) return "—";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function makeCategorySlug(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function getCategoryLabel(category: string, customCategories: ExpenseCategoryOption[]) {
  switch (category) {
    case "salary":
      return "Salary";
    case "bonus":
      return "Bonus";
    case "maintenance":
      return "Maintenance";
    case "damage":
      return "Damages";
    case "tax":
      return "Tax";
    case "other":
      return "Other";
    default:
      return (
        customCategories.find((item) => item.slug === category)?.name ||
        category
          .split("_")
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(" ")
      );
  }
}

function CategoryBadge({
  category,
  customCategories,
}: {
  category: string;
  customCategories: ExpenseCategoryOption[];
}) {
  const styles: Record<string, string> = {
    salary: "bg-primary/15 text-primary",
    bonus: "bg-chart-4/15 text-chart-4",
    maintenance: "bg-accent/15 text-accent",
    damage: "bg-chart-4/15 text-chart-4",
    tax: "bg-secondary text-muted-foreground",
    other: "bg-secondary text-muted-foreground",
  };

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        styles[category] || "bg-secondary text-muted-foreground"
      }`}
    >
      {getCategoryLabel(category, customCategories)}
    </span>
  );
}

function SummaryCard({
  label,
  amount,
  count,
  icon,
}: {
  label: string;
  amount: number;
  count: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-2 break-words font-display text-xl font-bold tabular-nums sm:text-2xl">
            {money(amount)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {count} {count === 1 ? "record" : "records"}
          </p>
        </div>
        <div className="rounded-lg bg-primary/10 p-3 text-primary">{icon}</div>
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-border py-3 last:border-0 sm:grid-cols-[140px_1fr] sm:gap-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="min-w-0 break-words text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

export function ExpenseLiquidation() {
  const queryClient = useQueryClient();

  const [form, setForm] = useState<ExpenseForm>(initialForm);
  const [filter, setFilter] = useState<ViewFilter>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedExpense, setSelectedExpense] = useState<ExpenseRow | null>(null);

  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(5);

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);

  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [updatingCategoryId, setUpdatingCategoryId] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);

  // Staff are still loaded so salary and bonus rows in Expense History can show staff names.
  const { data: staff = [], isLoading: staffLoading } = useQuery({
    queryKey: ["expense-liquidation-staff"],
    queryFn: async (): Promise<StaffOption[]> => {
      const { data: roleRows, error: roleError } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "staff");

      if (roleError) throw roleError;

      const staffIds = [...new Set((roleRows ?? []).map((row) => row.user_id))];

      if (staffIds.length === 0) return [];

      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, is_active")
        .in("id", staffIds)
        .order("full_name", { ascending: true });

      if (error) throw error;

      return (data ?? []) as StaffOption[];
    },
  });

  const {
    data: maintenanceRooms = [],
    isLoading: maintenanceRoomsLoading,
    isError: maintenanceRoomsError,
  } = useQuery({
    queryKey: ["expense-liquidation-maintenance-rooms"],
    queryFn: async (): Promise<MaintenanceRoomOption[]> => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, name, room_number, maintenance_status")
        .eq("maintenance_status", true)
        .order("name", { ascending: true });

      if (error) throw error;

      return (data ?? []) as MaintenanceRoomOption[];
    },
    refetchOnWindowFocus: true,
  });

  const {
    data: customCategories = [],
    isLoading: categoriesLoading,
    isError: categoriesError,
  } = useQuery({
    queryKey: ["expense-categories"],
    queryFn: async (): Promise<ExpenseCategoryOption[]> => {
      const { data, error } = await supabase
        .from("expense_categories")
        .select("id, name, slug")
        .order("name", { ascending: true });

      if (error) throw error;

      return (data ?? []) as ExpenseCategoryOption[];
    },
  });

  const {
    data: expenses = [],
    isLoading: expensesLoading,
    isError: expensesError,
    error: expensesQueryError,
  } = useQuery({
    queryKey: ["business-expenses"],
    queryFn: async (): Promise<ExpenseRow[]> => {
      const { data, error } = await supabase
        .from("business_expenses")
        .select(
          "id, category, description, amount, expense_date, created_at, staff_id, damage_room_name, damage_item, damage_quantity, damage_unit_price",
        )
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) throw error;

      return (data ?? []) as ExpenseRow[];
    },
  });

  const staffNames = useMemo(
    () =>
      new Map(
        staff.map((person) => [person.id, person.full_name || person.email || "Unnamed Staff"]),
      ),
    [staff],
  );

  const selectedMaintenanceRoom = maintenanceRooms.find(
    (room) => room.id === form.maintenanceRoomId,
  );

  const salaryExpenses = expenses.filter((item) => item.category === "salary");
  const bonusExpenses = expenses.filter((item) => item.category === "bonus");
  const maintenanceExpenses = expenses.filter((item) => item.category === "maintenance");
  const damageExpenses = expenses.filter((item) => item.category === "damage");

  const salaryTotal = salaryExpenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const bonusTotal = bonusExpenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const maintenanceTotal = maintenanceExpenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const damageTotal = damageExpenses.reduce((sum, item) => sum + Number(item.amount), 0);

  const totalMaintenance = maintenanceTotal + damageTotal;

  // Includes every expense category, including salary, bonus, and administrator-created categories.
  const totalExpenses = expenses.reduce((sum, item) => sum + Number(item.amount), 0);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((item) => {
      if (fromDate && item.expense_date < fromDate) return false;
      if (toDate && item.expense_date > toDate) return false;

      if (filter === "all") return true;

      if (filter === "maintenance") {
        return item.category === "maintenance" || item.category === "damage";
      }

      return item.category === filter;
    });
  }, [expenses, filter, fromDate, toDate]);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredExpenses.length / historyPageSize));
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages);

  const paginatedExpenses = filteredExpenses.slice(
    (currentHistoryPage - 1) * historyPageSize,
    currentHistoryPage * historyPageSize,
  );

  const damageTotalForForm = Number(form.quantity || 0) * Number(form.unitPrice || 0);

  function updateForm<K extends keyof ExpenseForm>(key: K, value: ExpenseForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function isReservedCategory(name: string) {
    return RESERVED_CATEGORY_SLUGS.includes(makeCategorySlug(name));
  }

  async function refreshCategories() {
    await queryClient.invalidateQueries({
      queryKey: ["expense-categories"],
    });
  }

  async function handleAddCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = newCategoryName.trim();

    if (!name) {
      toast.error("Please enter a category name.");
      return;
    }

    if (name.length > 40) {
      toast.error("Category name must be 40 characters or fewer.");
      return;
    }

    const slug = makeCategorySlug(name);

    if (!slug) {
      toast.error("Please enter a category name containing letters or numbers.");
      return;
    }

    if (isReservedCategory(name)) {
      toast.error("That category name is already reserved.");
      return;
    }

    const duplicateName = customCategories.some(
      (category) => category.name.toLowerCase() === name.toLowerCase(),
    );

    const duplicateSlug = customCategories.some((category) => category.slug === slug);

    // Prevent reusing a deleted category's slug if old expense records still use it.
    const usedByExpenseHistory = expenses.some((expense) => expense.category === slug);

    if (duplicateName || duplicateSlug || usedByExpenseHistory) {
      toast.error("This category already exists or is still used by expense history.");
      return;
    }

    setSavingCategory(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      const { error } = await supabase.from("expense_categories").insert({
        name,
        slug,
        created_by: user?.id ?? null,
      });

      if (error) throw error;

      toast.success("Expense category added.");

      setNewCategoryName("");
      await refreshCategories();
    } catch (error: unknown) {
      console.error("Add expense category error:", error);

      const message =
        error &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Unable to add expense category.";

      if (message.toLowerCase().includes("duplicate")) {
        toast.error("This expense category already exists.");
      } else {
        toast.error(message);
      }
    } finally {
      setSavingCategory(false);
    }
  }

  function startEditingCategory(category: ExpenseCategoryOption) {
    setEditingCategoryId(category.id);
    setEditingCategoryName(category.name);
  }

  function cancelEditingCategory() {
    setEditingCategoryId(null);
    setEditingCategoryName("");
  }

  async function handleUpdateCategory(
    event: React.FormEvent<HTMLFormElement>,
    category: ExpenseCategoryOption,
  ) {
    event.preventDefault();

    const name = editingCategoryName.trim();

    if (!name) {
      toast.error("Please enter a category name.");
      return;
    }

    if (name.length > 40) {
      toast.error("Category name must be 40 characters or fewer.");
      return;
    }

    if (isReservedCategory(name)) {
      toast.error("That category name is reserved for a built-in category.");
      return;
    }

    const duplicateName = customCategories.some(
      (item) => item.id !== category.id && item.name.toLowerCase() === name.toLowerCase(),
    );

    if (duplicateName) {
      toast.error("Another category already uses that name.");
      return;
    }

    setUpdatingCategoryId(category.id);

    try {
      const { error } = await supabase
        .from("expense_categories")
        .update({ name })
        .eq("id", category.id);

      if (error) throw error;

      toast.success("Expense category updated.");

      cancelEditingCategory();
      await refreshCategories();
    } catch (error: unknown) {
      console.error("Update expense category error:", error);

      const message =
        error &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Unable to update expense category.";

      if (message.toLowerCase().includes("duplicate")) {
        toast.error("Another category already uses that name.");
      } else {
        toast.error(message);
      }
    } finally {
      setUpdatingCategoryId(null);
    }
  }

  async function handleDeleteCategory(category: ExpenseCategoryOption) {
    const linkedExpenses = expenses.filter((expense) => expense.category === category.slug).length;

    const confirmationMessage =
      linkedExpenses > 0
        ? `Delete the "${category.name}" category?\n\n${linkedExpenses} existing expense ${
            linkedExpenses === 1 ? "record will" : "records will"
          } remain in Expense History. Only the category option will be deleted.`
        : `Delete the "${category.name}" category?`;

    if (!window.confirm(confirmationMessage)) return;

    setDeletingCategoryId(category.id);

    try {
      const { error } = await supabase.from("expense_categories").delete().eq("id", category.id);

      if (error) throw error;

      toast.success(
        linkedExpenses > 0
          ? "Category deleted. Existing expense records were retained."
          : "Expense category deleted.",
      );

      if (editingCategoryId === category.id) {
        cancelEditingCategory();
      }

      // Existing expense rows are intentionally not deleted.
      await refreshCategories();
      await queryClient.invalidateQueries({
        queryKey: ["business-expenses"],
      });
    } catch (error: unknown) {
      console.error("Delete expense category error:", error);

      const message =
        error &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Unable to delete expense category.";

      toast.error(message);
    } finally {
      setDeletingCategoryId(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const description = form.description.trim();

    if (!form.expenseDate) {
      toast.error("Please select an expense date.");
      return;
    }

    let amount = 0;
    let damageRoomName: string | null = null;
    let damageItem: string | null = null;
    let damageQuantity: number | null = null;
    let damageUnitPrice: number | null = null;

    if (form.category === "maintenance") {
      amount = Number(form.amount);

      if (!form.maintenanceRoomId || !selectedMaintenanceRoom) {
        toast.error("Please select a room that is currently under maintenance.");
        return;
      }

      damageRoomName =
        selectedMaintenanceRoom.name || selectedMaintenanceRoom.room_number || "Unnamed Room";

      if (!Number.isFinite(amount) || amount <= 0) {
        toast.error("Enter a valid maintenance amount.");
        return;
      }

      if (!description) {
        toast.error("Please enter a maintenance description.");
        return;
      }
    } else if (form.category === "damage") {
      damageRoomName = form.roomName.trim();
      damageItem = form.damageItem.trim();
      damageQuantity = Number(form.quantity);
      damageUnitPrice = Number(form.unitPrice);
      amount = damageQuantity * damageUnitPrice;

      if (!damageRoomName || !damageItem) {
        toast.error("Please enter the room name and damaged item.");
        return;
      }

      if (
        !Number.isFinite(damageQuantity) ||
        damageQuantity <= 0 ||
        !Number.isInteger(damageQuantity) ||
        !Number.isFinite(damageUnitPrice) ||
        damageUnitPrice <= 0
      ) {
        toast.error("Enter a valid whole-number quantity and unit price.");
        return;
      }
    } else {
      if (!customCategories.some((item) => item.slug === form.category)) {
        toast.error("Please select a valid expense category.");
        return;
      }

      amount = Number(form.amount);

      if (!description) {
        toast.error("Please enter an expense description.");
        return;
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        toast.error("Enter a valid expense amount.");
        return;
      }
    }

    setSaving(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      const expenseDescription =
        description ||
        (form.category === "damage" ? `Damage record: ${damageItem}` : "Maintenance expense");

      const { error } = await supabase.from("business_expenses").insert({
        category: form.category,
        description: expenseDescription,
        amount,
        expense_date: form.expenseDate,
        created_by: user?.id ?? null,
        staff_id: null,
        damage_room_name: damageRoomName,
        damage_item: damageItem,
        damage_quantity: damageQuantity,
        damage_unit_price: damageUnitPrice,
      });

      if (error) throw error;

      toast.success("Expense record added.");

      setForm(initialForm());
      setHistoryPage(1);

      await queryClient.invalidateQueries({
        queryKey: ["business-expenses"],
      });
    } catch (error: unknown) {
      console.error("Expense save error:", error);

      const message =
        error &&
        typeof error === "object" &&
        "message" in error &&
        typeof error.message === "string"
          ? error.message
          : "Unable to save expense record. Check the browser console for details.";

      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(expense: ExpenseRow) {
    const confirmed = window.confirm(
      `Delete this ${getCategoryLabel(
        expense.category,
        customCategories,
      ).toLowerCase()} expense record?`,
    );

    if (!confirmed) return;

    setDeletingId(expense.id);

    try {
      const { error } = await supabase.from("business_expenses").delete().eq("id", expense.id);

      if (error) throw error;

      toast.success("Expense record deleted.");

      if (selectedExpense?.id === expense.id) {
        setSelectedExpense(null);
      }

      await queryClient.invalidateQueries({
        queryKey: ["business-expenses"],
      });

      // Keeps the Staff → Salary & Bonus tab in sync when a payroll row is deleted here.
      await queryClient.invalidateQueries({
        queryKey: ["admin-staff-salary-records"],
      });
    } catch (error) {
      console.error("Expense delete error:", error);

      toast.error(error instanceof Error ? error.message : "Unable to delete expense record.");
    } finally {
      setDeletingId(null);
    }
  }

  const isLoading = staffLoading || expensesLoading;

  return (
    <div className="mt-4 space-y-6 text-foreground">
      <div>
        <h2 className="font-display text-xl font-bold">Expense Liquidation</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Record and monitor maintenance costs, room damages, and other business expenses. Salaries
          and bonuses are recorded under Staff.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Salary Expenses"
          amount={salaryTotal}
          count={salaryExpenses.length}
          icon={<Users className="h-5 w-5" />}
        />

        <SummaryCard
          label="Bonus Expenses"
          amount={bonusTotal}
          count={bonusExpenses.length}
          icon={<Gift className="h-5 w-5" />}
        />

        <SummaryCard
          label="Maintenance Expenses"
          amount={totalMaintenance}
          count={maintenanceExpenses.length + damageExpenses.length}
          icon={<Wrench className="h-5 w-5" />}
        />

        <SummaryCard
          label="Total Expenses"
          amount={totalExpenses}
          count={expenses.length}
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/10 p-2 text-primary">
              <Plus className="h-5 w-5" />
            </div>

            <div>
              <h3 className="font-semibold">Add Expense Record</h3>
              <p className="text-xs text-muted-foreground">
                Choose an expense type and enter its details.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCategoryDialogOpen(true)}
            className="w-full sm:w-auto"
          >
            <Tags className="mr-2 h-4 w-4" />
            Manage Categories
          </Button>
        </div>

        {categoriesError && (
          <p className="mb-4 text-sm text-destructive">
            Unable to load custom expense categories. Please refresh the page.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="expense-category">Expense Type</Label>

              <Select
                value={form.category}
                onValueChange={(value) => {
                  updateForm("category", value);
                }}
              >
                <SelectTrigger id="expense-category" className="h-10 w-full">
                  <SelectValue placeholder="Select expense type" />
                </SelectTrigger>

                <SelectContent position="popper" className="max-h-60">
                  {BUILT_IN_CATEGORIES.map((category) => (
                    <SelectItem
                      key={category.value}
                      value={category.value}
                      className="cursor-pointer"
                    >
                      {category.label}
                    </SelectItem>
                  ))}

                  {customCategories.length > 0 && (
                    <>
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                        Custom Categories
                      </div>

                      {customCategories.map((category) => (
                        <SelectItem
                          key={category.id}
                          value={category.slug}
                          className="cursor-pointer"
                        >
                          {category.name}
                        </SelectItem>
                      ))}
                    </>
                  )}
                </SelectContent>
              </Select>

              {categoriesLoading && (
                <p className="text-xs text-muted-foreground">Loading expense categories...</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="expense-date">Expense Date</Label>

              <Input
                id="expense-date"
                type="date"
                value={form.expenseDate}
                onChange={(event) => updateForm("expenseDate", event.target.value)}
                required
                className="h-10 w-full [color-scheme:dark]"
              />
            </div>
          </div>

          {form.category === "maintenance" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="maintenance-room">Room Under Maintenance</Label>

                <Select
                  value={form.maintenanceRoomId}
                  onValueChange={(value) => updateForm("maintenanceRoomId", value)}
                  disabled={maintenanceRoomsLoading || maintenanceRooms.length === 0}
                >
                  <SelectTrigger id="maintenance-room" className="h-10 w-full">
                    <SelectValue
                      placeholder={
                        maintenanceRoomsLoading
                          ? "Loading rooms..."
                          : "Select a room under maintenance"
                      }
                    />
                  </SelectTrigger>

                  <SelectContent position="popper" className="max-h-60">
                    {maintenanceRooms.map((room) => (
                      <SelectItem key={room.id} value={room.id} className="cursor-pointer">
                        {room.name}
                        {room.room_number ? ` (${room.room_number})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {maintenanceRoomsError ? (
                  <p className="text-xs text-destructive">
                    Unable to load rooms under maintenance. Please refresh and try again.
                  </p>
                ) : !maintenanceRoomsLoading && maintenanceRooms.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No rooms are currently marked as under maintenance. Enable maintenance in the
                    Rooms tab to make a room available here.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Only rooms with maintenance enabled in the Rooms tab are shown.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="maintenance-description">Maintenance Description</Label>
                <Input
                  id="maintenance-description"
                  value={form.description}
                  onChange={(event) => updateForm("description", event.target.value)}
                  placeholder="e.g. Air conditioner repair"
                  required
                  maxLength={250}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="maintenance-amount">Amount (₱)</Label>
                <Input
                  id="maintenance-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(event) => updateForm("amount", event.target.value)}
                  placeholder="Enter maintenance cost"
                  required
                />
              </div>
            </>
          )}

          {form.category === "damage" && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="damage-room">Room Name</Label>
                  <Input
                    id="damage-room"
                    value={form.roomName}
                    onChange={(event) => updateForm("roomName", event.target.value)}
                    placeholder="e.g. Neon Nook 01"
                    required
                    maxLength={120}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="damage-item">Damaged Item</Label>
                  <Input
                    id="damage-item"
                    value={form.damageItem}
                    onChange={(event) => updateForm("damageItem", event.target.value)}
                    placeholder="e.g. Microphone"
                    required
                    maxLength={120}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="damage-quantity">Quantity</Label>
                  <Input
                    id="damage-quantity"
                    type="number"
                    min="1"
                    step="1"
                    value={form.quantity}
                    onChange={(event) => updateForm("quantity", event.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="damage-unit-price">Unit Price (₱)</Label>
                  <Input
                    id="damage-unit-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.unitPrice}
                    onChange={(event) => updateForm("unitPrice", event.target.value)}
                    placeholder="Enter item price"
                    required
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border bg-secondary/40 p-3">
                <p className="text-sm text-muted-foreground">Damage Total</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums">
                  {money(damageTotalForForm)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Quantity × Unit Price</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="damage-description">Additional Notes (Optional)</Label>
                <Input
                  id="damage-description"
                  value={form.description}
                  onChange={(event) => updateForm("description", event.target.value)}
                  placeholder="Add details about the damage"
                  maxLength={250}
                />
              </div>
            </>
          )}

          {!isBuiltInCategory(form.category) && (
            <>
              <div className="space-y-2">
                <Label htmlFor="custom-expense-description">Expense Description</Label>
                <Input
                  id="custom-expense-description"
                  value={form.description}
                  onChange={(event) => updateForm("description", event.target.value)}
                  placeholder="Enter expense details"
                  maxLength={250}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="custom-expense-amount">Amount (₱)</Label>
                <Input
                  id="custom-expense-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(event) => updateForm("amount", event.target.value)}
                  placeholder="Enter expense amount"
                  required
                />
              </div>
            </>
          )}

          <div className="flex justify-end border-t border-border pt-4">
            <Button
              type="submit"
              disabled={
                saving ||
                (form.category === "maintenance" &&
                  (maintenanceRoomsLoading || maintenanceRooms.length === 0)) ||
                (categoriesLoading && !isBuiltInCategory(form.category))
              }
            >
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-2 h-4 w-4" />
              )}
              Save
            </Button>
          </div>
        </form>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-4 border-b border-border p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold">Expense History</h3>
              <p className="text-xs text-muted-foreground">Review previously recorded expenses.</p>
            </div>

            <Select
              value={filter}
              onValueChange={(value) => {
                setFilter(value as ViewFilter);
                setHistoryPage(1);
              }}
            >
              <SelectTrigger
                aria-label="Filter expenses"
                className="h-9 w-full sm:w-auto sm:min-w-[230px]"
              >
                <SelectValue placeholder="Filter expenses" />
              </SelectTrigger>

              <SelectContent position="popper" className="max-h-60">
                <SelectItem value="all" className="cursor-pointer">
                  All Expenses
                </SelectItem>
                <SelectItem value="salary" className="cursor-pointer">
                  Salary
                </SelectItem>
                <SelectItem value="bonus" className="cursor-pointer">
                  Bonus
                </SelectItem>
                <SelectItem value="maintenance" className="cursor-pointer">
                  Maintenance (including damages)
                </SelectItem>
                <SelectItem value="damage" className="cursor-pointer">
                  Damages Only
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="expense-from-date">From Date</Label>
              <Input
                id="expense-from-date"
                type="date"
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setHistoryPage(1);
                }}
                className="h-10 w-full [color-scheme:dark]"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="expense-to-date">To Date</Label>
              <Input
                id="expense-to-date"
                type="date"
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setHistoryPage(1);
                }}
                className="h-10 w-full [color-scheme:dark]"
              />
            </div>
          </div>

          {(fromDate || toDate) && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setHistoryPage(1);
                }}
                className="text-muted-foreground"
              >
                Clear date filters
              </Button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="flex min-h-[220px] items-center justify-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Loading expense records...
          </div>
        ) : expensesError ? (
          <div className="p-8 text-center text-sm text-destructive">
            {expensesQueryError instanceof Error
              ? expensesQueryError.message
              : "Unable to load expense records."}
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground">
            <ReceiptText className="mx-auto mb-3 h-9 w-9 opacity-40" />
            <p className="font-medium">No expense records found.</p>
            <p className="mt-1 text-xs">
              Try changing the selected filters or add an expense above.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead className="bg-secondary/50 text-left text-muted-foreground">
                  <tr>
                    <th className="p-3 font-medium">Date</th>
                    <th className="p-3 font-medium">Category</th>
                    <th className="p-3 font-medium">Staff / Room</th>
                    <th className="p-3 text-right font-medium">Amount</th>
                    <th className="p-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {paginatedExpenses.map((expense) => (
                    <tr
                      key={expense.id}
                      className="border-t border-border transition-colors hover:bg-secondary/30"
                    >
                      <td className="whitespace-nowrap p-3 text-muted-foreground">
                        <span className="inline-flex items-center gap-2">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {formatDate(expense.expense_date)}
                        </span>
                      </td>

                      <td className="p-3">
                        <CategoryBadge
                          category={expense.category}
                          customCategories={customCategories}
                        />
                      </td>

                      <td className="p-3 text-muted-foreground">
                        {expense.category === "salary" || expense.category === "bonus"
                          ? staffNames.get(expense.staff_id ?? "") || "Staff member"
                          : expense.category === "damage" || expense.category === "maintenance"
                            ? expense.damage_room_name || "—"
                            : "—"}
                      </td>

                      <td className="whitespace-nowrap p-3 text-right font-semibold tabular-nums">
                        {money(Number(expense.amount))}
                      </td>

                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="View expense details"
                            aria-label="View expense details"
                            onClick={() => setSelectedExpense(expense)}
                            className="text-muted-foreground hover:text-primary"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Delete expense"
                            aria-label="Delete expense"
                            disabled={deletingId === expense.id}
                            onClick={() => void handleDelete(expense)}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            {deletingId === expense.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-4">
              <Pagination
                page={currentHistoryPage}
                pageSize={historyPageSize}
                totalItems={filteredExpenses.length}
                onPageChange={setHistoryPage}
                onPageSizeChange={setHistoryPageSize}
                pageSizeOptions={[5, 10]}
                itemLabel="expenses"
              />
            </div>
          </>
        )}
      </div>

      {categoryDialogOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setCategoryDialogOpen(false);
              cancelEditingCategory();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-categories-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <Tags className="h-5 w-5" />
                </div>

                <div>
                  <h3 id="manage-categories-title" className="font-semibold">
                    Manage Expense Categories
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Add, edit, or delete your custom expense categories.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close category manager"
                onClick={() => {
                  setCategoryDialogOpen(false);
                  cancelEditingCategory();
                }}
                className="shrink-0 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4 p-5">
              <form onSubmit={handleAddCategory} className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="new-expense-category">New Category Name</Label>
                  <Input
                    id="new-expense-category"
                    value={newCategoryName}
                    onChange={(event) => setNewCategoryName(event.target.value)}
                    placeholder="e.g. Utilities, Internet, Supplies"
                    maxLength={40}
                    autoFocus
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Built-in categories such as Maintenance and Damages, and the Salary and Bonus
                    categories managed under Staff, cannot be renamed or deleted here.
                  </p>
                </div>

                <Button
                  type="submit"
                  disabled={savingCategory || !newCategoryName.trim()}
                  className="w-full"
                >
                  {savingCategory ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  Add Category
                </Button>
              </form>

              <div className="border-t border-border pt-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">Existing Custom Categories</h4>
                  <span className="text-xs text-muted-foreground">
                    {customCategories.length}{" "}
                    {customCategories.length === 1 ? "category" : "categories"}
                  </span>
                </div>

                {categoriesLoading ? (
                  <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading categories...
                  </div>
                ) : categoriesError ? (
                  <p className="py-2 text-sm text-destructive">Unable to load categories.</p>
                ) : customCategories.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                    No custom categories have been added yet.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {customCategories.map((category) => {
                      const isEditing = editingCategoryId === category.id;
                      const isUpdating = updatingCategoryId === category.id;
                      const isDeleting = deletingCategoryId === category.id;

                      const linkedExpenseCount = expenses.filter(
                        (expense) => expense.category === category.slug,
                      ).length;

                      return (
                        <div
                          key={category.id}
                          className="rounded-lg border border-border bg-secondary/30 p-3"
                        >
                          {isEditing ? (
                            <form
                              onSubmit={(event) => void handleUpdateCategory(event, category)}
                              className="space-y-2"
                            >
                              <Label
                                htmlFor={`edit-category-${category.id}`}
                                className="text-xs text-muted-foreground"
                              >
                                Edit Category Name
                              </Label>

                              <Input
                                id={`edit-category-${category.id}`}
                                value={editingCategoryName}
                                onChange={(event) => setEditingCategoryName(event.target.value)}
                                maxLength={40}
                                autoFocus
                                required
                              />

                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={cancelEditingCategory}
                                  disabled={isUpdating}
                                >
                                  Cancel
                                </Button>

                                <Button
                                  type="submit"
                                  size="sm"
                                  disabled={isUpdating || !editingCategoryName.trim()}
                                >
                                  {isUpdating ? (
                                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Check className="mr-1 h-3.5 w-3.5" />
                                  )}
                                  Save
                                </Button>
                              </div>
                            </form>
                          ) : (
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="break-words text-sm font-medium">{category.name}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Custom category
                                  {linkedExpenseCount > 0
                                    ? ` · ${linkedExpenseCount} ${
                                        linkedExpenseCount === 1
                                          ? "expense record"
                                          : "expense records"
                                      }`
                                    : ""}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Edit category"
                                  aria-label={`Edit ${category.name}`}
                                  onClick={() => startEditingCategory(category)}
                                  disabled={Boolean(
                                    editingCategoryId || updatingCategoryId || deletingCategoryId,
                                  )}
                                  className="h-8 w-8 text-muted-foreground hover:text-primary"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Delete category"
                                  aria-label={`Delete ${category.name}`}
                                  onClick={() => void handleDeleteCategory(category)}
                                  disabled={
                                    Boolean(
                                      editingCategoryId || updatingCategoryId || deletingCategoryId,
                                    ) || isDeleting
                                  }
                                  className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                >
                                  {isDeleting ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="mt-3 text-xs text-muted-foreground">
                  Deleting a category removes it from the Expense Type list. Existing expense
                  records are retained in Expense History.
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-border p-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCategoryDialogOpen(false);
                  cancelEditingCategory();
                }}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {selectedExpense && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedExpense(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="expense-details-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <ReceiptText className="h-5 w-5" />
                </div>

                <div>
                  <h3 id="expense-details-title" className="font-semibold">
                    Expense Details
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Complete information for this expense record.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close expense details"
                onClick={() => setSelectedExpense(null)}
                className="shrink-0 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <CategoryBadge
                  category={selectedExpense.category}
                  customCategories={customCategories}
                />
                <span className="text-sm text-muted-foreground">
                  {formatDate(selectedExpense.expense_date)}
                </span>
              </div>

              <div className="divide-y divide-border">
                <DetailRow label="Expense Type">
                  {getCategoryLabel(selectedExpense.category, customCategories)}
                </DetailRow>

                <DetailRow label="Expense Date">
                  {formatDate(selectedExpense.expense_date)}
                </DetailRow>

                {(selectedExpense.category === "salary" ||
                  selectedExpense.category === "bonus") && (
                  <DetailRow label="Staff Member">
                    {staffNames.get(selectedExpense.staff_id ?? "") || "Staff member"}
                  </DetailRow>
                )}

                {(selectedExpense.category === "maintenance" ||
                  selectedExpense.category === "damage") && (
                  <DetailRow label="Room Name">{selectedExpense.damage_room_name || "—"}</DetailRow>
                )}

                {selectedExpense.category === "damage" && (
                  <>
                    <DetailRow label="Damaged Item">{selectedExpense.damage_item || "—"}</DetailRow>

                    <DetailRow label="Quantity">{selectedExpense.damage_quantity ?? "—"}</DetailRow>

                    <DetailRow label="Unit Price">
                      {selectedExpense.damage_unit_price != null
                        ? money(Number(selectedExpense.damage_unit_price))
                        : "—"}
                    </DetailRow>
                  </>
                )}

                <DetailRow label="Description / Notes">
                  {selectedExpense.description?.trim() ? (
                    <p className="whitespace-pre-wrap">{selectedExpense.description}</p>
                  ) : (
                    <span className="font-normal text-muted-foreground">
                      No additional description.
                    </span>
                  )}
                </DetailRow>
              </div>

              <div className="mt-5 rounded-lg border border-border bg-secondary/40 p-4">
                <p className="text-sm text-muted-foreground">Total Amount</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {money(Number(selectedExpense.amount))}
                </p>
                {selectedExpense.category === "damage" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {Number(selectedExpense.damage_quantity || 0)} ×{" "}
                    {money(Number(selectedExpense.damage_unit_price || 0))}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-border p-4">
              <Button type="button" onClick={() => setSelectedExpense(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-lg border border-border bg-secondary/30 p-3 text-xs text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Salaries and bonuses are recorded under Staff → Salary & Bonus. They still appear here in
          Expense History and are counted in Total Expenses. Damages are included in the Maintenance
          summary, and maintenance expenses are associated with rooms currently marked under
          maintenance in the Rooms tab.
        </p>
      </div>
    </div>
  );
}

export default ExpenseLiquidation;
