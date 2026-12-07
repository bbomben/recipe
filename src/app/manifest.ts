import type { MetadataRoute } from "next";

// Installing the web app lets phones offer Saltbox in the Share menu.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Saltbox",
    short_name: "Saltbox",
    description: "Paste a recipe link. Keep only what matters.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5eee2",
    theme_color: "#b8431f",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
