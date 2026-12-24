import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BlocksEditorComponent } from './blocks-editor.component';
import { ServicesApplicationService } from '@app/features/services/application/services/services-application.service';

describe('BlocksEditorComponent', () => {
  let component: BlocksEditorComponent;
  let fixture: ComponentFixture<BlocksEditorComponent>;
  let mockServicesApp: any;

  beforeEach(async () => {
    mockServicesApp = {
      getBlocks: jest.fn().mockResolvedValue([]),
      upsertBlocks: jest.fn().mockResolvedValue([]),
      deleteBlock: jest.fn().mockResolvedValue(undefined),
      reorderBlocks: jest.fn().mockResolvedValue(undefined),
      submitLead: jest.fn().mockResolvedValue({ id: '1' }),
      getPublicServices: jest.fn().mockResolvedValue([]),
    };

    await TestBed.configureTestingModule({
      imports: [BlocksEditorComponent],
      providers: [
        provideRouter([]),
        { provide: ServicesApplicationService, useValue: mockServicesApp },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BlocksEditorComponent);
    component = fixture.componentInstance;
    component.ownerType = 'service';
    component.ownerId = 'svc-123';
  });

  it('should initialize and add a new Hero block', () => {
    fixture.detectChanges();

    component.addBlock('hero');
    expect(component.blocks().length).toBe(1);
    expect(component.blocks()[0].block_type).toBe('hero');
    expect(component.blocks()[0].content['title']).toBe('Título Destacado');
  });

  it('should toggle block enabled status', () => {
    fixture.detectChanges();
    component.addBlock('features');

    expect(component.blocks()[0].is_enabled).toBe(true);
    component.toggleBlockEnabled(0);
    expect(component.blocks()[0].is_enabled).toBe(false);
  });

  it('should switch preview modes (split, editor, preview)', () => {
    expect(component.previewMode()).toBe('split');
    component.previewMode.set('preview');
    expect(component.previewMode()).toBe('preview');
    component.previewMode.set('editor');
    expect(component.previewMode()).toBe('editor');
  });

  it('should normalize legacy service_list limit and apply hero image fallback on init', () => {
    component.ownerId = 'temp';
    component.heroImageUrl = 'https://cdn.arecofix.com.ar/hero.jpg';
    component.initialBlocks = [
      {
        id: '',
        owner_type: 'service',
        owner_id: 'temp',
        block_type: 'hero',
        content: { title: 'Hero' },
        order_index: 0,
        is_enabled: true,
      },
      {
        id: '',
        owner_type: 'service',
        owner_id: 'temp',
        block_type: 'service_list',
        content: { limit: 4 },
        order_index: 1,
        is_enabled: true,
      },
    ];

    fixture.detectChanges();

    const [hero, serviceList] = component.blocks();
    expect(hero.content['imageUrl']).toBe('https://cdn.arecofix.com.ar/hero.jpg');
    expect(serviceList.content['maxItems']).toBe(4);
    expect(serviceList.content['limit']).toBeUndefined();
  });

  it('should emit pending blocks immediately without DB calls for temp owner', () => {
    component.ownerId = 'temp';
    fixture.detectChanges();

    const emitted: unknown[] = [];
    component.blocksChange.subscribe(blocks => emitted.push(blocks));

    component.addBlock('hero');

    expect(mockServicesApp.getBlocks).not.toHaveBeenCalled();
    expect(mockServicesApp.upsertBlocks).not.toHaveBeenCalled();
    expect(emitted).toHaveLength(1);
    expect((emitted[0] as Array<{ block_type: string }>)[0].block_type).toBe('hero');
  });
});
