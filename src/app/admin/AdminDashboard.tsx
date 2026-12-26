"use client";

import Image from "next/image";
import { Fragment, useEffect, useMemo, useState } from "react";

type Booking = {
  id: string;
  attendees: Array<{ name: string }>;
  phone: string;
  invitationHolder: string;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  tableNumber: number | null;
  seatAssignments: string[];
  createdAt: string;
  checkedInAt: string | null;
};

type DashboardData = {
  stats: {
    totalBookings: number;
    totalGuests: number;
    checkedInBookings: number;
    checkedInGuests: number;
  };
  bookings: Booking[];
};

type HostCode = {
  id: string;
  label: string;
  tableRangeStart: number | null;
  tableRangeEnd: number | null;
  createdAt: string;
  revokedAt: string | null;
};

type InvitationCode = {
  id: string;
  assignedTo: string;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  tableNumber: number | null;
  createdAt: string;
  redeemedAt: string | null;
  bookingId: string | null;
  revokedAt: string | null;
};

type GeneratedInvitationCode = InvitationCode & { code: string };
type AllocatedInvitationCode = InvitationCode & { code: string | null };
type InvitationCodeGroup = {
  assignedTo: string;
  codes: InvitationCode[];
  latestCreatedAt: string;
  ticketSummary: string;
  allocationSummary: string;
  tableSummary: string;
  availableCount: number;
  redeemedCount: number;
  revokedCount: number;
};

type TableStatus = {
  tableNumber: number;
  allocationType: "vip" | "regular";
  capacity: number;
  used: number;
  left: number;
};

type SeatingBooking = {
  id: string;
  guests: string[];
  invitationHolder: string;
  phone: string;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  tableNumber: number | null;
  seatAssignments: string[];
  checkedInAt: string | null;
};

type SeatingTable = {
  tableNumber: number;
  allocationType: "vip" | "regular";
  freeSeats: string[];
};

type SeatDraft = { tableNumber: number; seats: string[] };

type AdminSection = "overview" | "reservations" | "check-ins" | "host-access" | "invitations" | "tables" | "seating";

type ApiError = { error?: string };

async function responseError<T>(response: Response, fallback: string): Promise<T> {
  const result = (await response.json()) as T & ApiError;
  if (!response.ok) throw new Error(result.error ?? fallback);
  return result;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

function formatTableRange(start: number | null, end: number | null) {
  if (start === null || end === null) return "All tables";
  if (start === end) return `Table ${String(start).padStart(2, "0")}`;
  return `Tables ${String(start).padStart(2, "0")}-${String(end).padStart(2, "0")}`;
}

export default function AdminDashboard() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [codes, setCodes] = useState<HostCode[]>([]);
  const [invitationCodes, setInvitationCodes] = useState<InvitationCode[]>([]);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, string>>({});
  const [selectedInvitationHolder, setSelectedInvitationHolder] = useState<string | null>(null);
  const [showRevokedTickets, setShowRevokedTickets] = useState(false);
  const [showInvitationModal, setShowInvitationModal] = useState(false);
  const [selectedTableNumberForGuests, setSelectedTableNumberForGuests] = useState<number | null>(null);
  const [allocatedInvitationCodes, setAllocatedInvitationCodes] = useState<AllocatedInvitationCode[]>([]);
  const [loadingAllocatedCodes, setLoadingAllocatedCodes] = useState(false);
  const [allocatedCodesError, setAllocatedCodesError] = useState("");
  const [codeLabel, setCodeLabel] = useState("");
  const [hostTableRangeStart, setHostTableRangeStart] = useState("1");
  const [hostTableRangeEnd, setHostTableRangeEnd] = useState("15");
  const [newCode, setNewCode] = useState("");
  const [invitationHolder, setInvitationHolder] = useState("");
  const [singleCount, setSingleCount] = useState("0");
  const [coupleCount, setCoupleCount] = useState("0");
  const [allocationTypeSelection, setAllocationTypeSelection] = useState<"vip" | "regular">("regular");
  const [useAutomaticTableAssignment, setUseAutomaticTableAssignment] = useState(true);
  const [selectedTableNumbers, setSelectedTableNumbers] = useState<number[]>([]);
  const [tableStatus, setTableStatus] = useState<TableStatus[]>([]);
  const [generatedInvitationCodes, setGeneratedInvitationCodes] = useState<GeneratedInvitationCode[]>([]);
  const [search, setSearch] = useState("");
  const [checkInSearch, setCheckInSearch] = useState("");
  const [activeSection, setActiveSection] = useState<AdminSection>("overview");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [invitationCodeToRevoke, setInvitationCodeToRevoke] = useState<AllocatedInvitationCode | null>(null);
  const [seatingBookings, setSeatingBookings] = useState<SeatingBooking[]>([]);
  const [seatingTables, setSeatingTables] = useState<SeatingTable[]>([]);
  const [seatingSearch, setSeatingSearch] = useState("");
  const [editingSeatBookingId, setEditingSeatBookingId] = useState<string | null>(null);
  const [seatDraft, setSeatDraft] = useState<SeatDraft>({ tableNumber: 0, seats: [] });

  async function loadDashboard() {
    const [summaryResponse, codesResponse, invitationCodesResponse, tablesResponse] = await Promise.all([
      fetch("/api/admin/summary"),
      fetch("/api/admin/host-codes"),
      fetch("/api/admin/invitation-codes"),
      fetch("/api/admin/tables"),
    ]);
    const summary = await responseError<DashboardData>(summaryResponse, "Dashboard could not be loaded.");
    const codeResult = await responseError<{ codes: HostCode[] }>(
      codesResponse,
      "Host access codes could not be loaded.",
    );
    const invitationCodeResult = await responseError<{ codes: InvitationCode[] }>(
      invitationCodesResponse,
      "Invitation codes could not be loaded.",
    );
    const tableResult = await responseError<{ tables: TableStatus[] }>(
      tablesResponse,
      "Table availability could not be loaded.",
    );
    setDashboard(summary);
    setCodes(codeResult.codes);
    setInvitationCodes(invitationCodeResult.codes);
    setTableStatus(tableResult.tables);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/session")
      .then(async (response) => {
        const result = (await response.json()) as { authorized?: boolean; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Admin access could not be checked.");
        if (!active) return;
        setAuthorized(Boolean(result.authorized));
        if (result.authorized) {
          await loadDashboard();
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAuthorized(false);
        setMessage(error instanceof Error ? error.message : "Admin access could not be checked.");
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleBookings = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return dashboard?.bookings ?? [];
    return (dashboard?.bookings ?? []).filter((booking) =>
      [booking.phone, booking.invitationHolder, ...booking.attendees.map((attendee) => attendee.name)]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [dashboard, search]);

  const groupedInvitationCodes = useMemo(() => {
    const groups = new Map<string, InvitationCode[]>();
    for (const invitation of invitationCodes) {
      const current = groups.get(invitation.assignedTo) ?? [];
      current.push(invitation);
      groups.set(invitation.assignedTo, current);
    }

    return Array.from(groups, ([assignedTo, codes]): InvitationCodeGroup => {
      const singleCount = codes.filter((code) => code.ticketType === "single").length;
      const coupleCount = codes.length - singleCount;
      const allocationTypes = Array.from(new Set(codes.map((code) => code.allocationType)));
      const ticketSummary = [
        singleCount > 0 ? `${singleCount} single` : "",
        coupleCount > 0 ? `${coupleCount} couple` : "",
      ].filter(Boolean).join(" - ");

      return {
        assignedTo,
        codes,
        latestCreatedAt: codes.reduce(
          (latest, code) => code.createdAt.localeCompare(latest) > 0 ? code.createdAt : latest,
          "",
        ),
        ticketSummary,
        allocationSummary: allocationTypes
          .map((type) => type === "vip" ? "VIP" : "Regular")
          .join(" - "),
        tableSummary: (() => {
          const tableKeys = Array.from(
            new Set(codes.map((code) => (code.tableNumber === null ? "auto" : String(code.tableNumber)))),
          );
          if (tableKeys.length === 1) {
            const only = tableKeys[0];
            return only === "auto" ? "Auto" : `Table ${only.padStart(2, "0")}`;
          }
          return "Mixed";
        })(),
        availableCount: codes.filter((code) => !code.revokedAt && !code.redeemedAt).length,
        redeemedCount: codes.filter((code) => Boolean(code.redeemedAt)).length,
        revokedCount: codes.filter((code) => Boolean(code.revokedAt)).length,
      };
    }).sort((left, right) => right.latestCreatedAt.localeCompare(left.latestCreatedAt));
  }, [invitationCodes]);

  const allocationTableOptions = useMemo(() => {
    return [...tableStatus]
      .filter((table) => table.allocationType === allocationTypeSelection)
      .sort((left, right) => left.tableNumber - right.tableNumber);
  }, [tableStatus, allocationTypeSelection]);


  const visibleCheckIns = useMemo(() => {
    const term = checkInSearch.trim().toLowerCase();
    return (dashboard?.bookings ?? [])
      .filter((booking) => booking.checkedInAt)
      .filter((booking) =>
        !term ||
        [
          booking.phone,
          booking.invitationHolder,
          String(booking.tableNumber ?? ""),
          booking.seatAssignments.join(" "),
          ...booking.attendees.map((attendee) => attendee.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
      .sort((left, right) => (right.checkedInAt ?? "").localeCompare(left.checkedInAt ?? ""));
  }, [dashboard, checkInSearch]);

  const visibleAllocatedInvitationCodes = useMemo(
    () => allocatedInvitationCodes.filter((invitation) => !invitation.revokedAt),
    [allocatedInvitationCodes],
  );

  const revokedAllocatedInvitationCount = useMemo(
    () => allocatedInvitationCodes.filter((invitation) => Boolean(invitation.revokedAt)).length,
    [allocatedInvitationCodes],
  );

  const revokedAllocatedInvitationCodes = useMemo(
    () => allocatedInvitationCodes.filter((invitation) => Boolean(invitation.revokedAt)),
    [allocatedInvitationCodes],
  );

  const selectedTableBookings = useMemo(() => {
    if (selectedTableNumberForGuests === null) return [];
    return (dashboard?.bookings ?? [])
      .filter((booking) => booking.tableNumber === selectedTableNumberForGuests)
      .sort((left, right) => left.invitationHolder.localeCompare(right.invitationHolder));
  }, [dashboard, selectedTableNumberForGuests]);

  async function openAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase }),
      });
      await responseError(response, "Admin access could not be started.");
      setPassphrase("");
      setAuthorized(true);
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Admin access could not be started.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    setMessage("");
    try {
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Dashboard could not be refreshed.");
    } finally {
      setBusy(false);
    }
  }

  async function generateCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const tableRangeStartValue = Number(hostTableRangeStart);
    const tableRangeEndValue = Number(hostTableRangeEnd);
    if (
      !Number.isInteger(tableRangeStartValue) ||
      !Number.isInteger(tableRangeEndValue) ||
      tableRangeStartValue < 1 ||
      tableRangeStartValue > 15 ||
      tableRangeEndValue < 1 ||
      tableRangeEndValue > 15 ||
      tableRangeStartValue > tableRangeEndValue
    ) {
      setMessage("Enter a valid table range from 1 to 15.");
      return;
    }

    setBusy(true);
    setMessage("");
    setNewCode("");
    try {
      const response = await fetch("/api/admin/host-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: codeLabel,
          tableRangeStart: tableRangeStartValue,
          tableRangeEnd: tableRangeEndValue,
        }),
      });
      const result = await responseError<{ accessCode: string }>(
        response,
        "Host access code could not be created.",
      );
      setNewCode(result.accessCode);
      setCodeLabel("");
      setHostTableRangeStart("1");
      setHostTableRangeEnd("15");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Host access code could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(newCode);
      setMessage("Access code copied. Send it to the host securely.");
    } catch (error) {
      console.error("Could not copy the host access code.", error);
      setMessage("Could not copy the code automatically. Select and copy it manually.");
    }
  }

  async function revokeCode(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/host-codes/${encodeURIComponent(id)}`, {
        method: "PATCH",
      });
      await responseError(response, "Host access code could not be revoked.");
      setRevealedCodes((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Host access code could not be revoked.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleSavedCode(id: string) {
    if (revealedCodes[id]) {
      setRevealedCodes((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/host-codes/${encodeURIComponent(id)}`);
      const result = await responseError<{ accessCode: string }>(
        response,
        "Host access code could not be revealed.",
      );
      setRevealedCodes((current) => ({ ...current, [id]: result.accessCode }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Host access code could not be revealed.");
    } finally {
      setBusy(false);
    }
  }

  async function copySavedCode(id: string) {
    const code = revealedCodes[id];
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Access code copied. Send it to the host securely.");
    } catch (error) {
      console.error("Could not copy the host access code.", error);
      setMessage("Could not copy the code automatically. Reveal it and copy it manually.");
    }
  }

  async function generateInvitationCodes(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invitationAllocationType = allocationTypeSelection;
    const invitationTableNumbers = useAutomaticTableAssignment
      ? []
      : selectedTableNumbers;

    if (!useAutomaticTableAssignment && invitationTableNumbers.length === 0) {
      setMessage("Choose at least one table, or switch to auto assignment.");
      return;
    }

    setBusy(true);
    setMessage("");
    setGeneratedInvitationCodes([]);
    try {
      const response = await fetch("/api/admin/invitation-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignedTo: invitationHolder,
          singleCount: Number(singleCount),
          coupleCount: Number(coupleCount),
          allocationType: invitationAllocationType,
          tableNumbers: invitationTableNumbers,
        }),
      });
      const result = await responseError<{ codes: GeneratedInvitationCode[] }>(
        response,
        "Invitation codes could not be created.",
      );
      setGeneratedInvitationCodes(result.codes);
      setShowInvitationModal(false);
      setSingleCount("0");
      setCoupleCount("0");
      setAllocationTypeSelection("regular");
      setUseAutomaticTableAssignment(true);
      setSelectedTableNumbers([]);
      
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation codes could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyGeneratedInvitationCodes() {
    const content = generatedInvitationCodes
      .map((invitation) => `${invitation.code} - ${invitation.ticketType} - ${invitation.allocationType} - ${invitation.tableNumber ? `table ${invitation.tableNumber}` : "auto"}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(content);
      setMessage("Generated invitation codes copied.");
    } catch (error) {
      console.error("Could not copy the invitation codes.", error);
      setMessage("Could not copy the codes automatically. Select and copy them manually.");
    }
  }

  async function loadAllocatedInvitationCodes(assignedTo: string) {
    const response = await fetch("/api/admin/invitation-codes/allocated", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedTo }),
    });
    const result = await responseError<{ codes: AllocatedInvitationCode[] }>(
      response,
      "Allocated invitation codes could not be loaded.",
    );
    setAllocatedInvitationCodes(result.codes);
  }

  async function viewAllocatedTickets(assignedTo: string) {
    setSelectedInvitationHolder(assignedTo);
    setShowRevokedTickets(false);
    setAllocatedInvitationCodes([]);
    setAllocatedCodesError("");
    setLoadingAllocatedCodes(true);
    try {
      await loadAllocatedInvitationCodes(assignedTo);
    } catch (error) {
      setAllocatedCodesError(
        error instanceof Error ? error.message : "Allocated invitation codes could not be loaded.",
      );
    } finally {
      setLoadingAllocatedCodes(false);
    }
  }

  function closeAllocatedTickets() {
    setSelectedInvitationHolder(null);
    setShowRevokedTickets(false);
    setAllocatedInvitationCodes([]);
    setAllocatedCodesError("");
  }

  async function copyAllocatedTickets() {
    const availableCodes = visibleAllocatedInvitationCodes.filter(
      (invitation) => invitation.code && !invitation.revokedAt && !invitation.redeemedAt,
    );
    if (availableCodes.length === 0) {
      setAllocatedCodesError("There are no available invitation codes to copy.");
      return;
    }

    const content = availableCodes
      .map((invitation) =>
        `${invitation.code} - ${invitation.ticketType} - ${invitation.allocationType} - ${invitation.tableNumber ? `table ${invitation.tableNumber}` : "auto"}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(content);
      setMessage("Available invitation codes copied.");
      setAllocatedCodesError("");
    } catch (error) {
      console.error("Could not copy the allocated invitation codes.", error);
      setAllocatedCodesError("Could not copy the codes automatically. Select and copy them manually.");
    }
  }

  async function revokeInvitationCode(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/invitation-codes/${encodeURIComponent(id)}`, {
        method: "PATCH",
      });
      await responseError(response, "Invitation code could not be revoked.");
      const revokedAt = new Date().toISOString();
      setAllocatedInvitationCodes((current) =>
        current.map((invitation) =>
          invitation.id === id
            ? { ...invitation, code: null, revokedAt }
            : invitation,
        ),
      );
      setInvitationCodes((current) =>
        current.map((invitation) =>
          invitation.id === id
            ? { ...invitation, revokedAt }
            : invitation,
        ),
      );
      try {
        await loadDashboard();
        setMessage("Invitation code revoked.");
      } catch (error) {
        setMessage(
          error instanceof Error
            ? `Invitation code revoked, but the table could not refresh: ${error.message}`
            : "Invitation code revoked, but the table could not refresh.",
        );
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation code could not be revoked.");
    } finally {
      setBusy(false);
    }
  }

  function toggleSelectedTableNumber(tableNumber: number) {
    setSelectedTableNumbers((current) =>
      current.includes(tableNumber)
        ? current.filter((value) => value !== tableNumber)
        : [...current, tableNumber],
    );
  }

  async function confirmRevokeInvitationCode() {
    if (!invitationCodeToRevoke) return;
    await revokeInvitationCode(invitationCodeToRevoke.id);
    setInvitationCodeToRevoke(null);
  }

  async function closeAdmin() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Admin access could not be closed.");
      setAuthorized(false);
      setDashboard(null);
      setCodes([]);
      setInvitationCodes([]);
      setRevealedCodes({});
      closeAllocatedTickets();
      setShowInvitationModal(false);
      setNewCode("");
      setGeneratedInvitationCodes([]);
      setSeatingBookings([]);
      setSeatingTables([]);
      setEditingSeatBookingId(null);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Admin access could not be closed.");
    } finally {
      setBusy(false);
    }
  }

  function navigateSection(section: AdminSection) {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (section === "check-ins") void refresh();
    if (section === "seating") void refreshSeating();
  }

  async function loadSeating() {
    const response = await fetch("/api/admin/seating");
    const result = await responseError<{ bookings: SeatingBooking[]; tables: SeatingTable[] }>(
      response,
      "Seating could not be loaded.",
    );
    setSeatingBookings(result.bookings);
    setSeatingTables(result.tables);
  }

  async function refreshSeating() {
    try {
      await loadSeating();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Seating could not be loaded.");
    }
  }

  function availableSeatsFor(booking: SeatingBooking, tableNumber: number) {
    const table = seatingTables.find((item) => item.tableNumber === tableNumber);
    if (!table) return [];
    const ownSeats = booking.tableNumber === tableNumber ? booking.seatAssignments : [];
    return Array.from(new Set([...table.freeSeats, ...ownSeats])).sort();
  }

  function seatTableOptionsFor(booking: SeatingBooking) {
    return seatingTables.filter(
      (table) =>
        table.tableNumber === seatDraft.tableNumber ||
        availableSeatsFor(booking, table.tableNumber).length >= booking.guests.length,
    );
  }

  function guestSeatOptionsFor(booking: SeatingBooking, guestIndex: number) {
    const current = seatDraft.seats[guestIndex];
    return availableSeatsFor(booking, seatDraft.tableNumber).filter(
      (seat) => seat === current || !seatDraft.seats.includes(seat),
    );
  }

  function cancelEditingSeats() {
    setEditingSeatBookingId(null);
  }

  function startEditingSeats(booking: SeatingBooking) {
    const tableNumber = booking.tableNumber ?? seatingTables[0]?.tableNumber ?? 0;
    const hasFullSeatData = booking.seatAssignments.length === booking.guests.length;
    setEditingSeatBookingId(booking.id);
    setSeatDraft({
      tableNumber,
      seats: hasFullSeatData ? [...booking.seatAssignments] : booking.guests.map(() => ""),
    });
  }

  function changeSeatDraftTable(booking: SeatingBooking, tableNumber: number) {
    const options = availableSeatsFor(booking, tableNumber);
    setSeatDraft({
      tableNumber,
      seats: booking.guests.map((_, index) => options[index] ?? ""),
    });
  }

  function changeSeatDraftSeat(guestIndex: number, seat: string) {
    setSeatDraft((draft) => ({
      ...draft,
      seats: draft.seats.map((current, index) => (index === guestIndex ? seat : current)),
    }));
  }

  async function saveSeats(booking: SeatingBooking) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/seating/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatAssignments: seatDraft.seats }),
      });
      await responseError(response, "The seats could not be changed.");
      setEditingSeatBookingId(null);
      setMessage("Seats updated.");
      await Promise.all([loadSeating(), loadDashboard()]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The seats could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  function viewTableGuests(tableNumber: number) {
    setSelectedTableNumberForGuests(tableNumber);
  }

  function closeTableGuests() {
    setSelectedTableNumberForGuests(null);
  }

  if (authorized !== true) {
    return (
      <section className="admin-gate">
        <div className="admin-gate-card">
          <p className="eyebrow"><span /> EVENT MANAGEMENT</p>
          <h1>Admin <em>access.</em></h1>
          <p>Enter the shared admin passphrase to manage host codes and view reservations.</p>
          <form onSubmit={openAdmin}>
            <label htmlFor="admin-passphrase">Shared passphrase</label>
            <input
              id="admin-passphrase"
              type="password"
              autoComplete="current-password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              required
              minLength={16}
            />
            <button className="button button-gold" type="submit" disabled={busy || authorized === null}>
              {authorized === null ? "Checking access..." : busy ? "Opening..." : "Open admin area"}
              <span aria-hidden="true">-&gt;</span>
            </button>
          </form>
          {message && <p className="admin-message" role="alert">{message}</p>}
        </div>
      </section>
    );
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin sidebar">
        <div className="admin-sidebar-brand">
          <Image src="/images/new-covenant-logo.webp" alt="" width={42} height={47} />
          <span><strong>KINGDOM BANQUET</strong><small>EVENT ADMIN</small></span>
        </div>

        <p className="admin-sidebar-label">WORKSPACE</p>
        <nav className="admin-sidebar-nav" aria-label="Admin sections">
          <button
            type="button"
            className={activeSection === "overview" ? "active" : ""}
            aria-pressed={activeSection === "overview"}
            onClick={() => navigateSection("overview")}
          >
            <span>01</span>Overview
          </button>
          <button
            type="button"
            className={activeSection === "reservations" ? "active" : ""}
            aria-pressed={activeSection === "reservations"}
            onClick={() => navigateSection("reservations")}
          >
            <span>02</span>Reservations
          </button>
          <button
            type="button"
            className={activeSection === "check-ins" ? "active" : ""}
            aria-pressed={activeSection === "check-ins"}
            onClick={() => navigateSection("check-ins")}
          >
            <span>03</span>Check-ins
          </button>
          <button
            type="button"
            className={activeSection === "host-access" ? "active" : ""}
            aria-pressed={activeSection === "host-access"}
            onClick={() => navigateSection("host-access")}
          >
            <span>04</span>Host access
          </button>
          <button
            type="button"
            className={activeSection === "invitations" ? "active" : ""}
            aria-pressed={activeSection === "invitations"}
            onClick={() => navigateSection("invitations")}
          >
            <span>05</span>Invitations
          </button>
          <button
            type="button"
            className={activeSection === "tables" ? "active" : ""}
            aria-pressed={activeSection === "tables"}
            onClick={() => navigateSection("tables")}
          >
            <span>06</span>Tables
          </button>
          <button
            type="button"
            className={activeSection === "seating" ? "active" : ""}
            aria-pressed={activeSection === "seating"}
            onClick={() => navigateSection("seating")}
          >
            <span>07</span>Seating
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <span className="admin-sidebar-date">SATURDAY - DECEMBER 26, 2026</span>
          <a href="/host">Host check-in <span aria-hidden="true">-&gt;</span></a>
          <button type="button" onClick={() => void closeAdmin()} disabled={busy}>
            Close admin area
          </button>
        </div>
      </aside>

      <section className="admin-page">
        <div className="admin-heading">
          <div>
            <p className="eyebrow"><span /> EVENT MANAGEMENT</p>
            <h1>
              {activeSection === "overview" ? <>Banquet <em>overview.</em></> :
                activeSection === "reservations" ? <>Guest <em>reservations.</em></> :
                  activeSection === "check-ins" ? <>Check-in <em>records.</em></> :
                    activeSection === "host-access" ? <>Host <em>access.</em></> :
                      activeSection === "invitations" ? <>Invitation <em>codes.</em></> :
                        activeSection === "seating" ? <>Seat <em>assignments.</em></> :
                          <>Table <em>status.</em></>}
            </h1>
            <p>
              {activeSection === "overview"
                ? "A quick view of bookings, arrivals, and event staff."
                : activeSection === "reservations"
                  ? "Search guest bookings, table assignments, and check-in status."
                  : activeSection === "check-ins"
                    ? "Review guest arrivals, table assignments, and check-in times."
                    : activeSection === "host-access"
                      ? "Create and manage the codes used by event staff."
                      : activeSection === "invitations"
                        ? "Generate single-use guest invitation codes and track redemptions."
                        : activeSection === "seating"
                          ? "Move guests to any free seat at a table that matches their allocation."
                          : "View all tables, occupied seats, and seats remaining."}
            </p>
          </div>
          <div className="admin-actions">
            <button className="button button-outline" type="button" onClick={() => void refresh()} disabled={busy}>
              Refresh
            </button>
          </div>
        </div>

        {activeSection === "overview" && (
          <>
            {dashboard && (
              <div className="admin-stats">
                <article><span>RESERVATIONS</span><strong>{dashboard.stats.totalBookings}</strong></article>
                <article><span>GUESTS BOOKED</span><strong>{dashboard.stats.totalGuests}</strong></article>
                <article><span>TICKETS CHECKED IN</span><strong>{dashboard.stats.checkedInBookings}</strong></article>
                <article><span>GUESTS ARRIVED</span><strong>{dashboard.stats.checkedInGuests}</strong></article>
              </div>
            )}
            <div className="admin-overview-grid">
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> GUEST MANAGEMENT</p>
                <h2>Reservations</h2>
                <p>{dashboard?.stats.totalBookings ?? 0} bookings - {dashboard?.stats.totalGuests ?? 0} guests</p>
                <button className="table-action" type="button" onClick={() => navigateSection("reservations")}>
                  Open guest list <span aria-hidden="true">-&gt;</span>
                </button>
              </article>
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> ARRIVAL RECORDS</p>
                <h2>Check-ins</h2>
                <p>{dashboard?.stats.checkedInBookings ?? 0} tickets - {dashboard?.stats.checkedInGuests ?? 0} guests checked in</p>
                <button className="table-action" type="button" onClick={() => navigateSection("check-ins")}>
                  View check-in records <span aria-hidden="true">-&gt;</span>
                </button>
              </article>
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> EVENT STAFF</p>
                <h2>Host access</h2>
                <p>{codes.filter((code) => !code.revokedAt).length} active access codes</p>
                <button className="table-action" type="button" onClick={() => navigateSection("host-access")}>
                  Manage host codes <span aria-hidden="true">-&gt;</span>
                </button>
              </article>
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> GUEST INVITATIONS</p>
                <h2>Invitation codes</h2>
                <p>{invitationCodes.filter((code) => !code.revokedAt && !code.redeemedAt).length} available codes</p>
                <button className="table-action" type="button" onClick={() => navigateSection("invitations")}>
                  Generate invitations <span aria-hidden="true">-&gt;</span>
                </button>
              </article>
            </div>
          </>
        )}

        {activeSection === "host-access" && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p className="eyebrow"><span /> STAFF ACCESS</p>
                <h2>Host access codes</h2>
                <p>Multiple hosts can share the same table or table range. Each host code grants access only to its assigned tables.</p>
              </div>
            </div>
            <form className="admin-code-form" onSubmit={generateCode}>
              <div>
                <label htmlFor="host-label">Host or team name</label>
                <input
                  id="host-label"
                  value={codeLabel}
                  onChange={(event) => setCodeLabel(event.target.value)}
                  placeholder="e.g. Welcome desk"
                  maxLength={60}
                  required
                />
              </div>
              <div>
                <label htmlFor="host-table-range-start">Table range start</label>
                <input
                  id="host-table-range-start"
                  type="number"
                  min="1"
                  max="15"
                  step="1"
                  value={hostTableRangeStart}
                  onChange={(event) => setHostTableRangeStart(event.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="host-table-range-end">Table range end</label>
                <input
                  id="host-table-range-end"
                  type="number"
                  min="1"
                  max="15"
                  step="1"
                  value={hostTableRangeEnd}
                  onChange={(event) => setHostTableRangeEnd(event.target.value)}
                  required
                />
              </div>
              <button className="button button-gold" type="submit" disabled={busy}>Generate host code <span aria-hidden="true">-&gt;</span></button>
            </form>
            {newCode && (
              <div className="generated-code">
                <div><strong>Copy this code now</strong><span>You can reveal it again later from the host access code table.</span></div>
                <code>{newCode}</code>
                <button className="button button-outline" type="button" onClick={() => void copyCode()}>Copy code</button>
              </div>
            )}
            {codes.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>HOST / TEAM</th><th>TABLE RANGE</th><th>CREATED</th><th>ACCESS CODE</th><th>STATUS</th><th /></tr></thead>
                  <tbody>
                    {codes.map((code) => (
                      <tr key={code.id}>
                        <td>{code.label}</td>
                        <td>{formatTableRange(code.tableRangeStart, code.tableRangeEnd)}</td>
                        <td>{formatDate(code.createdAt)}</td>
                        <td>
                          {code.revokedAt ? "-" : revealedCodes[code.id] ? (
                            <div className="saved-code-cell">
                              <code>{revealedCodes[code.id]}</code>
                              <button className="table-action" type="button" onClick={() => void copySavedCode(code.id)}>Copy</button>
                              <button className="table-action" type="button" onClick={() => void toggleSavedCode(code.id)}>Hide</button>
                            </div>
                          ) : (
                            <button className="table-action" type="button" onClick={() => void toggleSavedCode(code.id)} disabled={busy}>Reveal code</button>
                          )}
                        </td>
                        <td><span className={`admin-status ${code.revokedAt ? "revoked" : "active"}`}>{code.revokedAt ? "Revoked" : "Active"}</span></td>
                        <td>{!code.revokedAt && <button className="table-action" type="button" onClick={() => void revokeCode(code.id)} disabled={busy}>Revoke</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">No host access codes created yet.</p>}
          </section>
        )}

        {activeSection === "invitations" && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p className="eyebrow"><span /> GUEST INVITATIONS</p>
                <h2>Generate invitation codes</h2>
                <p>Generate 1-100 five-character codes per batch. Each code covers one registration and can be shared by its holder.</p>
              </div>
            </div>
            <div className="admin-actions invitation-create-trigger">
              <button
                className="button button-gold"
                type="button"
                onClick={() => setShowInvitationModal(true)}
                disabled={busy}
              >
                Generate guest invitation codes <span aria-hidden="true">-&gt;</span>
              </button>
            </div>

            {generatedInvitationCodes.length > 0 && (
              <div className="invitation-generated">
                <div className="invitation-generated-heading">
                  <div>
                    <strong>{generatedInvitationCodes.length} codes created for {generatedInvitationCodes[0]?.assignedTo}</strong>
                    <span>Copy and share the codes. Each one can be redeemed once.</span>
                  </div>
                  <button className="button button-outline" type="button" onClick={() => void copyGeneratedInvitationCodes()}>
                    Copy all codes
                  </button>
                </div>
                <div className="invitation-code-list">
                  {generatedInvitationCodes.map((invitation) => (
                    <div key={invitation.id}>
                      <code>{invitation.code}</code>
                      <span>{invitation.ticketType === "couple" ? "Couple" : "Single"}</span>
                      <span>{invitation.allocationType === "vip" ? "VIP" : "Regular"}</span>
                      <span>{invitation.tableNumber ? `Table ${String(invitation.tableNumber).padStart(2, "0")}` : "Auto"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="admin-panel-heading invitation-table-heading">
              <div>
                <h2>Invitation allocations</h2>
                <p>One row per code holder. Open an allocation to view and copy available codes.</p>
              </div>
            </div>
            {groupedInvitationCodes.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>CODE HOLDER</th><th>TICKETS</th><th>TYPES</th><th>ALLOCATION</th><th>TABLE</th><th>STATUS</th><th>LAST ISSUED</th><th /></tr></thead>
                  <tbody>
                    {groupedInvitationCodes.map((group) => (
                      <tr key={group.assignedTo}>
                        <td>{group.assignedTo}</td>
                        <td>{group.codes.length}</td>
                        <td>{group.ticketSummary}</td>
                        <td>{group.allocationSummary}</td>
                        <td>{group.tableSummary}</td>
                        <td>
                          <span className="admin-status active">{group.availableCount} available</span>
                          <br />
                          <span className="admin-status pending">{group.redeemedCount} redeemed</span>
                          {group.revokedCount > 0 && (
                            <>
                              <br />
                              <span className="admin-status revoked">{group.revokedCount} revoked</span>
                            </>
                          )}
                        </td>
                        <td>{formatDate(group.latestCreatedAt)}</td>
                        <td>
                          <button
                            className="table-action"
                            type="button"
                            onClick={() => void viewAllocatedTickets(group.assignedTo)}
                          >
                            View allocated tickets
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">No invitation codes created yet.</p>}
          </section>
        )}

        {activeSection === "tables" && (
          <section className="admin-panel">
            <div className="admin-panel-heading invitation-table-heading">
              <div>
                <p className="eyebrow"><span /> TABLE MANAGEMENT</p>
                <h2>Table availability</h2>
                <p>Check all tables to see occupied seats and seats left.</p>
              </div>
            </div>
            {tableStatus.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>TABLE</th><th>ALLOCATION</th><th>OCCUPIED</th><th>LEFT</th><th>CAPACITY</th><th>ACTION</th></tr></thead>
                  <tbody>
                    {tableStatus.map((table) => (
                      <tr key={table.tableNumber}>
                        <td>{String(table.tableNumber).padStart(2, "0")}</td>
                        <td>{table.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>{table.used}</td>
                        <td>{table.left}</td>
                        <td>{table.capacity}</td>
                        <td>
                          <button
                            className="table-action"
                            type="button"
                            onClick={() => viewTableGuests(table.tableNumber)}
                          >
                            View guests
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-empty">Table availability has not loaded yet.</p>
            )}
          </section>
        )}
        {activeSection === "seating" && (
          <section className="admin-panel">
            <div className="admin-panel-heading invitation-table-heading">
              <div>
                <p className="eyebrow"><span /> SEATING</p>
                <h2>Guest seats</h2>
                <p>Change a booking&apos;s table or seats. Moving to a VIP or regular table also changes the booking&apos;s allocation. A booking&apos;s guests always sit at one table.</p>
              </div>
              <div className="admin-actions">
                <input
                  className="admin-search"
                  type="search"
                  placeholder="Search guest, host, phone, or seat"
                  value={seatingSearch}
                  onChange={(event) => setSeatingSearch(event.target.value)}
                />
                <button className="button button-outline" type="button" onClick={() => void refreshSeating()} disabled={busy}>
                  Refresh seats
                </button>
              </div>
            </div>
            {seatingBookings.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>GUESTS</th><th>HOST</th><th>ALLOCATION</th><th>TABLE</th><th>SEATS</th><th>CHECK-IN</th><th>ACTION</th></tr></thead>
                  <tbody>
                    {seatingBookings
                      .filter((booking) => {
                        const query = seatingSearch.trim().toLowerCase();
                        if (!query) return true;
                        return [booking.guests.join(" "), booking.invitationHolder, booking.phone, booking.seatAssignments.join(" ")]
                          .join(" ")
                          .toLowerCase()
                          .includes(query);
                      })
                      .map((booking) => {
                        const isEditing = editingSeatBookingId === booking.id;
                        const tableOptions = isEditing ? seatTableOptionsFor(booking) : [];
                        return (
                          <Fragment key={booking.id}>
                            <tr>
                              <td>{booking.guests.join(", ")}</td>
                              <td>{booking.invitationHolder}</td>
                              <td>{booking.allocationType === "vip" ? "VIP" : "Regular"}</td>
                              <td>{booking.tableNumber ? String(booking.tableNumber).padStart(2, "0") : "-"}</td>
                              <td>{booking.seatAssignments.join(", ") || "-"}</td>
                              <td>{booking.checkedInAt ? "Checked in" : "Not yet"}</td>
                              <td>
                                <button
                                  className="table-action"
                                  type="button"
                                  onClick={() => (isEditing ? cancelEditingSeats() : startEditingSeats(booking))}
                                  disabled={busy}
                                >
                                  {isEditing ? "Close" : "Change seats"}
                                </button>
                              </td>
                            </tr>
                            {isEditing && (
                              <tr>
                                <td colSpan={7}>
                                  <div className="admin-code-form">
                                    <div>
                                      <label htmlFor={`seat-table-${booking.id}`}>Table</label>
                                      <select
                                        id={`seat-table-${booking.id}`}
                                        value={seatDraft.tableNumber}
                                        onChange={(event) => changeSeatDraftTable(booking, Number(event.target.value))}
                                      >
                                        {tableOptions.map((table) => (
                                          <option key={table.tableNumber} value={table.tableNumber}>
                                            Table {String(table.tableNumber).padStart(2, "0")} · {table.allocationType === "vip" ? "VIP" : "Regular"}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    {booking.guests.map((guest, guestIndex) => (
                                      <div key={`${booking.id}-${guestIndex}`}>
                                        <label htmlFor={`seat-${booking.id}-${guestIndex}`}>{guest}</label>
                                        <select
                                          id={`seat-${booking.id}-${guestIndex}`}
                                          value={seatDraft.seats[guestIndex] ?? ""}
                                          onChange={(event) => changeSeatDraftSeat(guestIndex, event.target.value)}
                                        >
                                          <option value="">Select seat</option>
                                          {guestSeatOptionsFor(booking, guestIndex).map((seat) => (
                                            <option key={seat} value={seat}>{seat}</option>
                                          ))}
                                        </select>
                                      </div>
                                    ))}
                                    <div>
                                      <button
                                        className="button button-gold"
                                        type="button"
                                        onClick={() => void saveSeats(booking)}
                                        disabled={busy || seatDraft.seats.some((seat) => !seat)}
                                      >
                                        Save seats
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-empty">No bookings with seat data yet.</p>
            )}
          </section>
        )}
        {activeSection === "reservations" && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p className="eyebrow"><span /> GUEST LIST</p>
                <h2>Reservations</h2>
              </div>
              <div className="admin-actions">
                <a className="button button-outline" href="/api/admin/reservations/export" download>
                  Export Excel
                </a>
                <input
                  className="admin-search"
                  aria-label="Search reservations"
                  placeholder="Search names, code holder, or phone"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>
            {visibleBookings.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>GUESTS</th><th>CODE HOLDER</th><th>PHONE</th><th>TICKET</th><th>ALLOCATION</th><th>TABLE</th><th>SEATS</th><th>CHECK-IN</th></tr></thead>
                  <tbody>
                    {visibleBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.attendees.map((attendee) => attendee.name).join(" & ") || "-"}</td>
                        <td>{booking.invitationHolder || "-"}</td>
                        <td>{booking.phone || "-"}</td>
                        <td>{booking.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{booking.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>{booking.tableNumber === null ? "-" : String(booking.tableNumber).padStart(2, "0")}</td>
                        <td>{booking.seatAssignments.join(", ") || "-"}</td>
                        <td><span className={`admin-status ${booking.checkedInAt ? "active" : "pending"}`}>{booking.checkedInAt ? formatDate(booking.checkedInAt) : "Not checked in"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">{search ? "No reservations match that search." : "No reservations yet."}</p>}
          </section>
        )}
        {activeSection === "check-ins" && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p className="eyebrow"><span /> ARRIVAL RECORDS</p>
                <h2>Checked-in guests</h2>
                <p>Each record is saved when a host confirms a ticket check-in.</p>
              </div>
              <input
                className="admin-search"
                aria-label="Search check-in records"
                placeholder="Search guest, table, or code holder"
                value={checkInSearch}
                onChange={(event) => setCheckInSearch(event.target.value)}
              />
            </div>
            {visibleCheckIns.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>GUESTS</th><th>CODE HOLDER</th><th>PHONE</th><th>TICKET</th><th>ALLOCATION</th><th>TABLE</th><th>SEATS</th><th>CHECKED IN AT</th></tr></thead>
                  <tbody>
                    {visibleCheckIns.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.attendees.map((attendee) => attendee.name).join(" & ") || "-"}</td>
                        <td>{booking.invitationHolder || "-"}</td>
                        <td>{booking.phone || "-"}</td>
                        <td>{booking.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{booking.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>{booking.tableNumber === null ? "-" : String(booking.tableNumber).padStart(2, "0")}</td>
                        <td>{booking.seatAssignments.join(", ") || "-"}</td>
                        <td>{formatDate(booking.checkedInAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-empty">
                {checkInSearch ? "No check-in records match that search." : "No guests have checked in yet."}
              </p>
            )}
          </section>
        )}
        {message && <p className="admin-message" role="status">{message}</p>}
      </section>
      {showInvitationModal && (
        <div className="invitation-modal-backdrop">
          <section
            className="invitation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="generate-invitations-title"
          >
            <div className="invitation-modal-header">
              <div>
                <p className="eyebrow"><span /> GUEST INVITATIONS</p>
                <h2 id="generate-invitations-title">Generate invitation codes</h2>
                <p>Fill the details below to generate invitation codes for a selected holder and table allocation.</p>
              </div>
              <button
                className="invitation-modal-close"
                type="button"
                onClick={() => setShowInvitationModal(false)}
                aria-label="Close invitation generator"
              >
                X
              </button>
            </div>

            <form className="admin-code-form invitation-code-form invitation-modal-form" onSubmit={generateInvitationCodes}>
              <div className="invitation-holder-field">
                <label htmlFor="invitation-holder">Assigned code holder</label>
                <input
                  id="invitation-holder"
                  value={invitationHolder}
                  onChange={(event) => setInvitationHolder(event.target.value)}
                  placeholder="e.g. Pastor Daniel"
                  maxLength={60}
                  required
                />
                <small>The attendee is not tied to this name; the holder may share the codes.</small>
              </div>
              <div className="invitation-counts">
                <div>
                  <label htmlFor="single-count">Single codes</label>
                  <input
                    id="single-count"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={singleCount}
                    onChange={(event) => setSingleCount(event.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="couple-count">Couple codes</label>
                  <input
                    id="couple-count"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={coupleCount}
                    onChange={(event) => setCoupleCount(event.target.value)}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="allocation-type">Guest allocation</label>
                <select
                  id="allocation-type"
                  value={allocationTypeSelection}
                  onChange={(event) => {
                    const nextType = event.target.value === "vip" ? "vip" : "regular";
                    setAllocationTypeSelection(nextType);
                    setSelectedTableNumbers([]);
                  }}
                >
                  <option value="regular">Regular</option>
                  <option value="vip">VIP</option>
                </select>
              </div>
              <div>
                <label htmlFor="table-auto-assignment">
                  <input
                    id="table-auto-assignment"
                    type="checkbox"
                    checked={useAutomaticTableAssignment}
                    onChange={(event) => setUseAutomaticTableAssignment(event.target.checked)}
                  />
                  Automatic table assignment
                </label>
                <small>
                  Keep this checked to let the system assign tables automatically.
                </small>
              </div>
              <div>
                <p className="admin-label">Pick one or more tables</p>
                <div className="invitation-table-grid">
                  {allocationTableOptions.map((table) => {
                    const checked = selectedTableNumbers.includes(table.tableNumber);
                    return (
                      <label key={table.tableNumber} className="invitation-table-option">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={useAutomaticTableAssignment || table.left <= 0}
                          onChange={() => toggleSelectedTableNumber(table.tableNumber)}
                        />
                        <span>
                          {`Table ${String(table.tableNumber).padStart(2, "0")} - ${table.left} left`}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <small>
                  Selected tables: {selectedTableNumbers.length > 0
                    ? selectedTableNumbers
                      .slice()
                      .sort((left, right) => left - right)
                      .map((tableNumber) => String(tableNumber).padStart(2, "0"))
                      .join(", ")
                    : "none"}
                </small>
              </div>
              <div>
                <small>
                  If multiple tables are selected, generated codes are distributed across them.
                </small>
              </div>
              <div className="invitation-modal-actions">
                <button
                  className="button button-outline"
                  type="button"
                  onClick={() => setShowInvitationModal(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="button button-gold" type="submit" disabled={busy}>
                  Generate invitation codes <span aria-hidden="true">-&gt;</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {selectedInvitationHolder !== null && (
        <div className="invitation-modal-backdrop">
          <section
            className="invitation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="allocated-tickets-title"
          >
            <div className="invitation-modal-header">
              <div>
                <p className="eyebrow"><span /> ALLOCATED TICKETS</p>
                <h2 id="allocated-tickets-title">Tickets for {selectedInvitationHolder}</h2>
                <p>Revoked codes are removed from this table and counted below.</p>
              </div>
              <button
                className="invitation-modal-close"
                type="button"
                onClick={closeAllocatedTickets}
                aria-label="Close allocated tickets"
              >
                X
              </button>
            </div>

            {loadingAllocatedCodes ? (
              <p className="admin-empty">Loading allocated tickets...</p>
            ) : !showRevokedTickets && visibleAllocatedInvitationCodes.length > 0 ? (
              <div className="admin-table-wrap invitation-modal-table">
                <table className="admin-table">
                  <thead><tr><th>CODE</th><th>TICKET TYPE</th><th>ALLOCATION</th><th>TABLE</th><th>STATUS</th><th /></tr></thead>
                  <tbody>
                    {visibleAllocatedInvitationCodes.map((invitation) => (
                      <tr key={invitation.id}>
                        <td><code>{invitation.code ?? "-"}</code></td>
                        <td>{invitation.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{invitation.allocationType === "vip" ? "VIP" : "Regular"}</td>
                         <td>{invitation.tableNumber ? String(invitation.tableNumber).padStart(2, "0") : "Auto"}</td>
                        <td>
                          <span className={`admin-status ${invitation.revokedAt ? "revoked" : invitation.redeemedAt ? "pending" : "active"}`}>
                            {invitation.revokedAt
                              ? "Revoked"
                              : invitation.redeemedAt
                                ? `Redeemed ${formatDate(invitation.redeemedAt)}`
                                : "Available"}
                          </span>
                        </td>
                        <td>
                          {!invitation.revokedAt && !invitation.redeemedAt && (
                            <button
                              className="table-action"
                              type="button"
                              onClick={() => setInvitationCodeToRevoke(invitation)}
                              disabled={busy}
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !showRevokedTickets ? (
              <p className="admin-empty">No tickets were found for this code holder.</p>
            ) : revokedAllocatedInvitationCodes.length === 0 ? (
              <p className="admin-empty">No revoked tickets were found for this code holder.</p>
            ) : null}

            {!showRevokedTickets && revokedAllocatedInvitationCount > 0 && (
              <p className="admin-empty">{revokedAllocatedInvitationCount} revoked code(s) moved to history.</p>
            )}

            {showRevokedTickets && revokedAllocatedInvitationCodes.length > 0 && (
              <div className="admin-table-wrap invitation-modal-table">
                <table className="admin-table">
                  <thead><tr><th>CODE</th><th>TICKET TYPE</th><th>ALLOCATION</th><th>TABLE</th><th>STATUS</th></tr></thead>
                  <tbody>
                    {revokedAllocatedInvitationCodes.map((invitation) => (
                      <tr key={invitation.id}>
                        <td><code>{invitation.code ?? "-"}</code></td>
                        <td>{invitation.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{invitation.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>{invitation.tableNumber ? String(invitation.tableNumber).padStart(2, "0") : "Auto"}</td>
                        <td>
                          <span className="admin-status revoked">
                            {invitation.revokedAt ? `Revoked ${formatDate(invitation.revokedAt)}` : "Revoked"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {allocatedCodesError && <p className="admin-message" role="alert">{allocatedCodesError}</p>}
            <div className="invitation-modal-actions">
              <button className="button button-outline" type="button" onClick={closeAllocatedTickets}>
                Close
              </button>
              {revokedAllocatedInvitationCount > 0 && (
                <button
                  className="button button-outline"
                  type="button"
                  onClick={() => setShowRevokedTickets((current) => !current)}
                >
                  {showRevokedTickets ? "Hide revoked tickets" : `View revoked tickets (${revokedAllocatedInvitationCount})`}
                </button>
              )}
              <button
                className="button button-gold"
                type="button"
                onClick={() => void copyAllocatedTickets()}
                disabled={
                  showRevokedTickets ||
                  loadingAllocatedCodes ||
                  !visibleAllocatedInvitationCodes.some(
                    (invitation) => invitation.code && !invitation.revokedAt && !invitation.redeemedAt,
                  )
                }
              >
                Copy available codes
              </button>
            </div>
          </section>
        </div>
      )}

      {selectedTableNumberForGuests !== null && (
        <div className="invitation-modal-backdrop">
          <section
            className="invitation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="table-guests-title"
          >
            <div className="invitation-modal-header">
              <div>
                <p className="eyebrow"><span /> TABLE DETAILS</p>
                <h2 id="table-guests-title">
                  Table {String(selectedTableNumberForGuests).padStart(2, "0")} guests
                </h2>
                <p>
                  Names and card holder information for everyone assigned to this table.
                </p>
              </div>
              <button
                className="invitation-modal-close"
                type="button"
                onClick={closeTableGuests}
                aria-label="Close table guests"
              >
                X
              </button>
            </div>

            {selectedTableBookings.length > 0 ? (
              <div className="admin-table-wrap invitation-modal-table">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>GUESTS</th>
                      <th>CARD HOLDER</th>
                      <th>PHONE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedTableBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.attendees.map((attendee) => attendee.name).join(" & ") || "-"}</td>
                        <td>{booking.invitationHolder || "-"}</td>
                        <td>{booking.phone || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-empty">No guests are currently assigned to this table.</p>
            )}

            <div className="invitation-modal-actions">
              <button className="button button-outline" type="button" onClick={closeTableGuests}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {invitationCodeToRevoke !== null && (
        <div className="invitation-modal-backdrop">
          <section
            className="invitation-modal invitation-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-invitation-title"
          >
            <div className="invitation-modal-header">
              <div>
                <p className="eyebrow"><span /> CONFIRM REVOCATION</p>
                <h2 id="revoke-invitation-title">Revoke invitation code?</h2>
                <p>
                  This code will be removed from available tickets and cannot be used again.
                </p>
              </div>
              <button
                className="invitation-modal-close"
                type="button"
                onClick={() => setInvitationCodeToRevoke(null)}
                aria-label="Close revoke confirmation"
                disabled={busy}
              >
                X
              </button>
            </div>
            <div className="invitation-confirm-details">
              <p><strong>Code:</strong> {invitationCodeToRevoke.code ?? "-"}</p>
              <p><strong>Type:</strong> {invitationCodeToRevoke.ticketType === "couple" ? "Couple" : "Single"}</p>
              <p><strong>Table:</strong> {invitationCodeToRevoke.tableNumber ? String(invitationCodeToRevoke.tableNumber).padStart(2, "0") : "Auto"}</p>
            </div>
            <div className="invitation-modal-actions">
              <button
                className="button button-outline"
                type="button"
                onClick={() => setInvitationCodeToRevoke(null)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                className="button button-gold"
                type="button"
                onClick={() => void confirmRevokeInvitationCode()}
                disabled={busy}
              >
                Confirm revoke
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}













