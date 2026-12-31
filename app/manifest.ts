import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bang!",
    short_name: "Bang!",
    description: "Game bài Viễn Tây Bang! chơi online",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#1a1109",
    theme_color: "#1a1109",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
