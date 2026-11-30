/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          600: '#0f766e',
          700: '#115e59',
          800: '#134e4a',
          900: '#0f3f3b',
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
