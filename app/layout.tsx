import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Where Was I?",
  description: "A small project recovery tool for returning to messy work.",
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
