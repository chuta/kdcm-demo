import "./globals.css";
import type { ReactNode } from "react";
import { Toaster } from "@/ui/client";

export const metadata = { title: "KDCM: Kenya Digital Commodity Exchange Market (demonstrator)" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
