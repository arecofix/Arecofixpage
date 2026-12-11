import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccessibilitySidebarComponent } from './accessibility-sidebar.component';
import { PreferencesService } from '../../services/preferences.service';
import { WawAccessibilityService } from '@app/core/services/waw-accessibility.service';
import { signal } from '@angular/core';
import { of } from 'rxjs';

describe('AccessibilitySidebarComponent', () => {
  let component: AccessibilitySidebarComponent;
  let fixture: ComponentFixture<AccessibilitySidebarComponent>;

  let mockPreferencesService: any;
  let mockWawService: any;

  beforeEach(async () => {
    mockPreferencesService = {
      sidebarOpen$: of(false),
      language$: of('es'),
      theme$: of('light'),
      fontSize$: of(16),
      highContrast$: of(false),
      backgroundOptions: [],
      closeSidebar: jest.fn(),
      toggleSidebar: jest.fn(),
      setLanguage: jest.fn(),
      setTheme: jest.fn(),
      increaseFontSize: jest.fn(),
      decreaseFontSize: jest.fn(),
      toggleHighContrast: jest.fn(),
      resetPreferences: jest.fn(),
    };

    mockWawService = {
      isWawOpen: signal(false),
      isDyslexiaActive: signal(false),
      isBigCursorActive: signal(false),
      isReadingLineActive: signal(false),
      isReadingMaskActive: signal(false),
      isScreenReaderActive: signal(false),
      isAnimationsStopped: signal(false),
      openFullWawPanel: jest.fn().mockResolvedValue(undefined),
      toggleDyslexia: jest.fn().mockResolvedValue(undefined),
      toggleReadingLine: jest.fn().mockResolvedValue(undefined),
      toggleReadingMask: jest.fn().mockResolvedValue(undefined),
      toggleBigCursor: jest.fn().mockResolvedValue(undefined),
      toggleScreenReader: jest.fn().mockResolvedValue(undefined),
      toggleStopAnimations: jest.fn().mockResolvedValue(undefined),
      reset: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AccessibilitySidebarComponent],
      providers: [
        { provide: PreferencesService, useValue: mockPreferencesService },
        { provide: WawAccessibilityService, useValue: mockWawService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccessibilitySidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('debe crearse correctamente', () => {
    expect(component).toBeTruthy();
  });

  it('debe derivar señales correctamente', () => {
    expect(component.sidebarOpen()).toBe(false);
    expect(component.language()).toBe('es');
    expect(component.theme()).toBe('light');
    expect(component.fontSize()).toBe(16);
    expect(component.highContrast()).toBe(false);
  });

  it('toggleTheme debe alternar entre light y dark', () => {
    component.toggleTheme();
    expect(mockPreferencesService.setTheme).toHaveBeenCalledWith('dark');

    // Simulamos que ya estamos en dark
    mockPreferencesService.theme$ = of('dark');
    component.toggleTheme();
    expect(mockPreferencesService.setTheme).toHaveBeenCalledWith('light');
  });

  it('debe cerrar el sidebar con la tecla Escape', () => {
    // Forzamos que el sidebar esté abierto
    mockPreferencesService.sidebarOpen$ = of(true);
    fixture.detectChanges();

    component.onEscape();
    expect(mockPreferencesService.closeSidebar).toHaveBeenCalled();
  });

  it('openFullWawPanel debe cerrar el sidebar y delegar en wawService', async () => {
    const mockEvent = new MouseEvent('click');
    await component.openFullWawPanel(mockEvent);
    expect(mockPreferencesService.closeSidebar).toHaveBeenCalled();
    expect(mockWawService.openFullWawPanel).toHaveBeenCalled();
  });

  it('resetAll debe reiniciar preferencias y WAW', () => {
    component.resetAll();
    expect(mockPreferencesService.resetPreferences).toHaveBeenCalled();
    expect(mockWawService.reset).toHaveBeenCalled();
  });
});