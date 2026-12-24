import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminServicesPage } from './admin-services-page';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';

describe('AdminServicesPage', () => {
  let component: AdminServicesPage;
  let fixture: ComponentFixture<AdminServicesPage>;
  let mockServicesApp: any;

  beforeEach(async () => {
    mockServicesApp = {
      getPaginatedServices: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'svc-1',
            name: 'Auditoría de Sitios web',
            slug: 'auditoria-de-sitios-web',
            price_formatted: '$ 69.000,00',
            duration_minutes: 60,
            is_published: true,
          },
        ],
        total: 1,
      }),
      deleteService: jest.fn().mockResolvedValue(undefined),
      duplicateService: jest.fn().mockResolvedValue({ id: 'svc-copy' }),
    };

    await TestBed.configureTestingModule({
      imports: [AdminServicesPage],
      providers: [
        { provide: ServicesApplicationService, useValue: mockServicesApp },
        { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminServicesPage);
    component = fixture.componentInstance;
  });

  it('should load services on initialization', async () => {
    fixture.detectChanges();
    await component.loadServices();

    expect(mockServicesApp.getPaginatedServices).toHaveBeenCalled();
    expect(component.services().length).toBe(1);
    expect(component.services()[0].name).toBe('Auditoría de Sitios web');
  });

  it('should filter by publication status', async () => {
    fixture.detectChanges();
    component.onFilterStatusChange('published');

    expect(component.filterStatus()).toBe('published');
    expect(mockServicesApp.getPaginatedServices).toHaveBeenCalledWith(
      expect.objectContaining({ isPublished: true })
    );
  });

  it('should load status counts', async () => {
    mockServicesApp.getPaginatedServices.mockImplementation((options?: { isPublished?: boolean }) => {
      if (options?.isPublished === true) {
        return Promise.resolve({ data: [], total: 3 });
      }
      if (options?.isPublished === false) {
        return Promise.resolve({ data: [], total: 2 });
      }
      return Promise.resolve({ data: [], total: 5 });
    });

    await component.loadCounts();

    expect(component.counts()).toEqual({ all: 5, published: 3, draft: 2 });
  });

  it('should expose an error state when loading services fails', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockServicesApp.getPaginatedServices.mockRejectedValueOnce(new Error('Network error'));

    await component.loadServices();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('No se pudieron cargar los servicios. Intentá nuevamente.');
    expect(component.services()).toEqual([]);
    errorSpy.mockRestore();
  });

  it('should debounce search changes before loading services', () => {
    jest.useFakeTimers();
    mockServicesApp.getPaginatedServices.mockClear();
    component.search.set('tv');

    component.onSearchChange();

    expect(mockServicesApp.getPaginatedServices).not.toHaveBeenCalled();
    jest.advanceTimersByTime(299);
    expect(mockServicesApp.getPaginatedServices).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockServicesApp.getPaginatedServices).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'tv', page: 1 })
    );
    jest.useRealTimers();
  });

  it('should format durations and normalize icons', () => {
    expect(component.durationLabel(null)).toBe('Sin definir');
    expect(component.durationLabel(45)).toBe('45 min');
    expect(component.durationLabel(90)).toBe('1 h 30 min');
    expect(component.durationLabel(120)).toBe('2 h');
    expect(component.durationLabel(2880)).toBe('2 d');
    expect(component.serviceIcon({ icon: 'fas fa-tv' } as never)).toBe('fa-tv');
    expect(component.serviceIcon({ icon: 'fa-' } as never)).toBe('fa-tools');
  });
});
