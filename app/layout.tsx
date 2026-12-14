import type { Metadata } from "next";
import { Inter, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Shell } from "@/components/shell";
import { StatusLights } from "@/components/status-lights";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-face", display: "swap" });

export const metadata: Metadata = {
  title: "Anchorline Capital — News-Driven Pilot",
  description: "An AI system that reads market news and trades a $100,000 paper portfolio under the committee's rules, with every trade's reason and source on record.",
};
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${serif.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans text-[14px] leading-[1.5]">
        <Shell status={<StatusLights />}>{children}</Shell>
      </body>
    </html>
  );
}
