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

const emptyGuest = (): Guest => ({ name: "", gender: "" });

export default function Home() {
  const [ticketType, setTicketType] = useState<"single" | "couple" | null>(null);
  const [allocationType, setAllocationType] = useState<"vip" | "regular" | null>(null);
  const [invitedBy, setInvitedBy] = useState("");
  const [guests, setGuests] = useState<Guest[]>([emptyGuest()]);
  const [phone, setPhone] = useState("");
  const [invitationCode, setInvitationCode] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);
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
    setTicketType(null);
    setAllocationType(null);
    setInvitedBy("");
    setInvitationCode("");
    setPhone("");
    setGuests([emptyGuest()]);
  }

  function changeInvitationCode() {
    setTicketType(null);
    setAllocationType(null);
    setInvitedBy("");
    setInvitationCode("");
    setPhone("");
    setGuests([emptyGuest()]);
    setError("");
  }

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Kingdom Banquet home">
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
        <nav className="header-nav" aria-label="Main navigation">
          <a href="#experience">The evening</a>
          <a href="#details">Event details</a>
        </nav>
        <div className="header-actions">
          <a className="header-link" href="/host">
            Host check-in <span aria-hidden="true">↗</span>
          </a>
          <a className="header-link admin-header-link" href="/admin">Admin</a>
        </div>
      </header>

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
            <a className="button button-gold" href="#reserve">
              Reserve your place <span aria-hidden="true">↗</span>
            </a>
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

      <section className="booking-section" id="reserve">
        <div className="booking-intro">
          <p className="eyebrow"><span /> YOUR PLACE IS WAITING</p>
          <h2>Save your seat<br />at <em>the banquet.</em></h2>
          <p>
            Join us on December 26 for the Kingdom Banquet. Reserve your place
            and receive your personal QR ticket and table assignment.
          </p>
          <div className="booking-assurance">
            <span aria-hidden="true">◈</span>
            Your details are only used to manage this reservation.
          </div>
        </div>

        <div className="booking-card">
          {ticket ? (
            <div className="ticket-confirmation" aria-live="polite">
              <div className="confirmation-icon" aria-hidden="true">✓</div>
              <p className="eyebrow"><span /> YOU’RE ON THE LIST</p>
              <h3>Your evening <em>awaits.</em></h3>
              <p className="confirmation-copy">
                Keep this QR ticket safe. The host will scan it when you arrive.
              </p>
              <div className="ticket-preview">
                <div className="ticket-qr-wrap">
                  {/* The QR is generated from a random ticket code, never personal details. */}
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
              <button className="quiet-button" type="button" onClick={startAnotherBooking}>
                Make another reservation
              </button>
            </div>
          ) : (
            <>
              {ticketType ? (
                <>
                  <div className="form-heading">
                    <span className="form-step">02 <i /> 02</span>
                    <h3>Complete your reservation</h3>
                    <p>Your ticket type is set by your invitation code.</p>
                  </div>
                  <div className="invitation-summary">
                    <div>
                      <span className="detail-label">INVITATION CODE</span>
                      <strong>{invitationCode}</strong>
                    </div>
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
                    <button className="quiet-button" type="button" onClick={changeInvitationCode}>
                      Change code
                    </button>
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
                      {submitting ? "Saving your place…" : "Confirm reservation"}
                      {!submitting && <span aria-hidden="true">↗</span>}
                    </button>
                    <p className="form-footnote">Your invitation code will be used when the reservation is confirmed.</p>
                  </form>
                </>
              ) : (
                <>
                  <div className="form-heading">
                    <span className="form-step">01 <i /> 02</span>
                    <h3>Use your invitation</h3>
                    <p>Enter your five-character code to continue.</p>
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
                      {verifyingCode ? "Checking code…" : "Continue with invitation code"}
                      {!verifyingCode && <span aria-hidden="true">↗</span>}
                    </button>
                    <p className="form-footnote">Your code determines whether your ticket is single or couple.</p>
                  </form>
                </>
              )}
            </>
          )}
        </div>
      </section>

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
