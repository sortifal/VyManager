import type { Metadata } from "next";
import { connection } from "next/server";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import "./globals.css";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { SearchProvider } from "@/contexts/SearchContext";
import { UnifiedViewProvider } from "@/contexts/UnifiedViewContext";
import { AppLayout } from "@/components/layout/AppLayout";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sharedMisc");
  return {
    title: "VyManager",
    description: t("appDescription"),
    icons: {
      icon: "/favicon.ico",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  const publicWs = process.env.PUBLIC_WS_URL || process.env.NEXT_PUBLIC_WS_URL || "";
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body
        className="antialiased"
      >
        {publicWs ? <meta name="vymanager-ws-base" content={publicWs} /> : null}
        <NextIntlClientProvider>
          <ThemeProvider>
            <SearchProvider>
              <UnifiedViewProvider>
                <AppLayout>{children}</AppLayout>
              </UnifiedViewProvider>
            </SearchProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
