import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KINGDOMFREEDOM — سلطنت آزادی",
  description: "موسیقی، فیلم و گفت‌وگو در یک پلتفرم جهانی",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
