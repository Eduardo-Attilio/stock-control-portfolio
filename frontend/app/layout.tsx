import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { SessionHistory } from "@/components/session-history";

export const metadata: Metadata = {
  title: "Stock Control"
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-br" suppressHydrationWarning>
      <head />
      <body>
        <SessionHistory />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          nonce={(await headers()).get("x-nonce") ?? undefined}
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
