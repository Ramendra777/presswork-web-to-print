import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F3F1EC",
        surface: "#FAF9F6",
        ink: "#141517",
        muted: "#5C5F66",
        border: "#DFDBD2",
        accent: {
          DEFAULT: "#E05220",
          hover: "#C44317",
          soft: "#FCECE6",
        },
        industrial: {
          sage: "#1D6B52",
          sageSoft: "#E6F2EE",
          amber: "#B46A16",
          amberSoft: "#FBF1E3",
          steel: "#263238",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Space Grotesk", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "Plus Jakarta Sans", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      boxShadow: {
        plate: "0 1px 2px rgba(20, 21, 23, 0.05), 0 8px 24px -12px rgba(20, 21, 23, 0.08)",
        lifted: "0 12px 32px -12px rgba(20, 21, 23, 0.16)",
      },
    },
  },
  plugins: [],
};

export default config;
