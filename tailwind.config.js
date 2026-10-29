import defaultTheme from 'tailwindcss/defaultTheme';

/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './vendor/laravel/framework/src/Illuminate/Pagination/resources/views/*.blade.php',
        './storage/framework/views/*.php',
        './resources/**/*.blade.php',
        './resources/**/*.js',
        './resources/**/*.vue',
    ],
    theme: {
        extend: {
            colors: {
                metal: {
                    950: '#0a0a0c',
                    900: '#121216',
                    850: '#18181f',
                    800: '#20202a',
                    700: '#2e2e3d',
                    600: '#48485e',
                    accent: '#dc2626', // Crimson Red
                    steel: '#cbd5e1',
                    gold: '#d97706',
                }
            },
            fontFamily: {
                sans: ['Inter', ...defaultTheme.fontFamily.sans],
                display: ['Cinzel', 'Oswald', ...defaultTheme.fontFamily.sans],
                mono: ['JetBrains Mono', ...defaultTheme.fontFamily.mono],
            },
            boxShadow: {
                'crimson': '0 0 25px -5px rgba(220, 38, 38, 0.4)',
                'crimson-lg': '0 0 40px -5px rgba(220, 38, 38, 0.6)',
            }
        },
    },
    plugins: [],
};
