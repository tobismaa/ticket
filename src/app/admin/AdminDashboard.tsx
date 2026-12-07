"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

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
  createdAt: string;
  revokedAt: string | null;
};

type InvitationCode = {
  id: string;
  assignedTo: string;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  createdAt: string;
  redeemedAt: string | null;
  bookingId: string | null;
  revokedAt: string | null;
};

type GeneratedInvitationCode = InvitationCode & { code: string };

type ApiError = { error?: string };

async function responseError<T>(response: Response, fallback: string): Promise<T> {
  const result = (await response.json()) as T & ApiError;
  if (!response.ok) throw new Error(result.error ?? fallback);
  return result;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function AdminDashboard() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [codes, setCodes] = useState<HostCode[]>([]);
  const [invitationCodes, setInvitationCodes] = useState<InvitationCode[]>([]);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, string>>({});
  const [revealedInvitationCodes, setRevealedInvitationCodes] = useState<Record<string, string>>({});
  const [codeLabel, setCodeLabel] = useState("");
  const [newCode, setNewCode] = useState("");
  const [invitationHolder, setInvitationHolder] = useState("");
  const [singleCount, setSingleCount] = useState("0");
  const [coupleCount, setCoupleCount] = useState("0");
  const [allocationType, setAllocationType] = useState<"vip" | "regular">("regular");
  const [generatedInvitationCodes, setGeneratedInvitationCodes] = useState<GeneratedInvitationCode[]>([]);
  const [search, setSearch] = useState("");
  const [activeSection, setActiveSection] = useState<"overview" | "reservations" | "host-access" | "invitations">("overview");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadDashboard() {
    const [summaryResponse, codesResponse, invitationCodesResponse] = await Promise.all([
      fetch("/api/admin/summary"),
      fetch("/api/admin/host-codes"),
      fetch("/api/admin/invitation-codes"),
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
    setDashboard(summary);
    setCodes(codeResult.codes);
    setInvitationCodes(invitationCodeResult.codes);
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
    setBusy(true);
    setMessage("");
    setNewCode("");
    try {
      const response = await fetch("/api/admin/host-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: codeLabel }),
      });
      const result = await responseError<{ accessCode: string }>(
        response,
        "Host access code could not be created.",
      );
      setNewCode(result.accessCode);
      setCodeLabel("");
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
          allocationType,
        }),
      });
      const result = await responseError<{ codes: GeneratedInvitationCode[] }>(
        response,
        "Invitation codes could not be created.",
      );
      setGeneratedInvitationCodes(result.codes);
      setSingleCount("0");
      setCoupleCount("0");
      setAllocationType("regular");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation codes could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyGeneratedInvitationCodes() {
    const content = generatedInvitationCodes
      .map((invitation) => `${invitation.code} - ${invitation.ticketType} - ${invitation.allocationType}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(content);
      setMessage("Generated invitation codes copied.");
    } catch (error) {
      console.error("Could not copy the invitation codes.", error);
      setMessage("Could not copy the codes automatically. Select and copy them manually.");
    }
  }

  async function toggleInvitationCode(id: string) {
    if (revealedInvitationCodes[id]) {
      setRevealedInvitationCodes((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/invitation-codes/${encodeURIComponent(id)}`);
      const result = await responseError<{ code: string }>(
        response,
        "Invitation code could not be revealed.",
      );
      setRevealedInvitationCodes((current) => ({ ...current, [id]: result.code }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation code could not be revealed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyInvitationCode(id: string) {
    const code = revealedInvitationCodes[id];
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Invitation code copied.");
    } catch (error) {
      console.error("Could not copy the invitation code.", error);
      setMessage("Could not copy the code automatically. Reveal it and copy it manually.");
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
      setRevealedInvitationCodes((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation code could not be revoked.");
    } finally {
      setBusy(false);
    }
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
      setRevealedInvitationCodes({});
      setNewCode("");
      setGeneratedInvitationCodes([]);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Admin access could not be closed.");
    } finally {
      setBusy(false);
    }
  }

  function navigateSection(section: "overview" | "reservations" | "host-access" | "invitations") {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
              {authorized === null ? "Checking access…" : busy ? "Opening…" : "Open admin area"}
              <span aria-hidden="true">↗</span>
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
            className={activeSection === "host-access" ? "active" : ""}
            aria-pressed={activeSection === "host-access"}
            onClick={() => navigateSection("host-access")}
          >
            <span>03</span>Host access
          </button>
          <button
            type="button"
            className={activeSection === "invitations" ? "active" : ""}
            aria-pressed={activeSection === "invitations"}
            onClick={() => navigateSection("invitations")}
          >
            <span>04</span>Invitations
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <span className="admin-sidebar-date">SATURDAY · DECEMBER 26, 2026</span>
          <a href="/host">Host check-in <span aria-hidden="true">↗</span></a>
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
                  activeSection === "host-access" ? <>Host <em>access.</em></> :
                    <>Invitation <em>codes.</em></>}
            </h1>
            <p>
              {activeSection === "overview"
                ? "A quick view of bookings, arrivals, and event staff."
                : activeSection === "reservations"
                  ? "Search guest bookings, table assignments, and check-in status."
                  : activeSection === "host-access"
                    ? "Create and manage the codes used by event staff."
                    : "Generate single-use guest invitation codes and track redemptions."}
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
                <p>{dashboard?.stats.totalBookings ?? 0} bookings · {dashboard?.stats.totalGuests ?? 0} guests</p>
                <button className="table-action" type="button" onClick={() => navigateSection("reservations")}>
                  Open guest list <span aria-hidden="true">↗</span>
                </button>
              </article>
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> EVENT STAFF</p>
                <h2>Host access</h2>
                <p>{codes.filter((code) => !code.revokedAt).length} active access codes</p>
                <button className="table-action" type="button" onClick={() => navigateSection("host-access")}>
                  Manage host codes <span aria-hidden="true">↗</span>
                </button>
              </article>
              <article className="admin-overview-card">
                <p className="eyebrow"><span /> GUEST INVITATIONS</p>
                <h2>Invitation codes</h2>
                <p>{invitationCodes.filter((code) => !code.revokedAt && !code.redeemedAt).length} available codes</p>
                <button className="table-action" type="button" onClick={() => navigateSection("invitations")}>
                  Generate invitations <span aria-hidden="true">↗</span>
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
                <p>Codes stay active until you revoke them. Reveal an active code whenever you need to share it again.</p>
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
              <button className="button button-gold" type="submit" disabled={busy}>Generate host code <span aria-hidden="true">↗</span></button>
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
                  <thead><tr><th>HOST / TEAM</th><th>CREATED</th><th>ACCESS CODE</th><th>STATUS</th><th /></tr></thead>
                  <tbody>
                    {codes.map((code) => (
                      <tr key={code.id}>
                        <td>{code.label}</td>
                        <td>{formatDate(code.createdAt)}</td>
                        <td>
                          {code.revokedAt ? "—" : revealedCodes[code.id] ? (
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
                <p>Generate 1–100 five-character codes per batch. Each code covers one registration and can be shared by its holder.</p>
              </div>
            </div>
            <form className="admin-code-form invitation-code-form" onSubmit={generateInvitationCodes}>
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
                  value={allocationType}
                  onChange={(event) =>
                    setAllocationType(event.target.value === "vip" ? "vip" : "regular")
                  }
                >
                  <option value="regular">Regular · Tables 4–15</option>
                  <option value="vip">VIP · Tables 1–3</option>
                </select>
              </div>
              <button className="button button-gold" type="submit" disabled={busy}>
                Generate invitation codes <span aria-hidden="true">↗</span>
              </button>
            </form>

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
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="admin-panel-heading invitation-table-heading">
              <div>
                <h2>All invitation codes</h2>
                <p>Reveal available codes. Only unredeemed codes can be revoked.</p>
              </div>
            </div>
            {invitationCodes.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>CODE HOLDER</th><th>TYPE</th><th>ALLOCATION</th><th>INVITATION CODE</th><th>CREATED</th><th>STATUS</th><th /></tr></thead>
                  <tbody>
                    {invitationCodes.map((invitation) => (
                      <tr key={invitation.id}>
                        <td>{invitation.assignedTo}</td>
                        <td>{invitation.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{invitation.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>
                          {invitation.revokedAt || invitation.redeemedAt ? "—" : revealedInvitationCodes[invitation.id] ? (
                            <div className="saved-code-cell">
                              <code>{revealedInvitationCodes[invitation.id]}</code>
                              <button className="table-action" type="button" onClick={() => void copyInvitationCode(invitation.id)}>Copy</button>
                              <button className="table-action" type="button" onClick={() => void toggleInvitationCode(invitation.id)}>Hide</button>
                            </div>
                          ) : (
                            <button className="table-action" type="button" onClick={() => void toggleInvitationCode(invitation.id)} disabled={busy}>Reveal code</button>
                          )}
                        </td>
                        <td>{formatDate(invitation.createdAt)}</td>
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
                            <button className="table-action" type="button" onClick={() => void revokeInvitationCode(invitation.id)} disabled={busy}>Revoke</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">No invitation codes created yet.</p>}
          </section>
        )}

        {activeSection === "reservations" && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p className="eyebrow"><span /> GUEST LIST</p>
                <h2>Reservations</h2>
              </div>
              <input
                className="admin-search"
                aria-label="Search reservations"
                placeholder="Search names, code holder, or phone"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {visibleBookings.length > 0 ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>GUESTS</th><th>CODE HOLDER</th><th>PHONE</th><th>TICKET</th><th>ALLOCATION</th><th>TABLE</th><th>SEATS</th><th>CHECK-IN</th></tr></thead>
                  <tbody>
                    {visibleBookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.attendees.map((attendee) => attendee.name).join(" & ") || "—"}</td>
                        <td>{booking.invitationHolder || "—"}</td>
                        <td>{booking.phone || "—"}</td>
                        <td>{booking.ticketType === "couple" ? "Couple" : "Single"}</td>
                        <td>{booking.allocationType === "vip" ? "VIP" : "Regular"}</td>
                        <td>{booking.tableNumber === null ? "—" : String(booking.tableNumber).padStart(2, "0")}</td>
                        <td>{booking.seatAssignments.join(", ") || "—"}</td>
                        <td><span className={`admin-status ${booking.checkedInAt ? "active" : "pending"}`}>{booking.checkedInAt ? formatDate(booking.checkedInAt) : "Not checked in"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="admin-empty">{search ? "No reservations match that search." : "No reservations yet."}</p>}
          </section>
        )}
        {message && <p className="admin-message" role="status">{message}</p>}
      </section>
    </div>
  );
}
