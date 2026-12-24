/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: '#ede0c8',
        twilight: '#1e2738',
        ink: '#232026',
        moss: '#6b9460',
        amberGlow: '#f6c768',
        cyanGlow: '#6be5e8',
      },
      fontFamily: {
        sketch: ['Georgia', '"Iowan Old Style"', '"Palatino Linotype"', 'serif'],
      },
    },
  },
  plugins: [],
};
