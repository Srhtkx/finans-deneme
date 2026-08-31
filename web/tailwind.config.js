/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "ui-sans-serif", "system-ui"],
        mono: ["IBM Plex Mono", "ui-monospace", "monospace"],
      },
      colors: {
        ink: {
          950: "#07080a",
          900: "#0c0d10",
          850: "#111318",
          800: "#171a21",
          700: "#1e222b",
        },
        line: "#262b36",
        mute: "#8b93a7",
        gain: "#3dd68c",
        loss: "#f07178",
        accent: "#7dd3c0",
      },
    },
  },
  plugins: [],
};
