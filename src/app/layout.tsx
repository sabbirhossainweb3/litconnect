import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "LitConnect — Litecoin & LitVM Community", description: "Connect. Discuss. Build. Support." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
 return <html lang="en"><body>{children}</body></html>;
}