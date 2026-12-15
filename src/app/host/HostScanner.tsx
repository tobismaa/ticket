"use client";

import { useEffect, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";

type ScannedBooking = {
  ticketCode: string;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  tableNumber: number;
  seatAssignments: string[];
  checkedInAt: string | null;
  attendees: Array<{ name: string }>;
  alreadyCheckedIn?: boolean;
};

type CheckedInBooking = {
  id: string;
  attendees: Array<{ name: string }>;
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  tableNumber: number | null;
  seatAssignments: string[];
  checkedInAt: string | null;
};

type BookingSuggestion = {
  ticketCode: string;
  phone: string;
  tableNumber: number | null;
  checkedInAt: string | null;
  attendees: Array<{ name: string }>;
};

function formatAssignedTables(tableRangeStart: number | null, tableRangeEnd: number | null) {
  if (tableRangeStart === null || tableRangeEnd === null) {
    return "All tables";
  }
  if (tableRangeStart === tableRangeEnd) {
    return `Table ${String(tableRangeStart).padStart(2, "0")}`;
  }
  return `Tables ${String(tableRangeStart).padStart(2, "0")}-${String(tableRangeEnd).padStart(2, "0")}`;
}

export default function HostScanner() {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanHandledRef = useRef(false);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [hostLabel, setHostLabel] = useState("");
  const [tableRangeStart, setTableRangeStart] = useState<number | null>(null);
  const [tableRangeEnd, setTableRangeEnd] = useState<number | null>(null);
  const [checkedIn, setCheckedIn] = useState<CheckedInBooking[]>([]);
  const [listSearch, setListSearch] = useState("");
  const [activeView, setActiveView] = useState<"scan" | "list">("scan");
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerPaused, setScannerPaused] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [lookupSuggestions, setLookupSuggestions] = useState<BookingSuggestion[]>([]);
  const [booking, setBooking] = useState<ScannedBooking | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadCheckedIn() {
    const response = await fetch("/api/host/check-ins");
    const result = (await response.json()) as {
      hostLabel?: string;
      tableRangeStart?: number | null;
      tableRangeEnd?: number | null;
      checkedIn?: CheckedInBooking[];
      error?: string;
    };
    if (!response.ok) throw new Error(result.error ?? "The checked-in list could not be loaded.");
    setHostLabel(result.hostLabel ?? "");
    setTableRangeStart(typeof result.tableRangeStart === "number" ? result.tableRangeStart : null);
    setTableRangeEnd(typeof result.tableRangeEnd === "number" ? result.tableRangeEnd : null);
    setCheckedIn(result.checkedIn ?? []);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/host/session")
      .then(async (response) => {
        const result = (await response.json()) as {
          authorized?: boolean;
          label?: string;
          tableRangeStart?: number | null;
          tableRangeEnd?: number | null;
          error?: string;
        };
        if (response.status === 401) {
          if (active) setAuthorized(false);
          return;
        }
        if (!response.ok) throw new Error(result.error ?? "Host access could not be checked.");
        if (!active) return;
        setAuthorized(Boolean(result.authorized));
        setHostLabel(result.label ?? "");
        setTableRangeStart(typeof result.tableRangeStart === "number" ? result.tableRangeStart : null);
        setTableRangeEnd(typeof result.tableRangeEnd === "number" ? result.tableRangeEnd : null);
        if (result.authorized) await loadCheckedIn();
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAuthorized(false);
        setMessage(error instanceof Error ? error.message : "Host access could not be checked.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function enterHostArea(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/host/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode }),
      });
      const result = (await response.json()) as {
        label?: string;
        tableRangeStart?: number | null;
        tableRangeEnd?: number | null;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? "Host access could not be started.");
      setAuthorized(true);
      setAccessCode("");
      setHostLabel(result.label ?? "");
      setTableRangeStart(typeof result.tableRangeStart === "number" ? result.tableRangeStart : null);
      setTableRangeEnd(typeof result.tableRangeEnd === "number" ? result.tableRangeEnd : null);
      await loadCheckedIn();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Host access could not be started.");
    } finally {
      setBusy(false);
    }
  }

  async function leaveHostArea() {
    setBusy(true);
    try {
      const response = await fetch("/api/host/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Host access could not be closed.");
      await stopCamera();
      setAuthorized(false);
      setBooking(null);
      setCheckedIn([]);
      setTableRangeStart(null);
      setTableRangeEnd(null);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Host access could not be closed.");
    } finally {
      setBusy(false);
    }
  }

  async function stopCamera() {
    const scanner = scannerRef.current;
    if (scanner?.isScanning) {
      await scanner.stop();
    }
    scannerRef.current = null;
    scanHandledRef.current = false;
    setCameraActive(false);
    setScannerPaused(false);
  }

  async function lookUpTicket(code: string) {
    const cleanCode = code.trim();
    if (!cleanCode) {
      setMessage("Scan the QR code or search by phone/name.");
      return;
    }

    setLookupSuggestions([]);

    setBusy(true);
    setMessage("");
    setBooking(null);
    try {
      const response = await fetch(`/api/tickets/${encodeURIComponent(cleanCode)}`);
      const result = (await response.json()) as ScannedBooking & { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Ticket could not be found.");
      }
      setBooking(result);
      setManualCode(cleanCode);
    } catch (lookupError) {
      setMessage(
        lookupError instanceof Error ? lookupError.message : "Ticket could not be found.",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (authorized !== true) return;

    const query = manualCode.trim();
    if (query.length < 2) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      void fetch(`/api/host/search?q=${encodeURIComponent(query)}`)
        .then(async (response) => {
          const result = (await response.json()) as { matches?: BookingSuggestion[] };
          if (!response.ok) {
            setLookupSuggestions([]);
            return;
          }
          setLookupSuggestions(Array.isArray(result.matches) ? result.matches : []);
        })
        .catch(() => {
          setLookupSuggestions([]);
        });
    }, 250);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [authorized, manualCode]);

  async function startCamera() {
    setMessage("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;
      scanHandledRef.current = false;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          if (scanHandledRef.current) return;
          scanHandledRef.current = true;
          try {
            scanner.pause();
            setScannerPaused(true);
            void lookUpTicket(decodedText);
          } catch (error) {
            console.error("Could not pause the QR scanner after decoding a ticket.", error);
            void stopCamera()
              .then(() => lookUpTicket(decodedText))
              .catch((stopError: unknown) => {
                console.error("Could not stop the QR scanner.", stopError);
                setMessage("The camera could not be stopped. Please refresh and try again.");
              });
          }
        },
        () => undefined,
      );
      setCameraActive(true);
    } catch (cameraError) {
      console.error("Could not start the QR scanner.", cameraError);
      setMessage("Camera access is unavailable. Use the search field instead.");
    }
  }

  async function checkIn() {
    if (!booking) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/tickets/${encodeURIComponent(booking.ticketCode)}`,
        { method: "POST" },
      );
      const result = (await response.json()) as ScannedBooking & { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Check-in could not be completed.");
      }
      setBooking(result);
      try {
        await loadCheckedIn();
      } catch (error) {
        setMessage(
          error instanceof Error
            ? `Check-in completed, but the list did not refresh: ${error.message}`
            : "Check-in completed, but the list did not refresh.",
        );
      }
    } catch (checkInError) {
      setMessage(
        checkInError instanceof Error
          ? checkInError.message
          : "Check-in could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }

  function resetResult() {
    setBooking(null);
    setManualCode("");
    setLookupSuggestions([]);
    if (scannerRef.current && scannerPaused) {
      try {
        scannerRef.current.resume();
        scanHandledRef.current = false;
        setScannerPaused(false);
        setMessage("");
      } catch (error) {
        console.error("Could not resume the QR scanner.", error);
        setMessage("Scanning could not resume. Please stop and restart the camera.");
      }
    } else {
      setMessage("");
    }
  }

  useEffect(() => {
    return () => {
      const scanner = scannerRef.current;
      if (scanner?.isScanning) {
        void scanner.stop().catch((error: unknown) => {
          console.error("Could not stop the QR scanner.", error);
        });
      }
    };
  }, []);

  if (authorized !== true) {
    return (
      <section className="admin-gate">
        <div className="admin-gate-card host-access-card">
          <p className="eyebrow"><span /> EVENT STAFF</p>
          <h1>Host <em>check-in.</em></h1>
          <p>Enter the access code provided by the event administrator.</p>
          <form onSubmit={enterHostArea}>
            <label htmlFor="host-access-code">Host access code</label>
            <input
              id="host-access-code"
              type="password"
              autoComplete="one-time-code"
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value)}
              required
            />
            <button className="button button-gold" type="submit" disabled={busy || authorized === null}>
              {authorized === null ? "Checking access…" : busy ? "Verifying…" : "Open check-in"}
              <span aria-hidden="true">↗</span>
            </button>
          </form>
          {message && <p className="admin-message" role="alert">{message}</p>}
        </div>
      </section>
    );
  }

  const visibleCheckedIn = checkedIn.filter((booking) =>
    [String(booking.tableNumber ?? ""), ...booking.attendees.map((attendee) => attendee.name)]
      .join(" ")
      .toLowerCase()
      .includes(listSearch.trim().toLowerCase()),
  );

  return (
    <section className="scanner-page">
      <div className="scanner-heading">
        <p className="eyebrow"><span /> EVENT STAFF</p>
        <h1>Welcome <em>to the table.</em></h1>
        <p>Scan a guest’s QR ticket to see their reservation and table.</p>
      </div>

      <div className="host-toolbar">
        <span>Signed in as <strong>{hostLabel || "Event host"}</strong></span>
        <span>Assigned tables: <strong>{formatAssignedTables(tableRangeStart, tableRangeEnd)}</strong></span>
        <button className="quiet-button" type="button" onClick={() => void leaveHostArea()} disabled={busy}>Sign out</button>
      </div>
      <div className="host-tabs" role="tablist" aria-label="Host tools">
        <button type="button" role="tab" aria-selected={activeView === "scan"} onClick={() => setActiveView("scan")}>Scan tickets</button>
        <button type="button" role="tab" aria-selected={activeView === "list"} onClick={() => setActiveView("list")}>
          Checked in <span>{checkedIn.length}</span>
        </button>
      </div>

      {activeView === "list" ? (
        <div className="checkin-list-panel">
          <div className="checkin-list-heading">
            <div><p className="eyebrow"><span /> ARRIVALS</p><h2>Checked-in guests</h2></div>
            <button className="button button-outline" type="button" onClick={() => void loadCheckedIn().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "List refresh failed."))}>Refresh list</button>
          </div>
          <input
            className="admin-search"
            aria-label="Search checked-in guests"
            placeholder="Search guest name or table"
            value={listSearch}
            onChange={(event) => setListSearch(event.target.value)}
          />
          {visibleCheckedIn.length > 0 ? (
            <div className="checked-in-list">
              {visibleCheckedIn.map((entry) => (
                <article className="checked-in-row" key={entry.id}>
                  <div className="checked-in-guest">
                    <strong>{entry.attendees.map((guest) => guest.name).join(" & ") || "Guest"}</strong>
                    <span>{entry.allocationType === "vip" ? "VIP" : "Regular"} · {entry.ticketType === "couple" ? "Couple ticket" : "Single ticket"} · {entry.attendees.length} {entry.attendees.length === 1 ? "guest" : "guests"}{entry.seatAssignments.length > 0 && ` · Seats ${entry.seatAssignments.join(", ")}`}</span>
                  </div>
                  <div className="checked-in-table"><span>TABLE</span><strong>{String(entry.tableNumber ?? "—").padStart(2, "0")}</strong></div>
                  <time>{entry.checkedInAt ? new Date(entry.checkedInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</time>
                </article>
              ))}
            </div>
          ) : <p className="admin-empty">{listSearch ? "No checked-in guests match that search." : "No guests have checked in yet."}</p>}
          {message && <p className="scanner-message" role="alert">{message}</p>}
        </div>
      ) : (
      <div className="scanner-card">
        <div className="scanner-card-heading">
          <span className="scanner-status"><i /> CHECK-IN DESK</span>
          <span className="scanner-date">THE GOLDEN TABLE</span>
        </div>

        <div className="scanner-viewport">
          <div id="qr-reader" className="qr-reader" />
          {!cameraActive && !booking && (
            <div className="scanner-placeholder">
              <span className="scan-frame" aria-hidden="true">
                <i /><i /><i /><i />
                <span className="scan-symbol">⌗</span>
              </span>
              <strong>Ready when you are</strong>
              <span>Open the camera and hold the ticket QR inside the frame.</span>
              <button className="button button-gold camera-button" type="button" onClick={startCamera}>
                Open camera <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
          {cameraActive && !booking && (
            <button className="camera-close" type="button" onClick={() => void stopCamera()}>
              Stop camera
            </button>
          )}
          {booking && (
            <div className="scan-result" aria-live="polite">
              <span className={`result-check ${booking.checkedInAt ? "checked" : ""}`} aria-hidden="true">
                {booking.checkedInAt ? "✓" : "✳"}
              </span>
              <p className="eyebrow"><span /> {booking.checkedInAt ? "ALREADY CHECKED IN" : "TICKET VERIFIED"}</p>
              <h2>{booking.attendees.map((guest) => guest.name).join(" & ")}</h2>
              <div className="result-table">
                <span>TABLE</span>
                <strong>{String(booking.tableNumber).padStart(2, "0")}</strong>
              </div>
              <p className="result-ticket">
                {booking.allocationType === "vip" ? "VIP" : "Regular"} · {booking.ticketType === "couple" ? "Couple ticket · 2 guests" : "Single ticket · 1 guest"}
                {booking.seatAssignments.length > 0 && ` · Seats ${booking.seatAssignments.join(", ")}`}
              </p>
              {booking.checkedInAt ? (
                <p className="already-message">
                  This ticket has already been checked in. Please verify with the host if needed.
                </p>
              ) : (
                <button className="button button-gold check-in-button" type="button" onClick={checkIn} disabled={busy}>
                  {busy ? "Checking in…" : "Confirm check-in"} <span aria-hidden="true">✓</span>
                </button>
              )}
              {booking.checkedInAt && (
                <p className="checked-in-time">
                  Checked in {new Date(booking.checkedInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </p>
              )}
              <button className="quiet-button" type="button" onClick={resetResult}>Scan next ticket</button>
            </div>
          )}
        </div>

        {scannerPaused && !booking && !busy && (
          <button className="button button-outline" type="button" onClick={resetResult}>
            Resume scanning
          </button>
        )}

        {!booking && (
          <form
            className="manual-code-form"
            onSubmit={(event) => {
              event.preventDefault();
              const query = manualCode.trim();
              if (!query) {
                setMessage("Enter a phone number or guest name.");
                return;
              }

              let handedOff = false;

              setBusy(true);
              setMessage("");
              void fetch(`/api/host/search?q=${encodeURIComponent(query)}`)
                .then(async (response) => {
                  const result = (await response.json()) as {
                    matches?: BookingSuggestion[];
                    error?: string;
                  };
                  if (!response.ok) {
                    throw new Error(result.error ?? "Reservation search failed.");
                  }
                  const matches = Array.isArray(result.matches) ? result.matches : [];

                  if (matches.length === 1) {
                    handedOff = true;
                    void stopCamera().then(() => lookUpTicket(matches[0].ticketCode));
                    return;
                  }

                  setLookupSuggestions(matches);
                  setMessage(
                    matches.length === 0
                      ? "No reservations match that search."
                      : "Select a guest from the suggestions."
                  );
                })
                .catch((error: unknown) => {
                  setLookupSuggestions([]);
                  setMessage(
                    error instanceof Error ? error.message : "Reservation search failed."
                  );
                })
                .finally(() => {
                  if (!handedOff) {
                    setBusy(false);
                  }
                });
            }}
          >
            <label htmlFor="ticket-code">Search by phone or name</label>
            <div className="manual-code-row">
              <input
                id="ticket-code"
                value={manualCode}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  setManualCode(nextValue);
                  if (nextValue.trim().length < 2) setLookupSuggestions([]);
                }}
                placeholder="Type a phone number or guest name"
                autoComplete="off"
              />
              <button className="button button-outline" type="submit" disabled={busy}>
                {busy ? "Searching..." : "Search"}
              </button>
            </div>
            {lookupSuggestions.length > 0 && (
              <div className="manual-suggestions" role="listbox" aria-label="Matching reservations">
                {lookupSuggestions.map((suggestion) => (
                  <button
                    key={suggestion.ticketCode}
                    className="manual-suggestion"
                    type="button"
                    onClick={() => {
                      void stopCamera().then(() => lookUpTicket(suggestion.ticketCode));
                    }}
                  >
                    <strong>{suggestion.attendees.map((guest) => guest.name).join(" & ") || "Guest"}</strong>
                    <span>
                      {suggestion.phone || "No phone"}
                      {typeof suggestion.tableNumber === "number" ? ` · Table ${String(suggestion.tableNumber).padStart(2, "0")}` : ""}
                      {suggestion.checkedInAt ? " - Checked in" : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </form>
        )}
        {message && <p className="scanner-message" role="alert">{message}</p>}
      </div>
      )}
      <p className="scanner-footnote">Need help? Ask the event host before admitting a guest.</p>
    </section>
  );
}
