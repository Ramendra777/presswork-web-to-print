import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { Navbar } from "@/components/Navbar";
import { AuthModal } from "@/components/AuthModal";

export const metadata: Metadata = {
  title: "PRESSWORK — Boutique Industrial Web-to-Print Platform",
  description:
    "Six print divisions under one roof: parameter-driven labels, Tyvek race numbers, MTB boards, laser stamps, trophies & CNC laser-cut work.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <AuthProvider>
          <Navbar />
          <main>{children}</main>
          <AuthModal />
        </AuthProvider>
      </body>
    </html>
  );
}
