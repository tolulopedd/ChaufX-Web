"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminShell, Panel } from "../../components/admin-shell";
import {
  EmptyState,
  StatCard,
  StatusPill,
  adminGhostButtonClass,
  adminInputClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass
} from "../../components/admin-primitives";
import {
  createAdminUser,
  deleteAdminUser,
  resendDriverPasswordLink,
  resetAdminManagedUserPassword,
  updateAdminUser,
  useAdminResource
} from "../../lib/api";

type AdminUserRecord = {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  role: "CUSTOMER" | "DRIVER" | "ADMIN" | "MARKETING";
  status: "ACTIVE" | "DISABLED" | "PENDING_APPROVAL";
  membershipTier: "BASIC" | "PLUS" | "CONCIERGE" | "CORPORATE";
  membershipStatus: "ACTIVE" | "AWAITING_PAYMENT" | "CANCELLED" | "EXPIRED";
  membershipBillingCycle: "NONE" | "MONTHLY" | "ANNUAL" | "CUSTOM";
  membershipHourlyRate?: number | null;
  customerProfile?: {
    id: string;
    savedAddresses: string[];
    vehicles: Array<{ id: string }>;
    bookings: Array<{ id: string }>;
  } | null;
  driver?: {
    id: string;
    licenseNumber: string;
    yearsOfExperience: number;
    emergencyContact: string;
    serviceAreas: string[];
    availabilitySchedule?: string | null;
    availabilityStatus: boolean;
    payoutEmail?: string | null;
    approvedAt?: string | null;
    application?: {
      id: string;
      status: string;
    } | null;
    bookings: Array<{ id: string }>;
  } | null;
  updatedAt?: string;
  referralAttribution?: {
    registeredAt: string;
    referralCode: string;
    partner: { id: string; name: string; code: string; status: "ACTIVE" | "INACTIVE" };
  } | null;
  guestContact?: {
    fullName: string;
    email: string;
    phone: string;
  } | null;
};

type EditableForm = {
  fullName: string;
  email: string;
  phone: string;
  role: AdminUserRecord["role"];
  status: AdminUserRecord["status"];
  membershipTier: AdminUserRecord["membershipTier"];
  membershipStatus: AdminUserRecord["membershipStatus"];
  membershipBillingCycle: AdminUserRecord["membershipBillingCycle"];
  membershipHourlyRate: string;
  savedAddresses: string;
  licenseNumber: string;
  yearsOfExperience: string;
  emergencyContact: string;
  serviceAreas: string;
  availabilitySchedule: string;
  availabilityStatus: "true" | "false";
};

type CreateUserForm = {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: AdminUserRecord["role"];
  status: AdminUserRecord["status"];
};

const emptyForm: EditableForm = {
  fullName: "",
  email: "",
  phone: "",
  role: "CUSTOMER",
  status: "ACTIVE",
  membershipTier: "BASIC",
  membershipStatus: "ACTIVE",
  membershipBillingCycle: "NONE",
  membershipHourlyRate: "",
  savedAddresses: "",
  licenseNumber: "",
  yearsOfExperience: "0",
  emergencyContact: "",
  serviceAreas: "",
  availabilitySchedule: "",
  availabilityStatus: "false"
};

const emptyCreateUserForm: CreateUserForm = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  role: "CUSTOMER",
  status: "ACTIVE"
};

function buildForm(user: AdminUserRecord | null): EditableForm {
  if (!user) {
    return emptyForm;
  }

  return {
    fullName: user.fullName ?? "",
    email: user.email ?? "",
    phone: user.phone ?? "",
    role: user.role,
    status: user.status,
    membershipTier: user.membershipTier,
    membershipStatus: user.membershipStatus,
    membershipBillingCycle: user.membershipBillingCycle,
    membershipHourlyRate:
      typeof user.membershipHourlyRate === "number" && Number.isFinite(user.membershipHourlyRate)
        ? String(user.membershipHourlyRate)
        : "",
    savedAddresses: user.customerProfile?.savedAddresses?.join("\n") ?? "",
    licenseNumber: user.driver?.licenseNumber ?? "",
    yearsOfExperience: String(user.driver?.yearsOfExperience ?? 0),
    emergencyContact: user.driver?.emergencyContact ?? "",
    serviceAreas: user.driver?.serviceAreas?.join(", ") ?? "",
    availabilitySchedule: user.driver?.availabilitySchedule ?? "",
    availabilityStatus: user.driver?.availabilityStatus ? "true" : "false"
  };
}

function contactDetails(user: AdminUserRecord) {
  return user.guestContact ?? { fullName: user.fullName, email: user.email, phone: user.phone ?? "Not provided" };
}

function UsersPageContent() {
  const searchParams = useSearchParams();
  const requestedUserId = searchParams.get("userId") ?? "";
  const { data, error, loading, reload } = useAdminResource<AdminUserRecord[]>("/admin/users", []);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "CUSTOMER" | "DRIVER" | "ADMIN" | "MARKETING">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | AdminUserRecord["status"]>("ALL");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [form, setForm] = useState<EditableForm>(emptyForm);
  const [createForm, setCreateForm] = useState<CreateUserForm>(emptyCreateUserForm);
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resendingDriverPasswordLink, setResendingDriverPasswordLink] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return data.filter((user) => {
      if (roleFilter !== "ALL" && user.role !== roleFilter) {
        return false;
      }

      if (statusFilter !== "ALL" && user.status !== statusFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const contact = contactDetails(user);
      return [contact.fullName, contact.email, contact.phone, user.driver?.serviceAreas?.join(" ") ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [data, query, roleFilter, statusFilter]);

  const selectedUser = useMemo(
    () => data.find((user) => user.id === selectedUserId) ?? null,
    [data, selectedUserId]
  );

  useEffect(() => {
    if (!requestedUserId) {
      return;
    }

    const requestedUser = data.find((user) => user.id === requestedUserId);
    if (requestedUser) {
      setSelectedUserId(requestedUser.id);
      setRoleFilter("ALL");
      setStatusFilter("ALL");
      setQuery("");
    }
  }, [data, requestedUserId]);

  useEffect(() => {
    if (selectedUserId && !filteredUsers.some((user) => user.id === selectedUserId)) {
      setSelectedUserId("");
    }
  }, [filteredUsers, selectedUserId]);

  useEffect(() => {
    setForm(buildForm(selectedUser));
    setPasswordDraft("");
    setStatusMessage("");
  }, [selectedUser]);

  const customerCount = data.filter((user) => user.role === "CUSTOMER").length;
  const driverCount = data.filter((user) => user.role === "DRIVER").length;
  const disabledCount = data.filter((user) => user.status === "DISABLED").length;

  async function handleSave() {
    if (!selectedUser) {
      return;
    }

    setSaving(true);
    setStatusMessage("");

    try {
      await updateAdminUser(selectedUser.id, {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        role: form.role,
        status: form.status,
        membershipTier: selectedUser.customerProfile ? form.membershipTier : undefined,
        membershipStatus: selectedUser.customerProfile ? form.membershipStatus : undefined,
        membershipBillingCycle: selectedUser.customerProfile ? form.membershipBillingCycle : undefined,
        membershipHourlyRate:
          selectedUser.customerProfile && form.membershipHourlyRate.trim()
            ? Number(form.membershipHourlyRate)
            : selectedUser.customerProfile
              ? null
              : undefined,
        savedAddresses: selectedUser.customerProfile
          ? form.savedAddresses
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean)
          : undefined,
        driver: selectedUser.driver
          ? {
              licenseNumber: form.licenseNumber.trim(),
              yearsOfExperience: Number(form.yearsOfExperience) || 0,
              emergencyContact: form.emergencyContact.trim(),
              serviceAreas: form.serviceAreas
                .split(",")
                .map((value) => value.trim())
                .filter(Boolean),
              availabilitySchedule: form.availabilitySchedule.trim() || null,
              availabilityStatus: form.availabilityStatus === "true"
            }
          : undefined
      });

      await reload();
      setStatusMessage("User details updated.");
    } catch (saveError) {
      setStatusMessage(saveError instanceof Error ? saveError.message : "Unable to update this user.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateUser() {
    setCreating(true);
    setStatusMessage("");

    try {
      const createdUser = await createAdminUser({
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || undefined,
        password: createForm.password,
        role: createForm.role,
        status: createForm.status
      });

      await reload();
      setCreateForm(emptyCreateUserForm);
      setSelectedUserId(createdUser.id);
      setCreateFormOpen(false);
      setStatusMessage("User created successfully.");
    } catch (createError) {
      setStatusMessage(createError instanceof Error ? createError.message : "Unable to create this user.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteUser() {
    if (!selectedUser) {
      return;
    }

    const confirmed = window.confirm(`Delete ${selectedUser.fullName}? This cannot be undone.`);
    if (!confirmed) {
      return;
    }

    setDeleting(true);
    setStatusMessage("");

    try {
      await deleteAdminUser(selectedUser.id);
      await reload();
      setSelectedUserId("");
      setStatusMessage("User deleted.");
    } catch (deleteError) {
      setStatusMessage(deleteError instanceof Error ? deleteError.message : "Unable to delete this user.");
    } finally {
      setDeleting(false);
    }
  }

  async function handlePasswordReset() {
    if (!selectedUser) {
      return;
    }

    setResettingPassword(true);
    setStatusMessage("");

    try {
      await resetAdminManagedUserPassword(selectedUser.id, passwordDraft);
      setPasswordDraft("");
      setStatusMessage("Password updated successfully.");
    } catch (resetError) {
      setStatusMessage(resetError instanceof Error ? resetError.message : "Unable to update password.");
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleResendDriverPasswordLink() {
    if (!selectedUser) {
      return;
    }

    setResendingDriverPasswordLink(true);
    setStatusMessage("");

    try {
      await resendDriverPasswordLink(selectedUser.id);
      setStatusMessage("Set-password link sent to the driver.");
    } catch (resendError) {
      setStatusMessage(resendError instanceof Error ? resendError.message : "Unable to send the set-password link.");
    } finally {
      setResendingDriverPasswordLink(false);
    }
  }

  return (
    <AdminShell title="Users">
      <div className="grid gap-4 lg:grid-cols-4">
        <StatCard title="All accounts" value={data.length} detail="All roles." />
        <StatCard title="Customers" value={customerCount} detail="Customer accounts." />
        <StatCard title="Drivers" value={driverCount} detail="Driver accounts." />
        <StatCard title="Disabled" value={disabledCount} detail="Inactive accounts." />
      </div>

      {createFormOpen ? (
        <Panel
          title="Create user"
          aside={
            <div className="flex items-center gap-2">
              <button type="button" className={adminGhostButtonClass} onClick={() => setCreateFormOpen(false)} disabled={creating}>
                Cancel
              </button>
              <button type="button" className={adminPrimaryButtonClass} onClick={handleCreateUser} disabled={creating}>
                {creating ? "Creating..." : "Create user"}
              </button>
            </div>
          }
        >
          <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
            <label className="space-y-1.5 xl:col-span-2">
              <span className="text-sm font-medium text-slate-700">Full name</span>
              <input className={adminInputClass} value={createForm.fullName} onChange={(event) => setCreateForm((current) => ({ ...current, fullName: event.target.value }))} />
            </label>
            <label className="space-y-1.5 xl:col-span-2">
              <span className="text-sm font-medium text-slate-700">Email</span>
              <input className={adminInputClass} value={createForm.email} onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))} />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Phone</span>
              <input className={adminInputClass} value={createForm.phone} onChange={(event) => setCreateForm((current) => ({ ...current, phone: event.target.value }))} />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Temporary password</span>
              <input type="password" className={adminInputClass} value={createForm.password} onChange={(event) => setCreateForm((current) => ({ ...current, password: event.target.value }))} />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Role</span>
              <select className={adminInputClass} value={createForm.role} onChange={(event) => setCreateForm((current) => ({ ...current, role: event.target.value as CreateUserForm["role"] }))}>
                <option value="CUSTOMER">Customer</option>
                <option value="DRIVER">Driver</option>
                <option value="ADMIN">Admin</option>
                <option value="MARKETING">Marketing</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Status</span>
              <select className={adminInputClass} value={createForm.status} onChange={(event) => setCreateForm((current) => ({ ...current, status: event.target.value as CreateUserForm["status"] }))}>
                <option value="ACTIVE">Active</option>
                <option value="PENDING_APPROVAL">Pending approval</option>
                <option value="DISABLED">Disabled</option>
              </select>
            </label>
          </div>
        </Panel>
      ) : null}

      <div className={`grid gap-4 ${selectedUser ? "xl:grid-cols-[460px_1fr]" : "grid-cols-1"}`}>
        <Panel
          title={`User directory (${filteredUsers.length})`}
          aside={
            <button
              type="button"
              className={adminPrimaryButtonClass}
              disabled={createFormOpen}
              onClick={() => setCreateFormOpen(true)}
              title={createFormOpen ? "Finish or cancel the open form first" : undefined}
            >
              Create user
            </button>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_220px]">
              <input
                className={adminInputClass}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name, email, phone, or service area"
              />
              <select className={adminInputClass} value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}>
                <option value="ALL">All roles</option>
                <option value="CUSTOMER">Customers</option>
                <option value="DRIVER">Drivers</option>
                <option value="ADMIN">Admins</option>
                <option value="MARKETING">Marketing</option>
              </select>
              <select className={adminInputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="PENDING_APPROVAL">Pending approval</option>
                <option value="DISABLED">Disabled</option>
              </select>
            </div>
            {loading ? <p className="text-sm text-slate-500">Loading users...</p> : null}
            {error ? <p className="text-sm text-amber-600">{error}</p> : null}
            {filteredUsers.length ? (
              <div className="space-y-2.5">
                {filteredUsers.map((user) => {
                  const active = selectedUser?.id === user.id;
                  const hasDriverProfile = Boolean(user.driver);
                  const hasCustomerProfile = Boolean(user.customerProfile);
                  const contact = contactDetails(user);

                  return (
                    <button
                      key={user.id}
                      type="button"
                      className={`w-full rounded-[18px] border p-3 text-left transition ${
                        active ? "border-[#C7D2FE] bg-[#EEF2FF]" : "border-[#E5E7EB] bg-[#F8FAFC] hover:bg-white"
                      }`}
                      onClick={() => setSelectedUserId(user.id)}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-950">{contact.fullName}</div>
                          <div className="mt-1 text-sm text-slate-500">{contact.email}</div>
                          <div className="mt-1 text-sm text-slate-500">{contact.phone}</div>
                        </div>
                        <StatusPill
                          label={user.status}
                          tone={user.status === "ACTIVE" ? "emerald" : user.status === "DISABLED" ? "rose" : "amber"}
                        />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <StatusPill label={user.role} tone={hasDriverProfile ? "violet" : hasCustomerProfile ? "navy" : "neutral"} />
                        {hasDriverProfile ? <StatusPill label={user.driver?.approvedAt ? "Approved driver" : "Driver pending"} tone="violet" /> : null}
                        {hasCustomerProfile ? <StatusPill label={user.membershipTier} tone="neutral" /> : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="No users found" description="Try a different search term or role filter." />
            )}
          </div>
        </Panel>

        {selectedUser ? (
        <Panel
          title={selectedUser ? `${selectedUser.fullName}` : "User details"}
          subtitle={selectedUser ? "Account and profile settings." : "Select a user to view details."}
          aside={
            selectedUser ? (
              <div className="flex items-center gap-2">
                <button type="button" className={adminGhostButtonClass} onClick={() => setForm(buildForm(selectedUser))} disabled={saving}>
                  Reset
                </button>
                <button type="button" className={adminPrimaryButtonClass} onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
            ) : null
          }
        >
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill label={selectedUser.role} tone="violet" />
                <StatusPill
                  label={selectedUser.status}
                  tone={selectedUser.status === "ACTIVE" ? "emerald" : selectedUser.status === "DISABLED" ? "rose" : "amber"}
                />
                {selectedUser.driver?.application?.status ? (
                  <StatusPill label={selectedUser.driver.application.status} tone="neutral" />
                ) : null}
                {selectedUser.referralAttribution ? (
                  <StatusPill label={`Referred · ${selectedUser.referralAttribution.partner.name}`} tone="violet" />
                ) : null}
              </div>

              {selectedUser.referralAttribution ? (
                <div className="rounded-[16px] border border-[#DCDDFF] bg-[#F8F9FF] px-4 py-3 text-sm text-slate-700">
                  <span className="font-semibold text-slate-950">Referral partner:</span>{" "}
                  {selectedUser.referralAttribution.partner.name} · {selectedUser.referralAttribution.referralCode} · registered{" "}
                  {new Date(selectedUser.referralAttribution.registeredAt).toLocaleDateString()}
                </div>
              ) : null}

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-sm font-medium text-slate-700">Full name</span>
                  <input className={adminInputClass} value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} />
                </label>
                <label className="space-y-1.5">
                  <span className="text-sm font-medium text-slate-700">Email</span>
                  <input className={adminInputClass} value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
                </label>
                <label className="space-y-1.5">
                  <span className="text-sm font-medium text-slate-700">Phone</span>
                  <input className={adminInputClass} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} />
                </label>
                <label className="space-y-1.5">
                  <span className="text-sm font-medium text-slate-700">Role</span>
                  <select className={adminInputClass} value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as EditableForm["role"] }))}>
                    <option value="CUSTOMER">Customer</option>
                    <option value="DRIVER">Driver</option>
                    <option value="ADMIN">Admin</option>
                    <option value="MARKETING">Marketing</option>
                  </select>
                </label>
                <label className="space-y-1.5">
                  <span className="text-sm font-medium text-slate-700">Account status</span>
                  <select className={adminInputClass} value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as EditableForm["status"] }))}>
                    <option value="ACTIVE">Active</option>
                    <option value="PENDING_APPROVAL">Pending approval</option>
                    <option value="DISABLED">Disabled</option>
                  </select>
                </label>
              </div>

              {selectedUser.customerProfile ? (
                <div className="rounded-[18px] border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold tracking-[-0.03em] text-slate-950">Customer profile</h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {selectedUser.customerProfile.vehicles.length} vehicle(s) · {selectedUser.customerProfile.bookings.length} recent booking(s)
                      </p>
                    </div>
                    <button type="button" className={adminSecondaryButtonClass}>
                      Customer account
                    </button>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Membership tier</span>
                      <select className={adminInputClass} value={form.membershipTier} onChange={(event) => setForm((current) => ({ ...current, membershipTier: event.target.value as EditableForm["membershipTier"] }))}>
                        <option value="BASIC">Basic</option>
                        <option value="PLUS">Plus</option>
                        <option value="CONCIERGE">Concierge</option>
                        <option value="CORPORATE">Corporate</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Membership status</span>
                      <select className={adminInputClass} value={form.membershipStatus} onChange={(event) => setForm((current) => ({ ...current, membershipStatus: event.target.value as EditableForm["membershipStatus"] }))}>
                        <option value="ACTIVE">Active</option>
                        <option value="AWAITING_PAYMENT">Awaiting payment</option>
                        <option value="CANCELLED">Cancelled</option>
                        <option value="EXPIRED">Expired</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Billing cycle</span>
                      <select className={adminInputClass} value={form.membershipBillingCycle} onChange={(event) => setForm((current) => ({ ...current, membershipBillingCycle: event.target.value as EditableForm["membershipBillingCycle"] }))}>
                        <option value="NONE">None</option>
                        <option value="MONTHLY">Monthly</option>
                        <option value="ANNUAL">Annual</option>
                        <option value="CUSTOM">Custom</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Hourly rate override</span>
                      <input
                        className={adminInputClass}
                        inputMode="decimal"
                        value={form.membershipHourlyRate}
                        onChange={(event) => setForm((current) => ({ ...current, membershipHourlyRate: event.target.value }))}
                        placeholder="Leave blank for none"
                      />
                    </label>
                    <label className="space-y-1.5 md:col-span-2">
                      <span className="text-sm font-medium text-slate-700">Saved addresses</span>
                      <textarea
                        className={`${adminInputClass} min-h-[128px]`}
                        value={form.savedAddresses}
                        onChange={(event) => setForm((current) => ({ ...current, savedAddresses: event.target.value }))}
                        placeholder="One address per line"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {selectedUser.driver ? (
                <div className="rounded-[18px] border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                  <div>
                    <h3 className="text-base font-semibold tracking-[-0.03em] text-slate-950">Driver profile</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {selectedUser.driver.bookings.length} active assignment(s) · {selectedUser.driver.approvedAt ? "Approved for login" : "Approval not completed"}
                    </p>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5 md:col-span-2">
                      <span className="text-sm font-medium text-slate-700">Interac e-Transfer email for weekly payouts</span>
                      <div className={`${adminInputClass} flex min-h-[46px] items-center bg-slate-100 text-slate-700`}>
                        {selectedUser.driver.payoutEmail ?? "Not provided"}
                      </div>
                    </div>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">License number</span>
                      <input className={adminInputClass} value={form.licenseNumber} onChange={(event) => setForm((current) => ({ ...current, licenseNumber: event.target.value }))} />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Years of experience</span>
                      <input
                        className={adminInputClass}
                        inputMode="numeric"
                        value={form.yearsOfExperience}
                        onChange={(event) => setForm((current) => ({ ...current, yearsOfExperience: event.target.value }))}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Emergency contact</span>
                      <input className={adminInputClass} value={form.emergencyContact} onChange={(event) => setForm((current) => ({ ...current, emergencyContact: event.target.value }))} />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Availability status</span>
                      <select className={adminInputClass} value={form.availabilityStatus} onChange={(event) => setForm((current) => ({ ...current, availabilityStatus: event.target.value as "true" | "false" }))}>
                        <option value="true">Available</option>
                        <option value="false">Offline</option>
                      </select>
                    </label>
                    <label className="space-y-1.5 md:col-span-2">
                      <span className="text-sm font-medium text-slate-700">Service areas</span>
                      <input
                        className={adminInputClass}
                        value={form.serviceAreas}
                        onChange={(event) => setForm((current) => ({ ...current, serviceAreas: event.target.value }))}
                        placeholder="Comma-separated provinces or cities"
                      />
                    </label>
                    <label className="space-y-1.5 md:col-span-2">
                      <span className="text-sm font-medium text-slate-700">Availability schedule</span>
                      <textarea
                        className={`${adminInputClass} min-h-[96px]`}
                        value={form.availabilitySchedule}
                        onChange={(event) => setForm((current) => ({ ...current, availabilitySchedule: event.target.value }))}
                        placeholder="Example: Mon-Fri 8am-6pm, Sat 10am-4pm"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {selectedUser.role === "ADMIN" || selectedUser.role === "MARKETING" ? (
                <div className="rounded-[18px] border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div />
                    <StatusPill label={`${selectedUser.role} access`} tone="violet" />
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
                    <label className="space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">New password</span>
                      <input
                        type="password"
                        className={adminInputClass}
                        value={passwordDraft}
                        onChange={(event) => setPasswordDraft(event.target.value)}
                        placeholder="Minimum 8 characters"
                      />
                    </label>
                    <div className="flex items-end">
                      <button
                        type="button"
                        className={adminPrimaryButtonClass}
                        onClick={handlePasswordReset}
                        disabled={resettingPassword || passwordDraft.trim().length < 8}
                      >
                        {resettingPassword ? "Updating..." : "Set password"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {selectedUser.role === "DRIVER" && selectedUser.driver?.approvedAt ? (
                <div className="rounded-[18px] border border-[#E5E7EB] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <StatusPill label="Approved driver" tone="emerald" />
                    <button
                      type="button"
                      className={adminPrimaryButtonClass}
                      onClick={handleResendDriverPasswordLink}
                      disabled={resendingDriverPasswordLink}
                    >
                      {resendingDriverPasswordLink ? "Sending..." : "Resend set-password link"}
                    </button>
                  </div>
                </div>
              ) : null}

              {statusMessage ? <p className="text-sm text-[#4338CA]">{statusMessage}</p> : null}

              <div className="flex flex-wrap items-center gap-3 border-t border-[#E5E7EB] pt-4">
                <button
                  type="button"
                  className={adminSecondaryButtonClass}
                  onClick={() => setForm((current) => ({ ...current, status: "DISABLED" }))}
                  disabled={saving || deleting}
                >
                  Make inactive
                </button>
                <button
                  type="button"
                  className={adminGhostButtonClass}
                  onClick={handleDeleteUser}
                  disabled={saving || deleting}
                >
                  {deleting ? "Deleting..." : "Delete user"}
                </button>
              </div>
            </div>
        </Panel>
        ) : null}
      </div>
    </AdminShell>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F8FB]" />}>
      <UsersPageContent />
    </Suspense>
  );
}
