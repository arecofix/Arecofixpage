import {
    Directive,
    ElementRef,
    HostListener,
    inject,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router } from '@angular/router';

/**
 * Intercepta clics en enlaces con href="#id" y hace scroll suave al elemento
 * sin disparar navegación del Router. Funciona con PathLocationStrategy y
 * HashLocationStrategy (PWA). Respeta ctrl/cmd/shift/alt/middle-click para no
 * romper el comportamiento nativo de "abrir en nueva pestaña".
 */
@Directive({
    selector: 'a[appFragmentScroll], button[appFragmentScroll]',
    standalone: true,
})
export class FragmentScrollDirective {
    private readonly el = inject(ElementRef<HTMLElement>);
    private readonly document = inject(DOCUMENT);
    private readonly router = inject(Router);

    @HostListener('click', ['$event'])
    onClick(event: Event): void {
        if (event instanceof MouseEvent) {
            if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                event.button !== 0
            ) {
                return;
            }
        }

        const rawHref =
            this.el.nativeElement.getAttribute('href') ??
            this.el.nativeElement.getAttribute('data-fragment') ??
            '';

        if (!rawHref.startsWith('#')) return;

        const id = rawHref.slice(1).trim();
        if (!id) return;

        const target = this.document.getElementById(id);

        if (!target) {
            event.preventDefault();
            this.router.navigate([], {
                fragment: id,
                queryParamsHandling: 'preserve',
            });
            return;
        }

        event.preventDefault();

        const prefersReduced =
            this.document.defaultView
                ?.matchMedia?.('(prefers-reduced-motion: reduce)')
                .matches ?? false;

        target.scrollIntoView({
            behavior: prefersReduced ? 'auto' : 'smooth',
            block: 'start',
        });

        if (target instanceof HTMLElement) {
            if (!target.hasAttribute('tabindex')) {
                target.setAttribute('tabindex', '-1');
            }
            target.focus({ preventScroll: true });
        }
    }
}