import Link from "next/link";
import Image from "next/image";
import HostScanner from "@/app/host/HostScanner";

export const metadata = {
  title: "Host check-in | Kingdom Banquet 2026",
};

export default function HostPage() {
  return (
    <main className="host-page">
      <header className="site-header host-header">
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
        <Link className="header-link" href="/">← Back to event</Link>
      </header>
      <HostScanner />
    </main>
  );
}
