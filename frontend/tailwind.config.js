/** @type {import('tailwindcss').Config} */
import defaultColors from 'tailwindcss/colors'
import plugin from 'tailwindcss/plugin'

// Тема: все цвета интерфейса — CSS-переменные (каналы RGB), значения тёмной и светлой темы — в src/index.css
// (:root = тёмная, html[data-theme="light"] = светлая). Новые компоненты берут только эти токены, никаких #hex в классах.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`
const scale = (prefix, steps) => Object.fromEntries(steps.map((s) => [s, v(`${prefix}-${s}`)]))
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]

// Цвета статусов (зелёный, янтарный, розовый, синий…): в светлой теме шкала «переворачивается»,
// чтобы светлые на тёмном подписи (-300/-400) стали тёмными на светлом (-700/-800) и держали контраст WCAG AA.
const brandRed = {
  50: '#FFF2F1', 100: '#FFE2E0', 200: '#FFC8C5', 300: '#FFA19D', 400: '#F86B65', 500: '#E5322D',
  600: '#D42722', 700: '#BA1E1A', 800: '#941613', 900: '#6E100E', 950: '#420706',
}
const STATUS = {
  red: brandRed,
  emerald: defaultColors.emerald, green: defaultColors.green, amber: defaultColors.amber, yellow: defaultColors.yellow,
  orange: defaultColors.orange, rose: defaultColors.rose, pink: defaultColors.pink, sky: defaultColors.sky,
  purple: defaultColors.purple, violet: defaultColors.violet, indigo: defaultColors.indigo, cyan: defaultColors.cyan,
  teal: defaultColors.teal,
}
const LIGHT_FLIP = { 50: 950, 100: 900, 200: 800, 300: 800, 400: 700, 500: 600, 600: 700, 700: 300, 800: 200, 900: 100, 950: 50 }
const rgb = (hex) => {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ')
}
const statusVars = (light) => {
  const out = {}
  for (const [name, pal] of Object.entries(STATUS)) {
    for (const s of STEPS) out[`--${name}-${s}`] = rgb(pal[light ? LIGHT_FLIP[s] : s])
  }
  return out
}

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Onest', 'sans-serif'],
      },
      borderRadius: {
        'brand': '15px',
      },
      colors: {
        // Смысловые токены темы (значения — src/index.css)
        page: v('page'),          // фон страницы
        panel: v('panel'),        // меню, основные панели и окна
        card: v('card'),          // карточки и поля внутри панелей
        raised: v('raised'),      // наведение, выделенная строка
        sunken: v('sunken'),      // утопленные поля ввода
        line: { DEFAULT: v('line'), strong: v('line-strong') },
        ink: v('ink'),            // основной текст (тёплый)
        bright: v('bright'),      // самый яркий текст: заголовки, суммы (в тёмной — белый, в светлой — графит)
        soft: v('soft'),          // второстепенный текст поярче
        muted: v('muted'),        // подписи
        faint: v('faint'),        // подсказки, неактивное
        accent: { DEFAULT: v('accent'), hover: v('accent-hover'), fg: v('accent-fg'), soft: v('accent-soft'), pale: v('accent-pale') },
        owed: v('owed'),          // «нам должны» — текст, рамки, подложки
        gold: v('gold'),          // сплошная янтарная плашка (текст на ней — graphite)
        debt: v('debt'),          // «мы должны»
        info: { DEFAULT: v('info'), hover: v('info-hover'), fg: v('info-fg') },
        good: v('good'),          // «готово», успех
        whatsapp: { DEFAULT: v('whatsapp'), hover: v('whatsapp-hover') },
        // Постоянная палитра (не зависит от темы):
        // Графит #181B1F, Красный REC #E5322D, Тёплый #F6F0EA, Серый #8A8E94, Белый #FFFFFF
        graphite: {
          DEFAULT: '#181B1F',
          50: '#F6F0EA', 100: '#ECE7E1', 200: '#DDD6CC', 300: '#B5BAC2', 400: '#8A8E94', 500: '#646972',
          600: '#424750', 700: '#2D323A', 800: '#22262D', 850: '#1C2026', 900: '#181B1F', 950: '#0F1115',
        },
        brand: {
          50:  '#FFF2F1', 100: '#FFE2E0', 200: '#FFC8C5', 300: '#FFA19D', 400: '#F86B65',
          500: '#E5322D', // основной красный
          600: '#D42722', 700: '#BA1E1A', 800: '#941613', 900: '#6E100E',
        },
        warm: {
          DEFAULT: '#F6F0EA', 50: '#FDFBF9', 100: '#F6F0EA', 200: '#EAE2D8', 300: '#D9CFC2', 400: '#C2B6A5', 500: '#8A8E94',
        },
        ash: { DEFAULT: '#8A8E94', light: '#ADB1B8', dark: '#585C62' },
        // slate — графитовая шкала, зависит от темы (значения — src/index.css)
        slate: scale('slate', STEPS),
        // blue перенаправлен на красный акцент
        blue: {
          50: '#FFF2F1', 100: '#FFE2E0', 200: '#FFC8C5', 300: '#FFA19D', 400: '#F86B65', 500: '#E5322D',
          600: '#E5322D', 700: '#D42722', 800: '#BA1E1A', 900: '#6E100E', 950: '#420706',
        },
        ...Object.fromEntries(Object.keys(STATUS).map((n) => [n, scale(n, STEPS)])),
      }
    },
  },
  plugins: [
    // light:… — точечная правка только для светлой темы (например, light:bg-slate-700)
    plugin(({ addVariant }) => { addVariant('light', 'html[data-theme="light"] &') }),
    plugin(({ addBase }) => {
      addBase({
        ':root': statusVars(false),
        'html[data-theme="light"]': statusVars(true),
      })
    }),
  ],
}
