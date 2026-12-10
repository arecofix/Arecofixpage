import {
  Component,
  inject,
  OnInit,
  signal,
  effect,
  ChangeDetectorRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  CoursesService,
  Course,
  Module,
  CourseExamQuestion,
} from '@app/core/services/courses.service';
import { ProductMediaService } from '@app/admin/products/services/product-media.service';
import { NotificationService } from '@app/core/services/notification.service';
import { LoggerService } from '@app/core/services/logger.service';

export interface ModuleContent {
  id?: string;
  module_id: string;
  type: 'video' | 'image' | 'document' | 'link' | 'text' | 'exam';
  title?: string;
  url: string;
  metadata?: any;
  order_index: number;
}

@Component({
  selector: 'app-admin-course-materials-page',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './admin-course-materials-page.html',
})
export class AdminCourseMaterialsPage implements OnInit {
  private route = inject(ActivatedRoute);
  private coursesService = inject(CoursesService);
  private mediaService = inject(ProductMediaService);
  private notification = inject(NotificationService);
  private logger = inject(LoggerService);
  private cdr = inject(ChangeDetectorRef);

  courseId = signal<string>('');
  course = signal<Course | null>(null);
  modules = signal<Module[]>([]);

  selectedModule = signal<Module | null>(null);
  contents = signal<ModuleContent[]>([]);

  loading = signal(true);
  loadingContents = signal(false);
  saving = signal(false);
  updatingDrip = signal(false);

  editingExamContent: ModuleContent | null = null;

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.courseId.set(id);
      this.loadData();
    }
  }

  loadData() {
    this.loading.set(true);
    // Load Course metadata
    this.coursesService.getCourseById(this.courseId()).subscribe((res) => {
      if (res.data) this.course.set(res.data);
    });

    // Load Modules
    this.coursesService
      .getModulesByCourseId(this.courseId())
      .subscribe((res) => {
        this.loading.set(false);
        if (res.data) {
          this.modules.set(res.data);
          // Auto select first module if exists
          if (res.data.length > 0) {
            this.selectModule(res.data[0]);
          }
        }
      });
  }

  selectModule(mod: Module) {
    this.selectedModule.set(mod);
    this.loadingContents.set(true);

    this.coursesService.getModuleContents(mod.id!).subscribe((res) => {
      this.loadingContents.set(false);
      this.contents.set(res.data || []);
    });
  }

  // â”€â”€ Drip Content helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  /** Returns true if the module is currently accessible to students */
  isModuleUnlocked(mod: Module | null): boolean {
    if (!mod?.unlock_date) return false;
    return new Date(mod.unlock_date) <= new Date();
  }

  /** Formats an ISO date string to a human-readable local date */
  formatUnlockDate(iso: string | null | undefined): string {
    if (!iso) return '';
    return new Date(iso).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Enable the current module right now */
  enableNow() {
    const mod = this.selectedModule();
    if (!mod?.id) return;
    this.updatingDrip.set(true);
    this.coursesService
      .updateModuleUnlockDate(mod.id, 'now')
      .subscribe((res) => {
        this.updatingDrip.set(false);
        if (res.error) {
          this.notification.showError('Error al habilitar el mÃ³dulo.');
        } else {
          const updated = { ...mod, unlock_date: res.data!.unlock_date };
          this.selectedModule.set(updated);
          this.modules.update((list) =>
            list.map((m) => (m.id === updated.id ? updated : m)),
          );
          this.notification.showSuccess(
            'âœ… MÃ³dulo habilitado para los alumnos.',
          );
        }
      });
  }

  /** Lock the module (remove its unlock_date) */
  lockModule() {
    const mod = this.selectedModule();
    if (!mod?.id) return;
    if (
      !confirm(
        'Â¿QuerÃ©s bloquear este mÃ³dulo? Los alumnos dejarÃ¡n de ver su contenido.',
      )
    )
      return;
    this.updatingDrip.set(true);
    this.coursesService
      .updateModuleUnlockDate(mod.id, null)
      .subscribe((res) => {
        this.updatingDrip.set(false);
        if (res.error) {
          this.notification.showError('Error al bloquear el mÃ³dulo.');
        } else {
          const updated = { ...mod, unlock_date: null };
          this.selectedModule.set(updated);
          this.modules.update((list) =>
            list.map((m) => (m.id === updated.id ? updated : m)),
          );
          this.notification.showSuccess('ðŸ”’ MÃ³dulo bloqueado correctamente.');
        }
      });
  }

  /** Schedule a specific unlock date from datetime-local input */
  scheduleUnlock(event: Event) {
    const mod = this.selectedModule();
    if (!mod?.id) return;
    const input = event.target as HTMLInputElement;
    if (!input.value) return;
    // Convert local datetime-local value to UTC ISO string
    const isoDate = new Date(input.value).toISOString();
    this.updatingDrip.set(true);
    this.coursesService
      .updateModuleUnlockDate(mod.id, isoDate)
      .subscribe((res) => {
        this.updatingDrip.set(false);
        if (res.error) {
          this.notification.showError('Error al programar la fecha.');
        } else {
          const updated = { ...mod, unlock_date: res.data!.unlock_date };
          this.selectedModule.set(updated);
          this.modules.update((list) =>
            list.map((m) => (m.id === updated.id ? updated : m)),
          );
          this.notification.showSuccess(
            `ðŸ“… MÃ³dulo programado: ${this.formatUnlockDate(updated.unlock_date)}`,
          );
        }
      });
  }
  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  addResource(type: 'video' | 'image' | 'document' | 'link' | 'text' | 'exam') {
    const current = this.contents();
    const newResource: ModuleContent = {
      module_id: this.selectedModule()!.id!,
      type,
      title: '',
      url: '',
      order_index: current.length + 1,
    };

    if (type === 'video') newResource.title = 'Nuevo Video';
    else if (type === 'document') newResource.title = 'Nuevo Documento';
    else if (type === 'link') newResource.title = 'Enlace de InterÃ©s';
    else if (type === 'exam') {
      newResource.title = 'Nuevo Examen';
      newResource.url = 'exam';
      newResource.metadata = { passing_score: 60, time_limit_minutes: 15, questions: [] };
    } else newResource.title = 'InformaciÃ³n Importante';

    this.contents.set([...current, newResource]);
  }

  removeResource(index: number) {
    const current = [...this.contents()];
    current.splice(index, 1);
    this.contents.set(current);
  }

  moveUp(index: number) {
    if (index === 0) return;
    const current = [...this.contents()];
    const temp = current[index];
    current[index] = current[index - 1];
    current[index - 1] = temp;
    this.contents.set(current);
  }

  moveDown(index: number) {
    const current = [...this.contents()];
    if (index === current.length - 1) return;
    const temp = current[index];
    current[index] = current[index + 1];
    current[index + 1] = temp;
    this.contents.set(current);
  }

  async uploadFile(event: Event, contentRef: ModuleContent) {
    const input = event.target as HTMLInputElement;
    const file: File | undefined = input?.files?.[0];
    if (!file) return;

    // Validate size (max 50MB)
    const MAX_SIZE = 50 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      this.notification.showError('El archivo supera el tamaÃ±o mÃ¡ximo permitido de 50MB.');
      if (input) input.value = '';
      return;
    }

    // Validate extension
    const allowedExtensions = ['.pdf', '.mp4', '.webm', '.png', '.jpg', '.jpeg', '.zip', '.doc', '.docx'];
    const fileName = file.name.toLowerCase();
    const isAllowed = allowedExtensions.some((ext) => fileName.endsWith(ext));
    if (!isAllowed) {
      this.notification.showError('Formato no permitido. Archivos vÃ¡lidos: PDF, MP4, WebM, PNG, JPG, ZIP, DOC.');
      if (input) input.value = '';
      return;
    }

    this.notification.showSuccess('Subiendo archivo, aguarda un momento...');
    try {
      // Upload to course-materials folder
      const publicUrl = await this.mediaService.uploadFile(
        file,
        'course-materials',
      );

      this.contents.update((current) => {
        const updated = [...current];
        const index = updated.findIndex((c) => c === contentRef);
        if (index !== -1) {
          updated[index].url = publicUrl;
          if (
            updated[index].title === 'Nuevo Documento' ||
            !updated[index].title
          ) {
            updated[index].title = file.name;
          }
        }
        return updated;
      });

      this.notification.showSuccess('Archivo subido correctamente.');
    } catch (err: any) {
      this.logger.error('Failed to upload course material', err);
      this.notification.showError('Error al subir el archivo: ' + err.message);
    }
  }

  async saveContents() {
    const modId = this.selectedModule()?.id;
    if (!modId) return;

    // Validate
    const currentContents = this.contents();
    for (const c of currentContents) {
      if (!c.title || (!c.url && c.type !== 'exam')) {
        this.notification.showError(
          'Todos los recursos deben tener TÃ­tulo y Contenido/URL.',
        );
        return;
      }
    }

    this.saving.set(true);

    try {
      const res = await firstValueFrom(
        this.coursesService.saveModuleContents(modId, currentContents),
      );

      if (res?.error) {
        throw res.error;
      }

      const savedContents = res?.data || [];

      // Now save questions for any exam contents
      for (let i = 0; i < savedContents.length; i++) {
        const savedItem = savedContents[i];
        if (savedItem.type === 'exam' && savedItem.metadata?.questions) {
          const questionsPayload = savedItem.metadata.questions.map(
            (q: any, idx: number) => ({
              question_text: q.question_text,
              options: q.options,
              correct_option_index: q.correct_option_index ?? 0,
              order_index: idx,
            }),
          );

          const qRes = await firstValueFrom(
            this.coursesService.saveExamQuestions(
              savedItem.id,
              questionsPayload,
            ),
          );
          if (qRes?.error) {
            this.logger.error('Failed to save exam questions', qRes.error);
            this.notification.showError(
              'Materiales guardados, pero fallÃ³ al guardar las preguntas del examen.',
            );
            this.saving.set(false);
            return;
          }
        }
      }

      this.notification.showSuccess(
        'Materiales y exÃ¡menes guardados correctamente.',
      );
      this.contents.set(savedContents);
    } catch (err: any) {
      this.notification.showError(
        'Error al guardar materiales: ' + err.message,
      );
    } finally {
      this.saving.set(false);
    }
  }

  // --- Exam Editor Logic ---

  async openExamEditor(content: ModuleContent) {
    if (!content.metadata)
      content.metadata = { passing_score: 60, questions: [] };

    if (content.id) {
      try {
        const res = await firstValueFrom(
          this.coursesService.getExamQuestions(content.id),
        );
        if (res.data && res.data.length > 0) {
          // Ensure correct format and types
          content.metadata.questions = res.data
            .sort((a: any, b: any) => a.order_index - b.order_index)
            .map((q: any) => ({
              question_text: q.question_text,
              options: q.options,
              correct_option_index: Number(q.correct_option_index) || 0,
            }));
        } else {
          content.metadata.questions = content.metadata.questions || [];
        }
      } catch (err) {
        this.logger.error('Error fetching exam questions', err);
        if (!content.metadata.questions) content.metadata.questions = [];
      }
    } else {
      if (!content.metadata.questions) content.metadata.questions = [];
    }

    this.editingExamContent = content;
    this.cdr.detectChanges();
  }

  closeExamEditor() {
    this.editingExamContent = null;
    this.cdr.detectChanges();
  }

  addQuestion() {
    if (!this.editingExamContent) return;
    this.editingExamContent.metadata.questions.push({
      question_text: '',
      options: ['OpciÃ³n 1', 'OpciÃ³n 2'],
      correct_option_index: 0,
    });
  }

  removeQuestion(index: number) {
    if (!this.editingExamContent) return;
    this.editingExamContent.metadata.questions.splice(index, 1);
  }

  addOption(q: any) {
    q.options.push('Nueva OpciÃ³n');
  }

  removeOption(q: any, index: number) {
    q.options.splice(index, 1);
    if (q.correct_option_index >= q.options.length) {
      q.correct_option_index = 0;
    }
  }

  trackOptionChange(q: any, index: number, value: string) {
    q.options[index] = value;
  }
}
