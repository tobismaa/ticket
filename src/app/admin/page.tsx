import Link from "next/link";
import Image from "next/image";
import AdminDashboard from "@/app/admin/AdminDashboard";

export const metadata = {
  title: "Admin | Kingdom Banquet 2026",
};

export default function AdminPage() {
  return (
    <main className="host-page">
      <header className="site-header host-header admin-site-header">
        <Link className="brand" href="/">
          <span className="brand-mark">
            <Image
              src="/images/new-covenant-logo.webp"
              alt="New Covenant Church, Okoro Center"
              width={160}
              height={178}
              priority
            />
          </span>
          <span className="brand-name"><strong>KINGDOM BANQUET</strong></span>
        </Link>
        <nav className="admin-header-actions" aria-label="Admin navigation">
          <Link className="button button-gold admin-return-button" href="/">
            <span aria-hidden="true">←</span> Back to event
          </Link>
          <Link className="header-link admin-host-link" href="/host">
            Host check-in <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </header>
      <AdminDashboard />
    </main>
  );
}
