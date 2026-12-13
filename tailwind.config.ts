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
        // Love Bazar brand pink — the parts also use it as the
        // arbitrary value [#FF005A]; this token is for future code.
        brand: {
          DEFAULT: "#FF005A",
          dark: "#D6004F",
          light: "#FF4D8D",
        },
      },
    },
  },
  plugins: [],
};

export default config;
