import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LORRYFLEET — Interstate Dispatch & Vouchers",
    short_name: "LORRYFLEET",
    description:
      "Interstate truck dispatch, A4 lorry hire voucher PDF generator & freight margin reconciliation.",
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
