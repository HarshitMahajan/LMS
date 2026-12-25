import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Keystone · Math intervention", template: "%s · Keystone" },
  description: "Find the missing prerequisite, check it independently, and see who needs you now.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-primary text-primary">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
