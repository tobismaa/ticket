"use client";

import Image from "next/image";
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
      <a className="button button-gold confirmation-download" href={ticket.qrCode} download="kingdom-banquet-ticket.png">
        Download QR ticket <span aria-hidden="true">↓</span>
      </a>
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
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    requestAnimationFrame(() => {
      document.getElementById("reserve")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Kingdom Banquet home" onClick={() => setStep("landing")}>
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
          </span>
        </a>
        {step === "landing" ? (
          <nav className="header-nav" aria-label="Main navigation">
            <a href="#experience">The evening</a>
            <a href="#details">Event details</a>
          </nav>
        ) : (
          <button className="header-link header-back" type="button" onClick={startAnotherBooking}>
            ← Back to event
          </button>
        )}
        <div className="header-actions">
          <a className="header-link" href="/host">
            Host check-in <span aria-hidden="true">↗</span>
          </a>
          <a className="header-link admin-header-link" href="/admin">Admin</a>
        </div>
      </header>

      {step === "landing" && (
      <>
      <section className="hero">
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
            Celebrating the King with an evening of divine fellowship,
            thanksgiving, delicious dinner, worship, and great conversations.
          </p>
          <div className="hero-actions">
            <button className="button button-gold" type="button" onClick={startRegistration}>
              Next <span aria-hidden="true">→</span>
            </button>
            <a className="text-link" href="#experience">
              Discover the evening <span aria-hidden="true">↓</span>
            </a>
          </div>
          <div className="hero-note">
            <span className="note-icon" aria-hidden="true">✳</span>
            <span>A night to dine, celebrate &amp; give God the glory!</span>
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
          <div className="art-caption art-caption-top">CELEBRATING THE KING</div>
          <div className="art-rule" />
          <div className="art-caption art-caption-bottom">
            <span>DINNER</span><span className="caption-dot">✳</span><span>WORSHIP</span>
          </div>
          <div className="art-edition">DEC 26, 2026&nbsp; / &nbsp;OKORO CENTER</div>
        </div>
      </section>

      <section className="event-strip" id="details" aria-label="Event information">
        <div className="event-detail">
          <span className="detail-icon" aria-hidden="true">✳</span>
          <div><span className="detail-label">WHEN</span><strong>Saturday, December 26, 2026</strong></div>
        </div>
        <div className="event-divider" />
        <div className="event-detail">
          <span className="detail-icon detail-pin" aria-hidden="true">⌖</span>
          <div><span className="detail-label">WHERE</span><strong>Okoro Center</strong></div>
        </div>
        <div className="event-divider" />
        <div className="event-detail">
          <span className="detail-icon" aria-hidden="true">♧</span>
          <div><span className="detail-label">THE OCCASION</span><strong>Thanksgiving &amp; celebration</strong></div>
        </div>
      </section>

      <section className="experience-section" id="experience">
        <div className="section-heading">
          <p className="eyebrow"><span /> CELEBRATING THE KING</p>
          <h2>Gather to <em>give thanks.</em></h2>
          <p>
            An evening of divine fellowship, good food, worship, and celebration
            of God’s goodness.
          </p>
        </div>
        <div className="experience-grid">
          <article className="experience-card">
            <span className="card-number">01</span>
            <span className="experience-icon" aria-hidden="true">✳</span>
            <h3>Divine fellowship</h3>
            <p>Come together in thanksgiving, fellowship, and celebration.</p>
          </article>
          <article className="experience-card">
            <span className="card-number">02</span>
            <span className="experience-icon" aria-hidden="true">◌</span>
            <h3>Dinner &amp; conversation</h3>
            <p>Enjoy a delicious dinner and great conversations with family and friends.</p>
          </article>
          <article className="experience-card">
            <span className="card-number">03</span>
            <span className="experience-icon" aria-hidden="true">⌁</span>
            <h3>Worship &amp; celebration</h3>
            <p>Celebrate the King and give God the glory in an evening of worship.</p>
          </article>
        </div>
      </section>
      </>
      )}

      {step !== "landing" && (
      <section className="booking-section registration-section" id="reserve">
        <div className="booking-intro">
          <p className="eyebrow"><span /> YOUR PLACE IS WAITING</p>
          <h2>{step === "code" ? <>Your invitation<br />to <em>the evening.</em></> : step === "ticket" ? <>Your ticket,<br /><em>your table.</em></> : <>A place at<br /><em>the table.</em></>}</h2>
          <p>
            Join us on December 26 for an evening of fellowship, dinner, worship,
            and celebration. Your invitation will guide your reservation.
          </p>
          <ol className="journey-steps" aria-label="Reservation progress">
            <li className={step === "code" ? "active" : ["ticket", "details"].includes(step) ? "complete" : ""}>
              <span>01</span><strong>Invitation</strong>
            </li>
            <li className={step === "ticket" ? "active" : step === "details" ? "complete" : ""}>
              <span>02</span><strong>Ticket</strong>
            </li>
            <li className={step === "details" ? "active" : ""}>
              <span>03</span><strong>Your details</strong>
            </li>
          </ol>
          <div className="booking-assurance">
            <span aria-hidden="true">◈</span>
            Your details are only used to manage this reservation.
          </div>
        </div>

        <div className="booking-card">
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
              <div key={step} className="wizard-stage">
              <div className="wizard-progress" aria-label={`Step ${step === "code" ? 1 : step === "ticket" ? 2 : 3} of 3`}>
                <span className={step === "code" ? "current" : "complete"} />
                <span className={step === "ticket" ? "current" : step === "details" ? "complete" : ""} />
                <span className={step === "details" ? "current" : ""} />
                <small>STEP {step === "code" ? "01" : step === "ticket" ? "02" : "03"} OF 03</small>
              </div>
              {step === "details" && ticketType ? (
                <>
                  <div className="form-heading">
                    <h3>Tell us who’s coming</h3>
                    <p>Add the guest details for your invitation.</p>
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
                      {submitting ? "Saving your place…" : "Confirm & get my ticket"}
                      {!submitting && <span aria-hidden="true">↗</span>}
                    </button>
                    <p className="form-footnote">Your invitation code will be used when the reservation is confirmed.</p>
                  </form>
                  <button className="quiet-button wizard-back" type="button" onClick={() => setStep("ticket")}>
                    ← Back to ticket details
                  </button>
                </>
              ) : step === "ticket" && ticketType ? (
                <>
                  <div className="form-heading">
                    <h3>Your invitation is confirmed</h3>
                    <p>Here’s what your code includes. Continue when you’re ready.</p>
                  </div>
                  <div className="ticket-facts">
                    <div><span className="detail-label">TICKET TYPE</span><strong>{ticketType === "couple" ? "Couple" : "Single"}</strong></div>
                    <div><span className="detail-label">ALLOCATION</span><strong>{allocationType === "vip" ? "VIP" : "Regular"}</strong></div>
                    <div><span className="detail-label">INVITATION CODE</span><strong>{invitationCode}</strong></div>
                    <div><span className="detail-label">ASSIGNED BY</span><strong>{invitedBy}</strong></div>
                  </div>
                  <p className="ticket-next-note">
                    {ticketType === "couple" ? "You’ll add the names of both guests on the next step." : "You’ll add your name and contact details on the next step."}
                  </p>
                  <button className="button button-gold submit-button" type="button" onClick={() => setStep("details")}>
                    Next <span aria-hidden="true">→</span>
                  </button>
                  <button className="quiet-button wizard-back" type="button" onClick={changeInvitationCode}>
                    ← Use a different code
                  </button>
                </>
              ) : (
                <>
                  <div className="form-heading">
                    <h3>Enter your invitation code</h3>
                    <p>Your code will reveal the ticket type reserved for you.</p>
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
                    <p className="form-footnote">Your code determines whether your ticket is single or couple.</p>
                  </form>
                </>
              )}
              </div>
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

      <footer className="site-footer">
        <a className="brand footer-brand" href="#">
          <span className="brand-mark">
            <Image
              src="/images/new-covenant-logo.webp"
              alt=""
              width={160}
              height={178}
            />
          </span>
          <span className="brand-name"><strong>KINGDOM BANQUET</strong></span>
        </a>
        <span className="footer-note">A night to dine, celebrate &amp; give God the glory.</span>
        <a className="footer-host" href="/host">Host check-in <span aria-hidden="true">↗</span></a>
        <a className="footer-host" href="/admin">Admin area <span aria-hidden="true">↗</span></a>
      </footer>
    </main>
  );
}
