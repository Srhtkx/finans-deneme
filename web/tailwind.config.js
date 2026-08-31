/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "ui-sans-serif", "system-ui"],
        display: ["Syne", "DM Sans", "ui-sans-serif", "system-ui"],
        mono: ["IBM Plex Mono", "ui-monospace", "monospace"],
      },
      colors: {
        ink: {
          950: "#06080c",
          900: "#0c0e13",
          850: "#12151c",
          800: "#181c25",
          700: "#222734",
        },
        line: "#2a3140",
        mute: "#8b93a7",
        gain: "#3dd68c",
        loss: "#f07178",
        accent: "#5eead4",
      },
      boxShadow: {
        glow: "0 0 40px -12px rgba(94, 234, 212, 0.35)",
      },
    },
  },
  plugins: [],
};
