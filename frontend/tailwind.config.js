/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#1e40af',
        secondary: '#7c3aed',
        danger: '#dc2626',
        warning: '#f59e0b',
        success: '#10b981',
      },
    },
  },
  plugins: [],
}
