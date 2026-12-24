"use client";

import { useEffect, useMemo, useState } from "react";
import { appConfig, toCurrency } from "../../lib/config";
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
import { adminFetch, useAdminResource } from "../../lib/api";

const statusToneMap: Record<string, "violet" | "amber" | "emerald" | "rose" | "navy" | "neutral"> = {
  AWAITING_PAYMENT: "amber",
  PENDING: "amber",
  ACCEPTED: "violet",
  ENROUTE: "navy",
  ACTIVE: "emerald",
  COMPLETED: "emerald",
  CANCELLED: "rose"
};

function requestTypeLabel(value?: string) {
  return value === "LATER" ? "Schedule later" : "ChaufX now";
}

function customerName(booking: any) {
  const contact = customerContact(booking);
  return contact.isGuest ? `${contact.fullName} · Guest` : contact.fullName;
}

function customerContact(booking: any) {
  if (booking.guestBooking) {
    return {
      fullName: booking.guestBooking.fullName,
      email: booking.guestBooking.email,
      phone: booking.guestBooking.phone,
      isGuest: true
    };
  }

  return {
    fullName: booking.customer?.user?.fullName ?? "Customer",
    email: booking.customer?.user?.email ?? "Not recorded",
    phone: booking.customer?.user?.phone ?? "Not recorded",
    isGuest: false
  };
}

function getLifecycleActions(status: string) {
  switch (status) {
    case "PENDING":
      return [{ label: "Cancel booking", status: "CANCELLED" }];
    case "ACCEPTED":
      return [
        { label: "Mark enroute", status: "ENROUTE" },
        { label: "Cancel booking", status: "CANCELLED" }
      ];
    case "ENROUTE":
      return [
        { label: "Start trip", status: "ACTIVE" },
        { label: "Cancel booking", status: "CANCELLED" }
      ];
    case "ACTIVE":
      return [{ label: "Complete trip", status: "COMPLETED" }];
    case "COMPLETED":
    case "CANCELLED":
      return [{ label: "Reopen as pending", status: "PENDING" }];
    default:
      return [];
  }
}

function formatDate(value?: string | null) {
  if (!value) {
    return "Not recorded";
  }

  return new Date(value).toLocaleString();
}

function formatDateInputValue(value?: string | null) {
  if (!value) {
    return "";
  }

  // The booking time is displayed in the admin's local timezone. Keep the
  // date filter in that same timezone; `toISOString()` converts to UTC and
  // incorrectly moves evening bookings into the following calendar day.
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDateTimeLocal(value: Date) {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${formatDateInputValue(value.toISOString())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white px-4 py-4">
      <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-400">{label}</div>
      <div className="mt-2 text-sm font-medium leading-6 text-slate-950">{value}</div>
    </div>
  );
}

function DetailSection({
  title,
  fields
}: {
  title: string;
  fields: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4">
      <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-400">{title}</div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {fields.map((field) => (
          <DetailField key={field.label} label={field.label} value={field.value} />
        ))}
      </div>
    </div>
  );
}

export default function BookingsPage() {
  const { data: bookings, error, loading, reload } = useAdminResource<any[]>("/admin/bookings", []);
  const { data: drivers } = useAdminResource<any[]>("/admin/drivers", []);
  const [selectedId, setSelectedId] = useState("");
  const [selectedDriver, setSelectedDriver] = useState<Record<string, string>>({});
  const [busyBookingId, setBusyBookingId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [requestTypeFilter, setRequestTypeFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReceivedAt, setPaymentReceivedAt] = useState("");
  const [adminActionMessage, setAdminActionMessage] = useState("");
  const [driverEmailAlertPreview, setDriverEmailAlertPreview] = useState<{ available: boolean; province?: string | null; eligibleDriverCount: number; sentAt?: string | null; recipientCount?: number | null } | null>(null);

  const assignedCount = bookings.filter((booking) => booking.assignedDriverId).length;
  const unassignedCount = bookings.length - assignedCount;
  const activeCount = bookings.filter((booking) => ["ACCEPTED", "ENROUTE", "ACTIVE"].includes(String(booking.status))).length;

  useEffect(() => {
    const defaults: Record<string, string> = {};
    for (const booking of bookings) {
      defaults[booking.id] = booking.assignedDriverId ?? drivers[0]?.id ?? "";
    }
    setSelectedDriver(defaults);
  }, [bookings, drivers]);

  const filteredBookings = useMemo(() => {
    const query = search.trim().toLowerCase();

    return bookings.filter((booking) => {
      if (statusFilter !== "ALL" && booking.status !== statusFilter) {
        return false;
      }

      if (requestTypeFilter !== "ALL" && booking.requestType !== requestTypeFilter) {
        return false;
      }

      if (dateFilter && formatDateInputValue(booking.scheduledStartAt) !== dateFilter) {
        return false;
      }

      if (!query) {
        return true;
      }

      const haystack = [
        booking.customer?.user?.fullName,
        booking.guestBooking?.fullName,
        booking.guestBooking?.email,
        booking.assignedDriver?.user?.fullName,
        booking.pickupLocation,
        booking.destinationLocation,
        booking.vehicleDetails,
        booking.status
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [bookings, dateFilter, requestTypeFilter, search, statusFilter]);

  const selectedBooking = useMemo(
    () => filteredBookings.find((booking) => booking.id === selectedId) ?? bookings.find((booking) => booking.id === selectedId) ?? null,
    [bookings, filteredBookings, selectedId]
  );

  useEffect(() => {
    if (!selectedBooking) return;
    setAdminActionMessage("");
    setPaymentReference(selectedBooking.payment?.providerReference ?? "");
    setPaymentAmount(selectedBooking.payment?.amount ? String(selectedBooking.payment.amount) : String(selectedBooking.fareEstimate ?? ""));
    setPaymentReceivedAt(formatDateTimeLocal(new Date()));
  }, [selectedBooking?.id]);

  useEffect(() => {
    if (!selectedBooking) {
      setDriverEmailAlertPreview(null);
      return;
    }
    let active = true;
    setDriverEmailAlertPreview(null);
    void adminFetch<{ available: boolean; province?: string | null; eligibleDriverCount: number; sentAt?: string | null; recipientCount?: number | null }>(`/bookings/${selectedBooking.id}/driver-email-alert`)
      .then((result) => { if (active) setDriverEmailAlertPreview(result); })
      .catch(() => { if (active) setDriverEmailAlertPreview(null); });
    return () => { active = false; };
  }, [selectedBooking?.id]);

  async function updateBookingStatus(bookingId: string, status: string) {
    setBusyBookingId(bookingId);

    try {
      await adminFetch(`/admin/bookings/${bookingId}/status`, {
        method: "POST",
        body: JSON.stringify({ status })
      });
      await reload();
    } finally {
      setBusyBookingId("");
    }
  }

  async function assignDriver(bookingId: string) {
    const driverId = selectedDriver[bookingId];
    if (!driverId) {
      return;
    }

    setBusyBookingId(bookingId);

    try {
      await adminFetch(`/bookings/${bookingId}/assign-driver`, {
        method: "POST",
        body: JSON.stringify({ driverId })
      });
      await reload();
    } finally {
      setBusyBookingId("");
    }
  }

  async function notifyDriversByEmail(bookingId: string) {
    const province = driverEmailAlertPreview?.province ?? "this province";
    const count = driverEmailAlertPreview?.eligibleDriverCount ?? 0;
    if (!window.confirm(`Send a one-time booking alert to ${count} approved driver${count === 1 ? "" : "s"} serving ${province}?`)) return;
    setBusyBookingId(bookingId);
    setAdminActionMessage("");
    try {
      const result = await adminFetch<{ province: string; recipientCount: number; eligibleDriverCount: number }>(`/bookings/${bookingId}/notify-drivers`, { method: "POST" });
      setDriverEmailAlertPreview({ available: false, province: result.province, eligibleDriverCount: result.eligibleDriverCount, recipientCount: result.recipientCount, sentAt: new Date().toISOString() });
      await reload();
      setAdminActionMessage(`Driver email alert sent to ${result.recipientCount} approved driver${result.recipientCount === 1 ? "" : "s"} serving ${result.province}.`);
    } catch (error) {
      setAdminActionMessage(error instanceof Error ? error.message : "Unable to send the driver email alert.");
    } finally {
      setBusyBookingId("");
    }
  }

  async function confirmAssistedPayment(bookingId: string) {
    if (!paymentReference.trim() || !paymentAmount || !paymentReceivedAt) return;
    setBusyBookingId(bookingId);
    setAdminActionMessage("");
    try {
      const result = await adminFetch<any>(`/admin/assisted-bookings/${bookingId}/confirm-payment`, {
        method: "POST",
        body: JSON.stringify({
          paymentReference: paymentReference.trim(),
          amount: Number(paymentAmount),
          receivedAt: new Date(paymentReceivedAt).toISOString()
        })
      });
      await reload();
      setAdminActionMessage(
        result.dispatch?.notifiedDrivers
          ? `Payment confirmed. The request was sent to ${result.dispatch.notifiedDrivers} eligible driver${result.dispatch.notifiedDrivers === 1 ? "" : "s"}.`
          : "Payment confirmed. No eligible driver is available yet; matching will continue as drivers become available."
      );
    } catch (error) {
      setAdminActionMessage(error instanceof Error ? error.message : "Unable to confirm payment.");
    } finally {
      setBusyBookingId("");
    }
  }

  async function cancelUnpaidAssistedBooking(bookingId: string) {
    if (!window.confirm("Cancel this unpaid booking? The customer will be notified and it cannot be activated later.")) return;
    setBusyBookingId(bookingId);
    setAdminActionMessage("");
    try {
      await adminFetch(`/admin/assisted-bookings/${bookingId}/cancel`, { method: "POST" });
      await reload();
      setSelectedId("");
    } catch (error) {
      setAdminActionMessage(error instanceof Error ? error.message : "Unable to cancel this unpaid booking.");
    } finally {
      setBusyBookingId("");
    }
  }

  return (
    <AdminShell
      title="Bookings"
    >
      <div className="grid gap-4 lg:grid-cols-4">
        <StatCard title="Total bookings" value={bookings.length} detail="All booking records." />
        <StatCard title="Assigned" value={assignedCount} detail="Bookings already matched to a driver." />
        <StatCard title="Needs assignment" value={unassignedCount} detail="Trips still waiting on assignment." />
        <StatCard title="Active lifecycle" value={activeCount} detail="Accepted, enroute, or active trips." tone="dark" />
      </div>

      <Panel title="Bookings list">
        {loading ? <p className="text-sm text-slate-500">Loading bookings...</p> : null}
        {error ? <p className="text-sm text-amber-600">{error}</p> : null}

        <div className="mb-4 grid gap-3 md:grid-cols-[1.2fr_0.8fr_0.7fr_0.8fr]">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by customer, driver, pickup, destination"
            className={adminInputClass}
          />
          <select
            value={requestTypeFilter}
            onChange={(event) => setRequestTypeFilter(event.target.value)}
            className={adminInputClass}
          >
            <option value="ALL">All request types</option>
            <option value="NOW">ChaufX now</option>
            <option value="LATER">Schedule later</option>
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className={adminInputClass}
          >
            <option value="ALL">All statuses</option>
            <option value="AWAITING_PAYMENT">Awaiting payment</option>
            <option value="PENDING">Pending</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="ENROUTE">Enroute</option>
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            className={adminInputClass}
          />
        </div>

        {filteredBookings.length ? (
          <div className="space-y-2.5">
            {filteredBookings.map((booking) => (
              <button
                key={booking.id}
                type="button"
                onClick={() => setSelectedId(booking.id)}
                className="w-full rounded-[22px] border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3.5 text-left transition hover:border-[#D6DCEF] hover:bg-white"
              >
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.95rem] font-semibold tracking-[-0.03em] text-slate-950">
                      {booking.pickupLocation} to {booking.destinationLocation}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-sm text-slate-500">
                      <span>{customerName(booking)}</span>
                      <span>{customerContact(booking).email}</span>
                      <span>{customerContact(booking).phone}</span>
                      <span>{formatDate(booking.scheduledStartAt)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span>{requestTypeLabel(booking.requestType)}</span>
                      <span>{booking.assignedDriver?.user.fullName ?? "Unassigned"}</span>
                      <span>{toCurrency(Number(booking.fareEstimate), "CAD")}</span>
                      <span>{booking.dispatches?.length ?? 0} routed driver{booking.dispatches?.length === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusPill label={booking.status} tone={statusToneMap[String(booking.status)] ?? "neutral"} />
                    <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4338CA]">Open</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="No bookings found" />
        )}
      </Panel>

      {selectedBooking ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0F172A]/70 px-4 py-6">
          <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-[24px] bg-white p-4 shadow-[0_40px_100px_-45px_rgba(15,23,42,0.5)]">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold tracking-[-0.05em] text-slate-950">
                    {selectedBooking.pickupLocation} to {selectedBooking.destinationLocation}
                  </h2>
                  <StatusPill label={selectedBooking.status} tone={statusToneMap[String(selectedBooking.status)] ?? "neutral"} />
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {customerName(selectedBooking)} · {formatDate(selectedBooking.scheduledStartAt)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {driverEmailAlertPreview?.available ? (
                  <button
                    type="button"
                    disabled={busyBookingId === selectedBooking.id || driverEmailAlertPreview.eligibleDriverCount === 0}
                    onClick={() => void notifyDriversByEmail(selectedBooking.id)}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 text-sm font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE] disabled:cursor-not-allowed disabled:opacity-60"
                    title={driverEmailAlertPreview.eligibleDriverCount === 0 ? "No approved drivers serve this booking province." : undefined}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
                    </svg>
                    {busyBookingId === selectedBooking.id ? "Sending..." : driverEmailAlertPreview.eligibleDriverCount === 0 ? "No drivers to email" : `Email ${driverEmailAlertPreview.eligibleDriverCount} drivers`}
                  </button>
                ) : null}
                {selectedBooking.status === "AWAITING_PAYMENT" && !selectedBooking.assignedDriver ? (
                  <button
                    type="button"
                    disabled={busyBookingId === selectedBooking.id}
                    onClick={() => void cancelUnpaidAssistedBooking(selectedBooking.id)}
                    className="inline-flex h-12 w-36 items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                      <circle cx="12" cy="12" r="9" />
                      <path d="m8.5 8.5 7 7m0-7-7 7" />
                    </svg>
                    {busyBookingId === selectedBooking.id ? "Cancelling..." : "Cancel"}
                  </button>
                ) : null}
                {getLifecycleActions(String(selectedBooking.status)).map((action) => (
                  <button
                    key={action.status}
                    type="button"
                    className={`rounded-2xl px-4 py-2.5 text-sm font-semibold transition ${
                      action.status === "CANCELLED"
                        ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        : action.status === "COMPLETED"
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : adminSecondaryButtonClass
                    }`}
                    onClick={() => updateBookingStatus(selectedBooking.id, action.status)}
                    disabled={busyBookingId === selectedBooking.id}
                  >
                    {action.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedId("")}
                  className={`${adminGhostButtonClass} inline-flex h-12 w-36 items-center justify-center`}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <DetailSection
                title="Booking overview"
                fields={[
                  { label: "Customer", value: customerName(selectedBooking) },
                  { label: "Email", value: customerContact(selectedBooking).email },
                  { label: "Phone", value: customerContact(selectedBooking).phone },
                  { label: "Request type", value: requestTypeLabel(selectedBooking.requestType) },
                  { label: "Assigned driver", value: selectedBooking.assignedDriver?.user.fullName ?? "Unassigned" },
                  { label: "Estimated fare", value: toCurrency(Number(selectedBooking.fareEstimate), "CAD") },
                  { label: "Vehicle", value: selectedBooking.vehicleDetails ?? "Customer vehicle" },
                  { label: "Scheduled start", value: formatDate(selectedBooking.scheduledStartAt) },
                  { label: "Map unlock", value: formatDate(selectedBooking.activationWindowStartAt) }
                ]}
              />

              <DetailSection
                title="Routing details"
                fields={[
                  { label: "Routed drivers", value: `${selectedBooking.dispatches?.length ?? 0}` },
                  { label: "Booking status", value: String(selectedBooking.status) },
                  {
                    label: "Trip tool activation",
                    value: `Driver navigation unlocks ${appConfig.tripActivationMinutesBeforeStart} minutes before start and remains available until completion or cancellation.`
                  },
                  { label: "Payment status", value: selectedBooking.payment?.status ?? "Not recorded" },
                  {
                    label: "Driver email alert",
                    value: selectedBooking.driverEmailAlertSentAt
                      ? `${selectedBooking.driverEmailAlertRecipientCount ?? 0} driver${selectedBooking.driverEmailAlertRecipientCount === 1 ? "" : "s"} emailed in ${selectedBooking.driverEmailAlertProvince ?? "the service province"} on ${formatDate(selectedBooking.driverEmailAlertSentAt)}`
                      : driverEmailAlertPreview
                        ? `${driverEmailAlertPreview.eligibleDriverCount} approved driver${driverEmailAlertPreview.eligibleDriverCount === 1 ? "" : "s"} serving ${driverEmailAlertPreview.province ?? "this booking area"}`
                        : "Checking eligible drivers..."
                  }
                ]}
              />

              {selectedBooking.adminAssistedAt && selectedBooking.payment?.method === "INTERAC" ? (
                <div className="rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-4">
                  <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-[#4338CA]">Admin-assisted Interac payment</div>
                  {selectedBooking.payment?.status === "PENDING" && selectedBooking.status === "AWAITING_PAYMENT" ? (
                    <div className="mt-3 grid gap-3 md:grid-cols-3">
                      <input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="E-transfer reference" className={adminInputClass} />
                      <input type="number" min="0.01" step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} placeholder="Amount received" className={adminInputClass} />
                      <input type="datetime-local" value={paymentReceivedAt} onChange={(event) => setPaymentReceivedAt(event.target.value)} className={adminInputClass} />
                      <button type="button" disabled={busyBookingId === selectedBooking.id || !paymentReference.trim() || !paymentAmount || !paymentReceivedAt} onClick={() => void confirmAssistedPayment(selectedBooking.id)} className={`${adminPrimaryButtonClass} md:col-span-3`}>
                        {busyBookingId === selectedBooking.id ? "Confirming..." : "Confirm payment and route drivers"}
                      </button>
                      <button type="button" disabled={busyBookingId === selectedBooking.id} onClick={() => void cancelUnpaidAssistedBooking(selectedBooking.id)} className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 md:col-span-3">
                        {busyBookingId === selectedBooking.id ? "Cancelling..." : "Cancel unpaid booking"}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 text-sm text-emerald-700">Confirmed by {selectedBooking.payment?.confirmedByAdminName ?? "Admin"} on {formatDate(selectedBooking.payment?.recordedAt)}. Driver routing has started.</div>
                  )}
                  {adminActionMessage ? <p className="mt-3 text-sm text-slate-700">{adminActionMessage}</p> : null}
                </div>
              ) : null}

              {selectedBooking.dispatches?.length ? (
                <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4">
                  <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-400">Routed drivers</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedBooking.dispatches.map((dispatch: any) => (
                      <div key={dispatch.id} className="rounded-full border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-slate-600">
                        {dispatch.driver.user.fullName}
                        {typeof dispatch.distanceKm === "number" ? ` · ${dispatch.distanceKm} km` : ""}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {selectedBooking.specialNotes ? (
                <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4">
                  <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-400">Trip notes</div>
                  <div className="mt-3 text-sm leading-6 text-slate-600">{selectedBooking.specialNotes}</div>
                </div>
              ) : null}

              {!selectedBooking.assignedDriverId ? (
                <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4">
                  <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-slate-400">Admin override</div>
                  <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
                    <select
                      value={selectedDriver[selectedBooking.id] ?? ""}
                      onChange={(event) =>
                        setSelectedDriver((current) => ({
                          ...current,
                          [selectedBooking.id]: event.target.value
                        }))
                      }
                      className={adminInputClass}
                    >
                      <option value="">Select driver</option>
                      {drivers.map((driver) => (
                        <option key={driver.id} value={driver.id}>
                          {driver.user.fullName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={adminPrimaryButtonClass}
                      onClick={() => assignDriver(selectedBooking.id)}
                      disabled={busyBookingId === selectedBooking.id}
                    >
                      {busyBookingId === selectedBooking.id ? "Working..." : "Assign override"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
