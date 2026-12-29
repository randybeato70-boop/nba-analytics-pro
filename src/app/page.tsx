import type { Metadata, Viewport } from "next";
import NbaApp from "@/components/nba/NbaApp";

export const metadata: Metadata = {
  title: "NBA Analytics Pro",
  description: "Marcadores en vivo, box score, lesiones, probabilidades y comparativa de cuotas NBA.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E🏀%3C/text%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020617",
};

export default function Home() {
  return <NbaApp />;
}
