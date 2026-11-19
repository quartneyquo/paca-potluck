import type { Metadata } from "next";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { Footer, Header } from "@/components/Chrome";
import "./globals.css";
export const metadata: Metadata = {
  title: "Paca Potluck",
  description: "Holiday invitations, shared dishes and alpaca place cards.",
  icons: { icon: "/art/logo.webp" },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ConvexClientProvider>
          <Header />
          {children}
          <Footer />
        </ConvexClientProvider>
      </body>
    </html>
  );
}
