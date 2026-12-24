import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { PublicHomePage } from './public-home-page';
import { PreferencesService } from '../../shared/services/preferences.service';
import { ContactService } from '@app/core/services/contact.service';
import { NotificationService } from '@app/core/services/notification.service';
import { AnalyticsService } from '@app/core/services/analytics.service';

describe('PublicHomePage', () => {
  let component: PublicHomePage;
  let contactService: { createMessage: jest.Mock };
  let notifications: { showSuccess: jest.Mock; showError: jest.Mock };
  let analytics: { capture: jest.Mock };
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(async () => {
    contactService = { createMessage: jest.fn().mockResolvedValue({ error: null }) };
    notifications = { showSuccess: jest.fn(), showError: jest.fn() };
    analytics = { capture: jest.fn() };
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await TestBed.configureTestingModule({
      imports: [PublicHomePage],
      providers: [
        provideRouter([]),
        { provide: PreferencesService, useValue: { language$: of('es') } },
        { provide: ContactService, useValue: contactService },
        { provide: NotificationService, useValue: notifications },
        { provide: AnalyticsService, useValue: analytics },
      ],
    })
      .overrideComponent(PublicHomePage, { set: { template: '' } })
      .compileComponents();

    component = TestBed.createComponent(PublicHomePage).componentInstance;
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  function prepareQuote(): void {
    component.selectedProblem.set('web');
    component.selectedSize.set('mvp');
    component.phoneInput.set('11 2596 0900');
  }

  it('emits generate_lead after a successful quote without PII', async () => {
    prepareQuote();

    await component.submitQuote();

    expect(notifications.showSuccess).toHaveBeenCalled();
    expect(component.currentStep()).toBe(4);
    expect(analytics.capture).toHaveBeenCalledWith('generate_lead', {
      form_name: 'home_quote',
      method: 'quote_wizard',
      lead_source: 'home',
      project_type: 'web',
      project_size: 'mvp',
    });
    const payload = analytics.capture.mock.calls[0][1];
    expect(JSON.stringify(payload)).not.toContain('11 2596 0900');
  });

  it('does not emit generate_lead when the lead cannot be sent', async () => {
    contactService.createMessage.mockResolvedValue({ error: { message: 'insert failed' } });
    prepareQuote();

    await component.submitQuote();

    expect(component.submitError()).toBeTruthy();
    expect(analytics.capture).not.toHaveBeenCalled();
  });
});
