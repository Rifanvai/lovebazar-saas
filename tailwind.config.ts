import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Love Bazar brand orange — the parts also use it as the
        // arbitrary value [#F85606]; this token is for future code.
        brand: {
          DEFAULT: "#F85606",
          dark: "#D94804",
          light: "#FF8A4C",
        },
      },
    },
  },
  plugins: [],
};

export default config;
