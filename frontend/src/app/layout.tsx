import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "CyberGuard AI",
  title: "CyberGuard AI — Multimodal Fraud & Scam Defense",
  description: "Real-time AI verification against Digital Arrest, UPI scams, and phishing intimidation.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CyberGuard",
  },
  icons: {
    icon: "https://cdn-icons-png.flaticon.com/512/1067/1067256.png",
    apple: "https://cdn-icons-png.flaticon.com/512/1067/1067256.png",
  },
};

export const viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#FAFAFB] text-[#101828] min-h-screen antialiased selection:bg-[#1D4ED8] selection:text-white">
        {children}
      </body>
    </html>
  );
}
