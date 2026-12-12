/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          200: '#bae6fd',
          300: '#7dd3fc',
          400: '#38bdf8',
          500: '#0284c7', // Primary Ocean Blue
          600: '#0369a1',
          700: '#075985',
          800: '#0c4a6e',
          900: '#082f49',
        },
        teal: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6', // Pure Teal
          600: '#0d9488',
          700: '#0f766e',
        },
        aqi: {
          good: '#15803d',
          satisfactory: '#65a30d',
          moderate: '#d97706',
          poor: '#ea580c',
          unhealthy: '#dc2626',
          severe: '#881337',
          hazardous: '#7f1d1d',
        },
        bw: {
          canvas: '#f6f8f7',
          surface: '#ffffff',
          muted: '#eff3f2',
          border: '#dde4e2',
          accent: '#0f766e',
          'accent-strong': '#115e59',
          'accent-soft': '#e6f4f1',
          ink: '#0f172a',
          secondary: '#475569',
          subtle: '#64748b',
        },
      },
      boxShadow: {
        'bw-card': '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -10px rgba(15, 23, 42, 0.06)',
        'bw-floating': '0 12px 32px -12px rgba(15, 23, 42, 0.14)',
      },
    },
  },
  plugins: [],
}
