import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PreferencesService } from '@app/shared/services/preferences.service';
import { TRANSLATIONS } from '@app/core/i18n/translations.data';

export { TRANSLATIONS };

@Injectable({
  providedIn: 'root'
})
export class TranslationService {
  private preferencesService = inject(PreferencesService);

  private currentLang = toSignal(this.preferencesService.language$, { initialValue: 'es' });

  public t = computed(() => {
    const lang = this.currentLang() as 'es' | 'en';
    return TRANSLATIONS[lang] || TRANSLATIONS.es;
  });
}
