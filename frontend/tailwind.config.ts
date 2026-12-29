import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        display: ["'Space Grotesk'", "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        guard: {
          bg: "#FAFAFB",
          surface: "#FFFFFF",
          900: "#101828",
          800: "#1D2939",
          700: "#344054",
          600: "#475467",
          border: "#E4E7EC",
          control: "#D0D5DD",
          dashed: "#98A2B3",
          accent: "#1D4ED8",
          accentHover: "#1E3A8A",
          danger: "#B42318",
          dangerBg: "#FEE4E2",
          safe: "#027A48",
          safeBg: "#D1FADF",
          warn: "#B54708",
          warnBg: "#FEF0C7",
        },
      },
    },
  },
  plugins: [],
};

export default config;
