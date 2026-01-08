/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        background: '#0a0a0a',
        foreground: '#ededed',
        'map-white': '#f2e5d5',
        'map-green': {
          100: '#68a69b',
          200: '#2d7373',
          300: '#012326',
        },
        'map-blue': '#031626',
      },
      fontFamily: {
        sans: ['GeistSans', 'system-ui', 'sans-serif'],
        mono: ['GeistMono', 'monospace'],
        handwriting: ['Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};

