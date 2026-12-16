/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI Variable",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "monospace"],
      },
      colors: {
        nova: {
          bg: "var(--nova-bg)",
          surface: "var(--nova-surface)",
          elevated: "var(--nova-elevated)",
          subcard: "var(--nova-subcard)",
          pill: "var(--nova-pill)",
          "pill-active": "var(--nova-pill-active)",
          border: "var(--nova-border)",
          "border-strong": "var(--nova-border-strong)",
          text: "var(--nova-text)",
          muted: "var(--nova-text-muted)",
          accent: "var(--nova-accent)",
          accent2: "var(--nova-accent-2)",
          accent3: "var(--nova-accent-3)",
          amber: "var(--nova-amber)",
          indigo: "var(--nova-indigo)",
        },
      },
      borderRadius: {
        shell: "28px",
        canvas: "24px",
        bento: "20px",
      },
      boxShadow: {
        glass: "var(--nova-shadow-shell)",
        "glass-sm": "var(--nova-shadow-card)",
        pill: "var(--nova-shadow-pill)",
      },
    },
  },
  plugins: [],
};
