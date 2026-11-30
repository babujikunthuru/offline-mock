/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#eef2ff',
          100: '#e0e7ff',
          500: '#6366f1',
          600: '#6366f1',
          700: '#4f46e5',
          800: '#3730a3',
          900: '#312e81',
        },
        navy: {
          900: '#111827',
          800: '#1e293b',
        },
        teal: {
          500: '#14b8a6',
          600: '#0d9488',
        },
        success: {
          50: '#f0fdf4',
          700: '#15803d',
          800: '#166534',
        },
        warning: {
          50: '#fffbeb',
          700: '#b45309',
          900: '#78350f',
        },
        danger: {
          50: '#fef2f2',
          700: '#b91c1c',
          900: '#7f1d1d',
        },
      },
      borderRadius: {
        card: '1rem',
        'card-lg': '1.5rem',
      },
      boxShadow: {
        focus: '0 0 0 3px rgb(15 118 110 / 35%)',
      },
      ringColor: {
        DEFAULT: '#0f766e',
      },
    },
  },
  plugins: [],
}
