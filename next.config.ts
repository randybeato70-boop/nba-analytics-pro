import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El frontend (HTML + Tailwind + Chart.js) es el mismo que usa la versión Python (python_app/static).
  async rewrites() {
    return {
      beforeFiles: [{ source: "/", destination: "/index.html" }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
