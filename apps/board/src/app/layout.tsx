import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { QueryProvider } from "@/features/QueryProvider";
import { AppThemeProvider } from "@/theme/AppThemeProvider";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Hovorylka",
  description: "Control the Hovorylka music bot",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The color-scheme script sets a class on <html> before React hydrates.
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <InitColorSchemeScript attribute="class" defaultMode="dark" />
        <AppRouterCacheProvider>
          <AppThemeProvider>
            <QueryProvider>{children}</QueryProvider>
          </AppThemeProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
