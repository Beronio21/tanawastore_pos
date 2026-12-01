"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react";
import type { AdminMembershipRole, AdminMembershipStatus, AdminOwner } from "@/lib/admin";
import {
  ADMIN_CARD,
  ADMIN_DANGER,
  ADMIN_FIELD,
  ADMIN_LABEL,
  ADMIN_PRIMARY,
  ADMIN_SECONDARY,
  AdminModal,
  ErrorBanner,
  StatusPill,
  SuccessBanner,
} from "./ui";

type OwnersPayload = {
  mode: "local" | "postgres";
  owners: AdminOwner[];
  tenants: { id: string; name: string }[];
};

type CreateForm = { tenantId: string; name: string; email: string; role: AdminMembershipRole };
type EditForm = { name: string; email: string; role: AdminMembershipRole; status: AdminMembershipStatus; transferPrimary: boolean };

const EMPTY: OwnersPayload = { mode: "local", owners: [], tenants: [] };

function RolePill({ role }: { role: AdminMembershipRole }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
        role === "tenant_owner"
          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
          : "bg-[#1A73E8]/10 text-[#1A73E8] dark:text-[#7EB3F5]"
      }`}
    >
      {role === "tenant_owner" ? "Owner" : "Employee"}
    </span>
  );
}

export function AdminOwners() {
  const [data, setData] = useState<OwnersPayload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [busyId, setBusyId] = useState("");

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>({ tenantId: "", name: "", email: "", role: "tenant_owner" });
  const [savingCreate, setSavingCreate] = useState(false);

  const [editing, setEditing] = useState<AdminOwner | null>(null);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [removing, setRemoving] = useState<AdminOwner | null>(null);
  const [savingRemove, setSavingRemove] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (roleFilter !== "all") params.set("role", roleFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (tenantFilter !== "all") params.set("tenantId", tenantFilter);
    try {
      const response = await fetch(`/api/v1/admin/owners${params.size ? `?${params.toString()}` : ""}`, {
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(response.status === 403 ? "Platform admin access required" : "Could not load owners");
      setData((await response.json()) as OwnersPayload);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load owners");
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, tenantFilter]);

  useEffect(() => {
    // Deferred so filter changes do not cascade renders during paint.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const patchOwner = async (owner: AdminOwner, patch: Record<string, unknown>, message: string) => {
    setBusyId(owner.membershipId);
    try {
      const response = await fetch(`/api/v1/admin/owners/${encodeURIComponent(owner.membershipId)}`, {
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
      const response = await fetch("/api/v1/admin/owners", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not add the owner");
      setCreating(false);
      setCreateForm({ tenantId: "", name: "", email: "", role: "tenant_owner" });
      setNotice("Owner invitation created — it activates on their first sign-in.");
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the owner");
    } finally {
      setSavingCreate(false);
    }
  };

  const submitEdit = async () => {
    if (!editing || !editForm) return;
    setSavingEdit(true);
    try {
      const response = await fetch(`/api/v1/admin/owners/${encodeURIComponent(editing.membershipId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Update failed");
      setEditing(null);
      setEditForm(null);
      setNotice("Membership updated.");
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Update failed");
    } finally {
      setSavingEdit(false);
    }
  };

  const submitRemove = async () => {
    if (!removing) return;
    setSavingRemove(true);
    try {
      const response = await fetch(`/api/v1/admin/owners/${encodeURIComponent(removing.membershipId)}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not remove access");
      setRemoving(null);
      setNotice("Access removed.");
      setError("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove access");
    } finally {
      setSavingRemove(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Tenant Owners & Staff</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Invite co-owners, change roles, suspend access and transfer store ownership.
          </p>
        </div>
        <button type="button" className={ADMIN_PRIMARY} onClick={() => setCreating(true)}>
          <Plus className="h-3.5 w-3.5" /> Add Owner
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
              placeholder="Search by name, email or store…"
              aria-label="Search owners"
              className="w-full min-w-40 bg-transparent text-xs outline-none"
            />
          </label>
          <select aria-label="Filter by store" value={tenantFilter} onChange={(event) => setTenantFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Stores</option>
            {data.tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
          </select>
          <select aria-label="Filter by role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Roles</option>
            <option value="tenant_owner">Owner</option>
            <option value="employee">Employee</option>
          </select>
          <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-[#E5E8EC] bg-white px-2 py-1.5 text-xs dark:border-[#33373E] dark:bg-[#1D2024]">
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="invited">Invited</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading owners…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-[#E5E8EC] text-[10px] uppercase tracking-wide text-slate-500 dark:border-[#33373E]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Assigned Store</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Clerk Linked</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="py-2 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.owners.map((owner) => (
                  <tr key={owner.membershipId} className="border-b border-[#F0F2F5] align-top dark:border-[#33373E]">
                    <td className="py-2.5 pr-3 font-semibold">{owner.name ?? "—"}</td>
                    <td className="px-3 py-2.5">{owner.email}</td>
                    <td className="px-3 py-2.5">{owner.tenantName ?? owner.tenantId}</td>
                    <td className="px-3 py-2.5"><RolePill role={owner.role} /></td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          owner.userId
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {owner.userId ? <Link2 className="h-3 w-3" /> : <UserX className="h-3 w-3" />}
                        {owner.userId ? "Linked" : "Pending First Login"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {owner.status === "active" ? (
                        <StatusPill status="active" />
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            owner.status === "invited"
                              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {owner.status === "invited" ? "Invited" : "Suspended"}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Edit owner ${owner.email}`}
                          disabled={busyId === owner.membershipId}
                          onClick={() => {
                            setEditing(owner);
                            setEditForm({
                              name: owner.name ?? "",
                              email: owner.email,
                              role: owner.role,
                              status: owner.status,
                              transferPrimary: false,
                            });
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E8EC] px-2 py-1 font-semibold text-[#1A73E8] disabled:opacity-50 dark:border-[#33373E] dark:text-[#7EB3F5]"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`${owner.status === "suspended" ? "Reactivate" : "Suspend"} owner ${owner.email}`}
                          disabled={busyId === owner.membershipId}
                          onClick={() =>
                            void patchOwner(
                              owner,
                              { status: owner.status === "suspended" ? "active" : "suspended" },
                              owner.status === "suspended" ? "Membership reactivated." : "Membership suspended.",
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E8EC] px-2 py-1 font-semibold text-amber-600 disabled:opacity-50 dark:border-[#33373E] dark:text-amber-300"
                        >
                          {owner.status === "suspended" ? <CheckCircle2 className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                          {owner.status === "suspended" ? "Reactivate" : "Suspend"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove access for ${owner.email}`}
                          onClick={() => setRemoving(owner)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-200 px-2 py-1 font-semibold text-rose-600 dark:border-rose-500/30 dark:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {data.owners.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No owners or staff match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {data.mode === "local" && !loading && (
          <p className="mt-3 text-[11px] text-slate-500">
            Local/CI mode: connect DATABASE_URL to persist memberships in PostgreSQL.
          </p>
        )}
      </section>

      {creating && (
        <AdminModal title="Add Owner" onClose={() => setCreating(false)}>
          <div className="grid gap-3">
            <label>
              <span className={ADMIN_LABEL}>Assigned store</span>
              <select
                className={ADMIN_FIELD}
                value={createForm.tenantId}
                onChange={(event) => setCreateForm((current) => ({ ...current, tenantId: event.target.value }))}
              >
                <option value="">Select a store…</option>
                {data.tenants.map((tenant) => (
                  <option key={tenant.id} value={tenant.id}>{tenant.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Full name</span>
              <input
                className={ADMIN_FIELD}
                value={createForm.name}
                onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Maria Cruz"
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Login email</span>
              <input
                className={ADMIN_FIELD}
                type="email"
                value={createForm.email}
                onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="owner@store.ph"
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>System role</span>
              <select
                className={ADMIN_FIELD}
                value={createForm.role}
                onChange={(event) => setCreateForm((current) => ({ ...current, role: event.target.value as AdminMembershipRole }))}
              >
                <option value="tenant_owner">Tenant Owner</option>
                <option value="employee">Employee</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ADMIN_SECONDARY} onClick={() => setCreating(false)}>Cancel</button>
            <button
              type="button"
              className={ADMIN_PRIMARY}
              disabled={savingCreate || !createForm.tenantId || createForm.name.trim().length < 2 || !createForm.email.trim()}
              onClick={() => void submitCreate()}
            >
              {savingCreate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Send invitation
            </button>
          </div>
        </AdminModal>
      )}

      {editing && editForm && (
        <AdminModal title="Edit Owner" onClose={() => { setEditing(null); setEditForm(null); }}>
          <div className="grid gap-3">
            <label>
              <span className={ADMIN_LABEL}>Full name</span>
              <input
                className={ADMIN_FIELD}
                value={editForm.name}
                onChange={(event) => setEditForm((current) => (current ? { ...current, name: event.target.value } : current))}
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>Login email</span>
              <input
                className={ADMIN_FIELD}
                type="email"
                value={editForm.email}
                onChange={(event) => setEditForm((current) => (current ? { ...current, email: event.target.value } : current))}
              />
            </label>
            <label>
              <span className={ADMIN_LABEL}>System role</span>
              <select
                className={ADMIN_FIELD}
                value={editForm.role}
                onChange={(event) => setEditForm((current) => (current ? { ...current, role: event.target.value as AdminMembershipRole } : current))}
              >
                <option value="tenant_owner">Tenant Owner</option>
                <option value="employee">Employee</option>
              </select>
            </label>
            <label>
              <span className={ADMIN_LABEL}>Status</span>
              <select
                className={ADMIN_FIELD}
                value={editForm.status}
                onChange={(event) => setEditForm((current) => (current ? { ...current, status: event.target.value as AdminMembershipStatus } : current))}
              >
                <option value="active">Active</option>
                <option value="invited">Invited</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={editForm.transferPrimary}
                onChange={(event) => setEditForm((current) => (current ? { ...current, transferPrimary: event.target.checked } : current))}
              />
              Transfer primary ownership of this store to this member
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

      {removing && (
        <AdminModal title="Remove access" onClose={() => setRemoving(null)}>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Remove <span className="font-semibold">{removing.name ?? removing.email}</span> from{" "}
            {removing.tenantName ?? removing.tenantId}? A store always keeps at least one active tenant owner.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ADMIN_SECONDARY} onClick={() => setRemoving(null)}>Cancel</button>
            <button type="button" className={ADMIN_DANGER} disabled={savingRemove} onClick={() => void submitRemove()}>
              {savingRemove ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Remove access
            </button>
          </div>
        </AdminModal>
      )}
    </div>
  );
}
