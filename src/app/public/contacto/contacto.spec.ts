import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ContactoComponent } from './contacto';
import { PreferencesService } from '../../shared/services/preferences.service';
import { ContactService } from '@app/core/services/contact.service';
import { SeoService } from '@app/core/services/seo.service';
import { AnalyticsService } from '@app/core/services/analytics.service';

describe('ContactoComponent', () => {
  let component: ContactoComponent;
  let contactService: { createMessage: jest.Mock };
  let analytics: { capture: jest.Mock };

  beforeEach(async () => {
    contactService = { createMessage: jest.fn().mockResolvedValue({ error: null }) };
    analytics = { capture: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [ContactoComponent],
      providers: [
        provideRouter([]),
        { provide: PreferencesService, useValue: { language$: of('es') } },
        { provide: ContactService, useValue: contactService },
        { provide: SeoService, useValue: { setPageData: jest.fn() } },
        { provide: AnalyticsService, useValue: analytics },
      ],
    })
      .overrideComponent(ContactoComponent, { set: { template: '' } })
      .compileComponents();

    component = TestBed.createComponent(ContactoComponent).componentInstance;
  });

  function fillValidForm(): void {
    component.contactForm.setValue({
      name: 'Alumno Test',
      email: 'alumno@example.com',
      phone: '11 2596 0900',
      subject: 'cursos',
      message: 'Consulta de prueba',
      terms: true,
    });
  }

  it('emits generate_lead on successful submit without PII', async () => {
    fillValidForm();

    component.onSubmit();
    await Promise.resolve();
    await Promise.resolve();

    expect(contactService.createMessage).toHaveBeenCalled();
    expect(component.showSuccess).toBe(true);
    expect(analytics.capture).toHaveBeenCalledWith('generate_lead', {
      form_name: 'contact',
      method: 'form',
      lead_source: 'contact_page',
    });
    const payload = analytics.capture.mock.calls[0][1];
    expect(JSON.stringify(payload)).not.toContain('alumno@example.com');
    expect(JSON.stringify(payload)).not.toContain('11 2596 0900');
  });

  it('does not emit generate_lead when the backend returns an error', async () => {
    contactService.createMessage.mockResolvedValue({ error: { message: 'insert failed' } });
    fillValidForm();

    component.onSubmit();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(component.showError).toBe(true);
    expect(analytics.capture).not.toHaveBeenCalled();
  });
});
