import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kingdom Banquet 2026 | New Covenant Church",
  description:
    "Join New Covenant Church, Okoro Center, on December 26, 2026 for the Kingdom Banquet: Celebrating the King.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <div className="christmas-lights" aria-hidden="true">
          {Array.from({ length: 16 }, (_, index) => <span key={index} />)}
        </div>
        <div className="christmas-snow" aria-hidden="true">
          {Array.from({ length: 14 }, (_, index) => <span key={index}>❄</span>)}
        </div>
        {children}
      </body>
    </html>
  );
}
