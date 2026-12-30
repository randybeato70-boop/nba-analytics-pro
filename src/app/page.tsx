import type { Metadata, Viewport } from "next";
import NbaApp from "@/components/nba/NbaApp";
import ErrorBoundary from "@/components/nba/ErrorBoundary";

export const metadata: Metadata = {
  title: "NBA Analytics Pro",
  description: "Marcadores en vivo, box score, lesiones, probabilidades y comparativa de cuotas NBA.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fb923c' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cpath d='M4.3 7.5h15.4'/%3E%3Cpath d='M4.3 16.5h15.4'/%3E%3Cpath d='M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'/%3E%3Cpath d='M2 12h20'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020617",
};

export default function Home() {
  return (
    <ErrorBoundary>
      <NbaApp />
    </ErrorBoundary>
  );
}
