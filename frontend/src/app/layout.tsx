import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Request Lab | REST API Workbench",
  description: "A clean REST API workspace connected to your Fastify items API.",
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
