import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NEOM FLEET — NEOM PANELS Logistics",
    short_name: "NEOM FLEET",
    description:
      "Interstate truck dispatch, lorry hire voucher PDF generator & freight margin reconciliation for NEOM PANELS, Kerala.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B1D3A",
    theme_color: "#0B1D3A",
    icons: [
      {
        src: "/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
