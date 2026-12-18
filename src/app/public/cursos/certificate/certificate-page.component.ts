import {
  Component,
  computed,
  inject,
  OnInit,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CertificatePublicData, CoursesService } from '@app/core/services/courses.service';
import { TenantService } from '@app/core/services/tenant.service';

export type CertificateDetail = CertificatePublicData;

@Component({
  selector: 'app-certificate-page',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="min-h-screen bg-slate-50 dark:bg-slate-900 py-12 px-4">
      @if (loading()) {
        <div class="flex justify-center items-center h-[60vh]">
          <span
            class="loading loading-spinner loading-lg text-emerald-500"
          ></span>
        </div>
      } @else if (!certificate()) {
        <div
          class="flex justify-center items-center h-[60vh] flex-col text-slate-500"
        >
          <i class="fas fa-times-circle text-5xl text-red-400 mb-4"></i>
          <h2 class="text-2xl font-bold text-gray-900 dark:text-white">
            Certificado no encontrado
          </h2>
          <p class="mt-2 text-center max-w-md">
            El código del certificado no es válido o no existe en nuestra base
            de datos.
          </p>
          <button routerLink="/" class="btn btn-primary mt-6">
            Volver al inicio
          </button>
        </div>
      } @else {
        <!-- Botón de volver: la impresión/descarga la provee el visor del PDF -->
        <div class="max-w-5xl mx-auto mb-6 flex justify-between items-center">
          <button routerLink="/academy/mis-cursos" class="btn btn-ghost">
            <i class="fas fa-arrow-left"></i> Volver
          </button>
        </div>

        <!-- Certificado servido por el endpoint PDF oficial -->
        <div
          class="max-w-5xl mx-auto bg-white shadow-2xl border border-slate-200 rounded-3xl overflow-hidden"
        >
          <iframe
            [src]="pdfEndpointUrl()"
            title="Certificado de finalización en PDF"
            class="w-full aspect-[1.414/1] border-0"
          ></iframe>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class CertificatePageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private coursesService = inject(CoursesService);
  public tenantService = inject(TenantService);

  loading = signal(true);
  certificate = signal<CertificateDetail | null>(null);

  readonly pdfEndpointUrl = computed(() => {
    const id = this.certificate()?.id;
    return id ? `/api/academy/certificates/${id}/pdf` : '';
  });

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.coursesService.getCertificate(id).subscribe((res) => {
        // Defensa en profundidad: la RPC 0.6 ya exige status='valid'; se revalida acá.
        const data = res.data;
        if (data && data.status === 'valid' && typeof data.id === 'string') {
          this.certificate.set(data);
        } else {
          this.certificate.set(null);
        }
        this.loading.set(false);
      });
    } else {
      this.loading.set(false);
    }
  }
}
