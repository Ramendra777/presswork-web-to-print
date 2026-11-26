import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@resvg/resvg-js", "pdf-lib", "nodemailer"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
