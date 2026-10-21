import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Hovorylka",
  description: "Control the Hovorylka music bot",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
