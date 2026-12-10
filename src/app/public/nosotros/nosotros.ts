import { AsyncPipe, NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DomSanitizer, Meta, SafeResourceUrl, Title } from '@angular/platform-browser';
import { map, Observable, tap } from 'rxjs';

import { PreferencesService } from '../../shared/services/preferences.service';
import { CertificateGalleryComponent } from '../../shared/components/certificate-gallery/certificate-gallery.component';
import { AboutPageContent, NOSOTROS_CONTENT } from './nosotros.content';

@Component({
  selector: 'app-nosotros',
  standalone: true,
  imports: [AsyncPipe, NgOptimizedImage, RouterLink, CertificateGalleryComponent],
  templateUrl: './nosotros.html',
  styleUrls: ['./nosotros.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NosotrosComponent {
  private readonly preferencesService = inject(PreferencesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly founderName = 'Ezequiel Enrico Areco';
  readonly founderImage = 'assets/img/portfolio/ezequiel-enrico-areco.jpeg';
  readonly videoPoster = '/assets/img/cursos/profesor.webp';

  videoStarted = false;
  expandedFaqIndex: number | null = null;

  readonly youtubeUrl: SafeResourceUrl =
    this.sanitizer.bypassSecurityTrustResourceUrl(
      'https://www.youtube-nocookie.com/embed/l93eYkGMxsI?start=58&rel=0&autoplay=1&playsinline=1',
    );

  readonly content$: Observable<AboutPageContent> = this.preferencesService.language$.pipe(
    map((language) => (language === 'en' ? NOSOTROS_CONTENT.en : NOSOTROS_CONTENT.es)),
    tap((content) => this.updateSeo(content)),
  );

  playVideo(): void {
    this.videoStarted = true;
  }

  toggleFaq(index: number): void {
    this.expandedFaqIndex = this.expandedFaqIndex === index ? null : index;
  }

  scrollToHistory(event: MouseEvent): void {
    event.preventDefault();
    document.getElementById('about-history')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  private updateSeo(content: AboutPageContent): void {
    this.title.setTitle(content.seoTitle);
    this.meta.updateTag({ name: 'description', content: content.seoDescription });
    this.meta.updateTag({ property: 'og:title', content: content.seoTitle });
    this.meta.updateTag({ property: 'og:description', content: content.seoDescription });
  }
}
