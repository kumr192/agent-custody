import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Grant desk",
  description: "Try a coding agent's commands against a signed grant. Each one leaves a receipt you can verify.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
