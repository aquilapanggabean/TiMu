/**
 * Enables 1-click demo presets, demo CTAs, and offline local demo fallback.
 * - Localhost dev (`npm run dev`): enabled automatically (`import.meta.env.DEV === true`).
 * - Production build (`npm run build`): strictly disabled (`false`) and tree-shaken out,
 *   unless explicitly overridden with `VITE_ENABLE_DEMO_MODE=true`.
 */
export const IS_DEMO_MODE: boolean =
  import.meta.env.VITE_ENABLE_DEMO_MODE === 'true'
    ? true
    : import.meta.env.VITE_ENABLE_DEMO_MODE === 'false'
    ? false
    : import.meta.env.DEV;
