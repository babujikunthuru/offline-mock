/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: 'rgb(var(--color-accent-soft) / <alpha-value>)',
          100: 'rgb(var(--color-accent-soft) / <alpha-value>)',
          500: 'rgb(var(--color-accent) / <alpha-value>)',
          600: 'rgb(var(--color-accent) / <alpha-value>)',
          700: 'rgb(var(--color-accent) / <alpha-value>)',
          800: 'rgb(var(--color-accent) / <alpha-value>)',
          900: 'rgb(var(--color-accent) / <alpha-value>)',
        },
        navy: {
          900: 'rgb(var(--color-page) / <alpha-value>)',
          800: 'rgb(var(--color-surface) / <alpha-value>)',
        },
        teal: {
          500: 'rgb(var(--color-cyan) / <alpha-value>)',
          600: 'rgb(var(--color-cyan) / <alpha-value>)',
        },
        success: {
          50: 'rgb(var(--color-success-soft) / <alpha-value>)',
          700: 'rgb(var(--color-success) / <alpha-value>)',
          800: 'rgb(var(--color-success) / <alpha-value>)',
        },
        warning: {
          50: 'rgb(var(--color-warning-soft) / <alpha-value>)',
          700: 'rgb(var(--color-warning) / <alpha-value>)',
          900: 'rgb(var(--color-warning) / <alpha-value>)',
        },
        danger: {
          50: 'rgb(var(--color-danger-soft) / <alpha-value>)',
          700: 'rgb(var(--color-danger) / <alpha-value>)',
          900: 'rgb(var(--color-danger) / <alpha-value>)',
        },
      },
      borderRadius: {
        card: '1rem',
        'card-lg': '1.5rem',
      },
      boxShadow: {
        focus: '0 0 0 3px rgb(15 118 110 / 35%)',
        card: '0 12px 32px rgb(2 8 23 / 18%)',
      },
      ringColor: {
        DEFAULT: '#0f766e',
      },
    },
  },
  plugins: [],
}
