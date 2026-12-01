"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  ADMIN_BUSINESS_TYPES,
  ADMIN_PLANS,
  ADMIN_PLAN_PRICES,
  businessTypeLabel,
  isPaidPlanTenant,
  planLabel,
  type AdminPlan,
  type AdminTenant,
  type AdminTenantsResponse,
} from "@/lib/admin";
import { PLANS } from "@/lib/plans";
import {
  ADMIN_CARD,
  ADMIN_DANGER,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  ADMIN_SECONDARY,
  AdminModal,
  ErrorBanner,
  PlanBadge,
  StatusPill,
  SuccessBanner,
} from "./ui";

type CreateFormState = {
  name: string;
  businessType: string;
  ownerName: string;
  ownerEmail: string;
  plan: AdminPlan;
  trialLength: "15" | "30" | "paid";
};

const NEW_TENANT: CreateFormState = {
  name: "",
  businessType: "cafe",
  ownerName: "",
  ownerEmail: "",
  plan: "pro",
  trialLength: "15",
};

type EditFormState = {
  name: string;
  businessType: string;
  plan: AdminPlan;
  status: "active" | "suspended";
  trialDate: string;
  ownerName: string;
  ownerEmail: string;
};

function editStateFor(tenant: AdminTenant): EditFormState {
  return {
    name: tenant.name,
    businessType: tenant.businessType,
    plan: tenant.plan,
    status: tenant.status,
    trialDate: tenant.trialEndsAt ? tenant.trialEndsAt.slice(0, 10) : "",
    ownerName: tenant.ownerName ?? "",
    ownerEmail: tenant.ownerEmail ?? "",
  };
}

function dateLabel(value: string | null): string {
  if (!value) return "Paid";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function AdminTenants() {
  const [data, setData] = useState<AdminTenantsResponse>({ mode: "local", tenants: [], kpis: { totalTenants: 0, activeTrials: 0, paidSubscriptions: 0, totalEmployees: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [busyId, setBusyId] = useState("");

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(NEW_TENANT);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editing, setEditing] = useState<AdminTenant | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleting, setDeleting] = useState<AdminTenant | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [savingDelete, setSavingDelete] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (planFilter !== "all") params.set("plan", planFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (industryFilter !== "all") params.set("businessType", industryFilter);
    return params.toString();
  }, [search, planFilter, statusFilter, industryFilter]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/v1/admin/tenants${query ? `?${query}` : ""}`, {
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(response.status === 403 ? "Platform admin access required" : "Could not load stores");
      setData((await response.json()) as AdminTenantsResponse);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load stores");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    // Deferred so filter changes do not cascade renders during paint.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const patchTenant = async (tenant: AdminTenant, patch: Record<string, unknown>, message: string) => {
    setBusyId(tenant.id);
    try {
      const response = await fetch(`/api/v1/admin/tenants/${encodeURIComponent(tenant.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Update failed");
      setNotice(message);
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Update failed");
    } finally {
      setBusyId("");
    }
  };

  const submitCreate = async () => {
    setSavingCreate(true);
    try {
      const response = await fetch("/api/v1/admin/tenants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: createForm.name,
          businessType: createForm.businessType,
          ownerName: createForm.ownerName,
          ownerEmail: createForm.ownerEmail,
          plan: createForm.plan,
          trialDays: createForm.trialLength === "paid" ? null : Number(createForm.trialLength),
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        provisioned?: { registerLogin: string; registerPassword: string };
      };
      if (!response.ok) throw new Error(payload.error ?? "Could not create the store");
      setCreating(false);
      setCreateForm(NEW_TENANT);
      setNotice(
        payload.provisioned
          ? `Store created. Register login ${payload.provisioned.registerLogin} · password ${payload.provisioned.registerPassword}`
          : "Store created.",
      );
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the store");
    } finally {
      setSavingCreate(false);
    }
  };

  const submitEdit = async () => {
    if (!editing || !editForm) return;
    setSavingEdit(true);
    try {
      const response = await fetch(`/api/v1/admin/tenants/${encodeURIComponent(editing.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: editForm.name,
          businessType: editForm.businessType,
          plan: editForm.plan,
          status: editForm.status,
          trialEndsAt: editForm.trialDate ? new Date(`${editForm.trialDate}T23:59:59Z`).toISOString() : null,
          ...(editForm.ownerName.trim() ? { ownerName: editForm.ownerName.trim() } : {}),
          ...(editForm.ownerEmail.trim() ? { ownerEmail: editForm.ownerEmail.trim() } : {}),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Update failed");
      setEditing(null);
      setEditForm(null);
      setNotice("Store updated.");
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Update failed");
    } finally {
      setSavingEdit(false);
    }
  };

  const submitDelete = async () => {
    if (!deleting) return;
    setSavingDelete(true);
    try {
      const response = await fetch(`/api/v1/admin/tenants/${encodeURIComponent(deleting.id)}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmName }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not delete the store");
      setDeleting(null);
      setConfirmName("");
      setNotice("Store deleted.");
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the store");
    } finally {
      setSavingDelete(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Tenants & Stores</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create stores, change plans, extend trials and suspend access.
          </p>
        </div>
        <button type="button" className={ADMIN_PRIMARY} onClick={() => setCreating(true)}>
          <Plus className="h-3.5 w-3.5" /> Create Tenant
        </button>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={notice} />

      <section className={ADMIN_CARD}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-[#E5E8EC] px-2 py-1.5 dark:border-[#33373E]">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search stores, owners or IDs…"
              aria-label="Search stores"
              className="w-full min-w-40 bg-transparent text-xs outline-none"
            />
          </label>
          <select aria-label="Filter by plan" value={planFilter} onChange={(event) => setPlanFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Plans</option>
            {ADMIN_PLANS.map((plan) => <option key={plan} value={plan}>{planLabel(plan)}</option>)}
          </select>
          <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <select aria-label="Filter by industry" value={industryFilter} onChange={(event) => setIndustryFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Industries</option>
            {ADMIN_BUSINESS_TYPES.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading stores…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-[#E5E8EC] text-[10px] uppercase tracking-wide text-slate-500 dark:border-[#33373E]">
                  <th className="py-2 pr-3">Store</th>
                  <th className="px-3 py-2">Industry</th>
                  <th className="px-3 py-2">Primary Owner</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Trial / Billing</th>
                  <th className="px-3 py-2">Locations / Staff / Receipts</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="py-2 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.tenants.map((tenant) => (
                  <tr key={tenant.id} className="border-b border-[#F0F2F5] align-top dark:border-[#33373E]">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold">{tenant.name}</p>
                      <p className="font-mono text-[10px] text-slate-400">{tenant.id.slice(0, 12)}</p>
                    </td>
                    <td className="px-3 py-2.5">{businessTypeLabel(tenant.businessType)}</td>
                    <td className="px-3 py-2.5">
                      <p>{tenant.ownerName ?? "—"}</p>
                      <p className="text-[11px] text-slate-500">{tenant.ownerEmail ?? "—"}</p>
                    </td>
                    <td className="px-3 py-2.5"><PlanBadge plan={tenant.plan} /></td>
                    <td className="px-3 py-2.5">
                      {isPaidPlanTenant(tenant) ? "Paid" : dateLabel(tenant.trialEndsAt)}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {tenant.locationCount} / {tenant.staffCount} / {tenant.receiptCount}
                    </td>
                    <td className="px-3 py-2.5"><StatusPill status={tenant.status} /></td>
                    <td className="py-2.5 pl-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${tenant.name}`}
                          disabled={busyId === tenant.id}
                          onClick={() => {
                            setEditing(tenant);
                            setEditForm(editStateFor(tenant));
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E8EC] px-2 py-1 font-semibold text-[#1A73E8] disabled:opacity-50 dark:border-[#33373E] dark:text-[#7EB3F5]"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`${tenant.status === "active" ? "Suspend" : "Activate"} ${tenant.name}`}
                          disabled={busyId === tenant.id}
                          onClick={() =>
                            void patchTenant(
                              tenant,
                              { status: tenant.status === "active" ? "suspended" : "active" },
                              tenant.status === "active" ? "Store suspended." : "Store activated.",
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E8EC] px-2 py-1 font-semibold text-amber-600 disabled:opacity-50 dark:border-[#33373E] dark:text-amber-300"
                        >
                          {tenant.status === "active" ? <Ban className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                          {tenant.status === "active" ? "Suspend" : "Activate"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${tenant.name}`}
                          onClick={() => { setDeleting(tenant); setConfirmName(""); }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-200 px-2 py-1 font-semibold text-rose-600 dark:border-rose-500/30 dark:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {data.tenants.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No stores match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {data.mode === "local" && !loading && (
          <p className="mt-3 text-[11px] text-slate-500">
            Local/CI mode: connect DATABASE_URL to persist stores in PostgreSQL.
          </p>
        )}
      </section>

      {creating && (
        <AdminModal title="Create Tenant" onClose={() => setCreating(false)} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={ADMIN_LABEL}>Store name</span>
              <input
                className={ADMIN_FIELD}
                value={createForm.name}
                onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="TanAwa Café — Valencia"
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Industry preset</span>
              <select
                className={ADMIN_FIELD}
                value={createForm.businessType}
                onChange={(event) => setCreateForm((current) => ({ ...current, businessType: event.target.value }))}
              >
                {ADMIN_BUSINESS_TYPES.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Subscription plan</span>
              <select
                className={ADMIN_FIELD}
                value={createForm.plan}
                onChange={(event) => setCreateForm((current) => ({ ...current, plan: event.target.value as AdminPlan }))}
              >
                {ADMIN_PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {planLabel(plan)} — ₱{ADMIN_PLAN_PRICES[plan].toLocaleString()}/mo (
                    {PLANS[plan].productLimit.toLocaleString()} items)
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Owner full name</span>
              <input
                className={ADMIN_FIELD}
                value={createForm.ownerName}
                onChange={(event) => setCreateForm((current) => ({ ...current, ownerName: event.target.value }))}
                placeholder="Maria Cruz"
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Owner email</span>
              <input
                className={ADMIN_FIELD}
                type="email"
                value={createForm.ownerEmail}
                onChange={(event) => setCreateForm((current) => ({ ...current, ownerEmail: event.target.value }))}
                placeholder="owner@store.ph"
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Trial length</span>
              <select
                className={ADMIN_FIELD}
                value={createForm.trialLength}
                onChange={(event) =>
                  setCreateForm((current) => ({ ...current, trialLength: event.target.value as CreateFormState["trialLength"] }))
                }
              >
                <option value="15">15 days</option>
                <option value="30">30 days</option>
                <option value="paid">Active Paid</option>
              </select>
            </label>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Creating a store seeds its location, Register 1 pairing login, finance accounts, positions,
            categories and an invited owner with PIN 0000.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ADMIN_SECONDARY} onClick={() => setCreating(false)}>Cancel</button>
            <button
              type="button"
              className={ADMIN_PRIMARY}
              disabled={savingCreate || createForm.name.trim().length < 2 || !createForm.ownerEmail.trim() || createForm.ownerName.trim().length < 2}
              onClick={() => void submitCreate()}
            >
              {savingCreate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create store
            </button>
          </div>
        </AdminModal>
      )}

      {editing && editForm && (
        <AdminModal title={`Edit ${editing.name}`} onClose={() => { setEditing(null); setEditForm(null); }} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={ADMIN_LABEL}>Store name</span>
              <input
                className={ADMIN_FIELD}
                value={editForm.name}
                onChange={(event) => setEditForm((current) => (current ? { ...current, name: event.target.value } : current))}
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Industry preset</span>
              <select
                className={ADMIN_FIELD}
                value={editForm.businessType}
                onChange={(event) => setEditForm((current) => (current ? { ...current, businessType: event.target.value } : current))}
              >
                {ADMIN_BUSINESS_TYPES.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Subscription plan</span>
              <select
                className={ADMIN_FIELD}
                value={editForm.plan}
                onChange={(event) => setEditForm((current) => (current ? { ...current, plan: event.target.value as AdminPlan } : current))}
              >
                {ADMIN_PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {planLabel(plan)} — ₱{ADMIN_PLAN_PRICES[plan].toLocaleString()}/mo (
                    {PLANS[plan].productLimit.toLocaleString()} items)
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Status</span>
              <select
                className={ADMIN_FIELD}
                value={editForm.status}
                onChange={(event) => setEditForm((current) => (current ? { ...current, status: event.target.value as "active" | "suspended" } : current))}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Trial ends / billing date</span>
              <input
                className={ADMIN_FIELD}
                type="date"
                value={editForm.trialDate}
                onChange={(event) => setEditForm((current) => (current ? { ...current, trialDate: event.target.value } : current))}
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Primary owner name</span>
              <input
                className={ADMIN_FIELD}
                value={editForm.ownerName}
                onChange={(event) => setEditForm((current) => (current ? { ...current, ownerName: event.target.value } : current))}
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Primary owner email</span>
              <input
                className={ADMIN_FIELD}
                type="email"
                value={editForm.ownerEmail}
                onChange={(event) => setEditForm((current) => (current ? { ...current, ownerEmail: event.target.value } : current))}
              />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ADMIN_SECONDARY} onClick={() => { setEditing(null); setEditForm(null); }}>Cancel</button>
            <button type="button" className={ADMIN_PRIMARY} disabled={savingEdit} onClick={() => void submitEdit()}>
              {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Save changes
            </button>
          </div>
        </AdminModal>
      )}

      {deleting && (
        <AdminModal title={`Delete ${deleting.name}`} onClose={() => setDeleting(null)}>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            This permanently deletes the store, its registers, employees, catalog, receipts, stock and finance
            records. Type <span className="font-mono font-bold">{deleting.name}</span> to confirm.
          </p>
          <label className="mt-3 block">
            <span className={ADMIN_LABEL}>Store name</span>
            <input
              className={ADMIN_FIELD}
              value={confirmName}
              onChange={(event) => setConfirmName(event.target.value)}
              placeholder={deleting.name}
            />
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ADMIN_SECONDARY} onClick={() => setDeleting(null)}>Cancel</button>
            <button
              type="button"
              className={ADMIN_DANGER}
              disabled={savingDelete || confirmName.trim() !== deleting.name}
              onClick={() => void submitDelete()}
            >
              {savingDelete ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete store
            </button>
          </div>
        </AdminModal>
      )}
    </div>
  );
}
