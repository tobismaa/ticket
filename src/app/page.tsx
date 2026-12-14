"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useState } from "react";

type Guest = {
  name: string;
  gender: string;
};

type Ticket = {
  ticketCode: string;
  qrCode: string;
  tableNumber: number;
  seatAssignments: string[];
  ticketType: "single" | "couple";
  allocationType: "vip" | "regular";
  attendees: Guest[];
};

type RegistrationStep = "landing" | "code" | "ticket" | "details";

const emptyGuest = (): Guest => ({ name: "", gender: "" });

function TicketDetails({
  ticket,
  onAnotherBooking,
}: {
  ticket: Ticket;
  onAnotherBooking: () => void;
}) {
  function downloadQrTicket() {
    try {
      const link = document.createElement("a");
      link.download = "kingdom-banquet-ticket.png";

      if (ticket.qrCode.startsWith("data:")) {
        const [header, data] = ticket.qrCode.split(",");
        const mime = header.match(/data:(.*);base64/)?.[1] ?? "image/png";
        const binary = atob(data ?? "");
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }

        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        link.href = blobUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(blobUrl);
        return;
      }

      link.href = ticket.qrCode;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      window.open(ticket.qrCode, "_blank");
    }
  }

  return (
    <div className="ticket-confirmation" aria-live="polite">
      <div className="confirmation-icon" aria-hidden="true">✓</div>
      <p className="eyebrow"><span /> YOU’RE ON THE LIST</p>
      <h3 id="ticket-modal-title">Your evening <em>awaits.</em></h3>
      <p className="confirmation-copy">
        Keep this QR ticket safe. The host will scan it when you arrive.
      </p>
      <div className="ticket-preview">
        <div className="ticket-qr-wrap">
          <Image
            className="ticket-qr"
            src={ticket.qrCode}
            alt="Your unique ticket QR code"
            width={280}
            height={280}
            unoptimized
          />
        </div>
        <div className="ticket-meta">
          <span className="detail-label">
            {ticket.ticketType === "couple" ? "COUPLE TICKET" : "SINGLE TICKET"}
          </span>
          <strong>Table {String(ticket.tableNumber).padStart(2, "0")}</strong>
          <span className="ticket-guests">
            {ticket.allocationType === "vip" ? "VIP" : "Regular"} · Seats {ticket.seatAssignments.join(", ")}
          </span>
          <span className="ticket-guests">
            {ticket.attendees.map((guest) => guest.name).join(" & ")}
          </span>
        </div>
      </div>
      <button className="button button-gold confirmation-download" type="button" onClick={downloadQrTicket}>
        Download QR ticket <span aria-hidden="true">↓</span>
      </button>
      <button className="quiet-button" type="button" onClick={onAnotherBooking}>
        Make another reservation
      </button>
    </div>
  );
}

export default function Home() {
  const [step, setStep] = useState<RegistrationStep>("landing");
  const [ticketType, setTicketType] = useState<"single" | "couple" | null>(null);
  const [allocationType, setAllocationType] = useState<"vip" | "regular" | null>(null);
  const [invitedBy, setInvitedBy] = useState("");
  const [guests, setGuests] = useState<Guest[]>([emptyGuest()]);
  const [phone, setPhone] = useState("");
  const [invitationCode, setInvitationCode] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function verifyInvitationCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifyingCode(true);
    setError("");

    try {
      const code = invitationCode.trim().toUpperCase();
      const response = await fetch("/api/invitations/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationCode: code }),
      });
      const result = (await response.json()) as {
        ticketType?: "single" | "couple";
        allocationType?: "vip" | "regular";
        invitedBy?: string;
        error?: string;
      };
      if (
        !response.ok ||
        (result.ticketType !== "single" && result.ticketType !== "couple") ||
        (result.allocationType !== "vip" && result.allocationType !== "regular") ||
        typeof result.invitedBy !== "string" ||
        !result.invitedBy.trim()
      ) {
        throw new Error(result.error ?? "That invitation code could not be verified.");
      }

      setInvitationCode(code);
      setTicketType(result.ticketType);
      setAllocationType(result.allocationType);
      setInvitedBy(result.invitedBy);
      setGuests(Array.from({ length: result.ticketType === "couple" ? 2 : 1 }, emptyGuest));
      setStep("ticket");
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : "That invitation code could not be verified.",
      );
    } finally {
      setVerifyingCode(false);
    }
  }

  function updateGuest(index: number, field: keyof Guest, value: string) {
    setGuests((current) =>
      current.map((guest, guestIndex) =>
        guestIndex === index ? { ...guest, [field]: value } : guest,
      ),
    );
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticketType) {
      setError("Verify an invitation code before completing your reservation.");
      return;
    }
    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationCode, phone, attendees: guests }),
      });
      const result = (await response.json()) as Ticket & { error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Your reservation could not be completed.");
      }

      setTicket(result);
      setTicketModalOpen(true);
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "Your reservation could not be completed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function startAnotherBooking() {
    setTicket(null);
    setTicketModalOpen(false);
    setStep("landing");
    setTicketType(null);
    setAllocationType(null);
    setInvitedBy("");
    setInvitationCode("");
    setPhone("");
    setGuests([emptyGuest()]);
    setError("");
  }

  function changeInvitationCode() {
    setTicketType(null);
    setAllocationType(null);
    setInvitedBy("");
    setInvitationCode("");
    setPhone("");
    setGuests([emptyGuest()]);
    setError("");
    setStep("code");
  }

  function startRegistration() {
    setStep("code");
  }

  return (
    <main className="app-shell">
      <header className="site-header app-header">
        <Link
          className="brand"
          href="/"
          aria-label="Kingdom Banquet home"
          onClick={(event) => {
            event.preventDefault();
            startAnotherBooking();
          }}
        >
          <span className="brand-mark">
            <Image
              src="/images/new-covenant-logo.webp"
              alt="New Covenant Church, Okoro Center"
              width={160}
              height={178}
              priority
            />
          </span>
          <span className="brand-name">
            <strong>KINGDOM BANQUET</strong>
            <small>NEW COVENANT CHURCH</small>
          </span>
        </Link>
        <div className="header-event-mark">
          <span aria-hidden="true">✦</span>
          {step === "landing"
            ? "DEC 26 · OKORO CENTER"
            : step === "code"
              ? "RESERVATION · 01 / 03"
              : step === "ticket"
                ? "RESERVATION · 02 / 03"
                : "RESERVATION · 03 / 03"}
        </div>
        <nav className="app-header-actions" aria-label="Site navigation">
        {step !== "landing" && (
          <button className="header-control header-back" type="button" onClick={startAnotherBooking}>
            <span aria-hidden="true">←</span> Event
          </button>
        )}
          <a className="header-control" href="/host">
            Host
          </a>
          <a className="header-control header-control-admin" href="/admin">
            Admin <span aria-hidden="true">↗</span>
          </a>
        </nav>
      </header>

      {step === "landing" && (
      <section className="hero landing-screen screen-enter">
        <div className="hero-copy">
          <p className="eyebrow"><span /> NEW COVENANT CHURCH · OKORO CENTER</p>
          <p className="christmas-edition">
            <span aria-hidden="true">✦</span> A CHRISTMAS CELEBRATION
          </p>
          <h1>
            Kingdom
            <br />
            <em>Banquet.</em>
          </h1>
          <p className="hero-description">
            Dinner, worship &amp; thanksgiving. One special evening together.
          </p>
          <div className="hero-actions">
            <button className="button button-gold" type="button" onClick={startRegistration}>
              Register now <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <div className="hero-art">
          <Image
            className="hero-dinner-photo"
            src="/images/kingdom-banquet-dinner.webp"
            alt="Guests sharing dinner at the Kingdom Banquet"
            fill
            sizes="(max-width: 680px) 90vw, (max-width: 900px) 45vw, 42vw"
            priority
          />
          <div className="hero-photo-shade" aria-hidden="true" />
          <div className="art-caption art-caption-top">CHRISTMAS DINNER</div>
          <div className="art-edition">DECEMBER 26, 2026</div>
        </div>
      </section>
      )}

      {step !== "landing" && (
      <section className="registration-screen" key={step}>
        <div className="booking-card wizard-card">
          {!ticket && (
            <div className="wizard-progress" aria-label={`Step ${step === "code" ? 1 : step === "ticket" ? 2 : 3} of 3`}>
              <span className={step === "code" ? "current" : "complete"} />
              <span className={step === "ticket" ? "current" : step === "details" ? "complete" : ""} />
              <span className={step === "details" ? "current" : ""} />
              <small>STEP {step === "code" ? "01" : step === "ticket" ? "02" : "03"} OF 03</small>
            </div>
          )}
          {ticket ? (
            ticketModalOpen ? (
              <div className="ticket-ready" aria-live="polite">
                <div className="confirmation-icon" aria-hidden="true">✓</div>
                <p className="eyebrow"><span /> RESERVATION CONFIRMED</p>
                <h3>Your ticket is ready.</h3>
                <p className="confirmation-copy">Your QR ticket and table details are open. Save the ticket before the event.</p>
                <button className="button button-gold submit-button" type="button" onClick={() => setTicketModalOpen(true)}>
                  View my QR ticket <span aria-hidden="true">↗</span>
                </button>
                <button className="quiet-button" type="button" onClick={startAnotherBooking}>
                  Make another reservation
                </button>
              </div>
            ) : (
              <TicketDetails ticket={ticket} onAnotherBooking={startAnotherBooking} />
            )
          ) : (
            <>
              {step === "details" && ticketType ? (
                <>
                  <div className="form-heading">
                    <h3>Guest details</h3>
                    <p>Enter the names for your ticket.</p>
                  </div>
                  <div className="invitation-summary">
                    <div>
                      <span className="detail-label">TICKET TYPE</span>
                      <strong>{ticketType === "couple" ? "Couple" : "Single"}</strong>
                    </div>
                    <div>
                      <span className="detail-label">ALLOCATION</span>
                      <strong>{allocationType === "vip" ? "VIP" : "Regular"}</strong>
                    </div>
                    <div>
                      <span className="detail-label">INVITED BY</span>
                      <strong>{invitedBy}</strong>
                    </div>
                  </div>
                  <form onSubmit={submitBooking}>
                    <div className="form-field">
                      <label htmlFor="phone">Mobile number <span className="required-mark">*</span></label>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="+44 7700 900000"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        required
                        minLength={7}
                        maxLength={24}
                      />
                    </div>

                    <div className="guest-fields">
                      {guests.map((guest, index) => (
                        <div className="guest-field" key={index}>
                          <div className="guest-heading">
                            <span className="guest-number">0{index + 1}</span>
                            <span>{ticketType === "couple" ? `Guest ${index + 1}` : "Your details"}</span>
                          </div>
                          <label htmlFor={`guest-name-${index}`}>Full name <span className="required-mark">*</span></label>
                          <input
                            id={`guest-name-${index}`}
                            name={`guest-name-${index}`}
                            autoComplete={index === 0 ? "name" : "off"}
                            placeholder={index === 0 ? "Your name" : "Guest’s name"}
                            value={guest.name}
                            onChange={(event) => updateGuest(index, "name", event.target.value)}
                            required
                            maxLength={100}
                          />
                          <label htmlFor={`guest-gender-${index}`}>Gender <span className="optional-label">optional</span></label>
                          <select
                            id={`guest-gender-${index}`}
                            value={guest.gender}
                            onChange={(event) => updateGuest(index, "gender", event.target.value)}
                          >
                            <option value="">Prefer not to say</option>
                            <option value="woman">Woman</option>
                            <option value="man">Man</option>
                            <option value="nonbinary">Non-binary</option>
                          </select>
                        </div>
                      ))}
                    </div>

                    {error && <p className="form-error" role="alert">{error}</p>}
                    <button className="button button-gold submit-button" type="submit" disabled={submitting}>
                      {submitting ? "Saving…" : "Confirm"}
                      {!submitting && <span aria-hidden="true">↗</span>}
                    </button>
                  </form>
                  <button className="quiet-button wizard-back" type="button" onClick={() => setStep("ticket")}>
                    ← Back
                  </button>
                </>
              ) : step === "ticket" && ticketType ? (
                <>
                  <div className="form-heading">
                    <h3>Your ticket</h3>
                    <p>Your invitation is confirmed.</p>
                  </div>
                  <div className="ticket-facts">
                    <div><span className="detail-label">TICKET TYPE</span><strong>{ticketType === "couple" ? "Couple" : "Single"}</strong></div>
                    <div><span className="detail-label">ALLOCATION</span><strong>{allocationType === "vip" ? "VIP" : "Regular"}</strong></div>
                    <div><span className="detail-label">INVITATION CODE</span><strong>{invitationCode}</strong></div>
                    <div><span className="detail-label">ASSIGNED BY</span><strong>{invitedBy}</strong></div>
                  </div>
                  <button className="button button-gold submit-button" type="button" onClick={() => setStep("details")}>
                    Next <span aria-hidden="true">→</span>
                  </button>
                  <button className="quiet-button wizard-back" type="button" onClick={changeInvitationCode}>
                    ← Change code
                  </button>
                </>
              ) : (
                <>
                  <div className="form-heading">
                    <h3>Invitation code</h3>
                    <p>Enter your 5-character code.</p>
                  </div>
                  <form onSubmit={verifyInvitationCode}>
                    <div className="form-field">
                      <label htmlFor="invitation-code">
                        Invitation code <span className="required-mark">*</span>
                      </label>
                      <input
                        id="invitation-code"
                        name="invitationCode"
                        type="text"
                        autoComplete="off"
                        autoCapitalize="characters"
                        placeholder="e.g. K7M4Q"
                        value={invitationCode}
                        onChange={(event) => setInvitationCode(event.target.value)}
                        required
                        minLength={5}
                        maxLength={5}
                      />
                    </div>
                    {error && <p className="form-error" role="alert">{error}</p>}
                    <button className="button button-gold submit-button" type="submit" disabled={verifyingCode}>
                      {verifyingCode ? "Checking code…" : "Next"}
                      {!verifyingCode && <span aria-hidden="true">→</span>}
                    </button>
                  </form>
                </>
              )}
            </>
          )}
        </div>
      </section>
      )}

      {ticket && ticketModalOpen && (
        <dialog
          open
          className="ticket-modal-backdrop"
          aria-modal="true"
          aria-labelledby="ticket-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setTicketModalOpen(false);
          }}
          onCancel={() => setTicketModalOpen(false)}
        >
          <div className="ticket-modal">
            <button className="ticket-modal-close" type="button" autoFocus aria-label="Close ticket" onClick={() => setTicketModalOpen(false)}>
              ×
            </button>
            <TicketDetails ticket={ticket} onAnotherBooking={startAnotherBooking} />
          </div>
        </dialog>
      )}

    </main>
  );
}
