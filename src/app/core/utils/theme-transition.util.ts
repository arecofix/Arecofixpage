// src/app/core/utils/theme-transition.util.ts

/** ¿El usuario prefiere movimiento reducido? */
export function prefersReducedMotion(): boolean {
    return (
        typeof window !== 'undefined' &&
        !!window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

/**
 * Estado oscuro actual leído del DOM.
 * Es la fuente de verdad porque tu PreferencesService ya aplica la clase
 * `dark` al <html> (incluido el caso `'system'` resuelto por el SO).
 */
export function isCurrentlyDark(): boolean {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
}

// ------------------------------------------------------------------
// View Transitions API typing (aún no está en lib.dom en todos los TS)
// ------------------------------------------------------------------
type VT = {
    ready: Promise<void>;
    finished: Promise<void>;
    updateCallbackDone: Promise<void>;
};
type DocWithVT = Document & {
    startViewTransition?: (cb: () => void | Promise<void>) => VT;
};

/**
 * Ejecuta `update` (cambio de tema) con un circular reveal desde (x, y).
 * - Fallback limpio si no hay View Transitions o prefers-reduced-motion.
 * - Radio calculado con Math.hypot hasta la esquina más lejana.
 *
 * IMPORTANTE: `update` debe mutar el DOM de forma SÍNCRONA (tu
 * PreferencesService.setTheme lo hace), porque el navegador captura el
 * "nuevo snapshot" justo después de que el callback retorne.
 */
export function withCircularReveal(x: number, y: number, update: () => void): void {
    const doc = document as DocWithVT;

    if (prefersReducedMotion() || typeof doc.startViewTransition !== 'function') {
        update();
        return;
    }

    const maxX = Math.max(x, window.innerWidth - x);
    const maxY = Math.max(y, window.innerHeight - y);
    const radius = Math.hypot(maxX, maxY);

    const root = document.documentElement;
    root.style.setProperty('--reveal-x', `${x}px`);
    root.style.setProperty('--reveal-y', `${y}px`);
    root.style.setProperty('--reveal-radius', `${radius}px`);

    const transition = doc.startViewTransition(update);

    transition.finished.finally(() => {
        root.style.removeProperty('--reveal-x');
        root.style.removeProperty('--reveal-y');
        root.style.removeProperty('--reveal-radius');
        root.style.removeProperty('--reveal-duration');
    });
}