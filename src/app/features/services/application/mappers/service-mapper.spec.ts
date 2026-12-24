import { Service } from '../../domain/entities/service.entity';
import { ServiceBlock } from '../../domain/entities/service-block.entity';
import { ServiceFeature } from '../../domain/entities/service-feature.entity';
import { ServiceMapper } from './service.mapper';

describe('ServiceMapper', () => {

  it('should map database row to domain Service entity', () => {
    const raw = {
      id: 'svc-123',
      name: 'Auditoría de Sitios web',
      slug: 'auditoria-de-sitios-web',
      base_price: 69000,
      price_currency: 'ARS',
      is_published: true,
      short_description: 'Análisis forense de performance y SEO',
    };

    const entity = ServiceMapper.toEntity(raw);
    expect(entity.id).toBe('svc-123');
    expect(entity.name).toBe('Auditoría de Sitios web');
    expect(entity.basePrice).toBe(69000);
    expect(entity.money.format()).toContain('69.000');
    expect(entity.isPublished).toBe(true);
  });

  it('should preserve explicit base_price null, normalize icon and map category name', () => {
    const entity = ServiceMapper.toEntity({
      id: 'svc-null',
      name: 'Reparación de Televisores',
      slug: 'reparacion-tv',
      base_price: null,
      price: 12345,
      icon: 'fas fa-tv',
      category_name: ' Electrónica ',
      is_published: true,
    });

    expect(entity.basePrice).toBeNull();
    expect(entity.money.format()).toBe('Consultar');
    expect(entity.icon).toBe('fa-tv');
    expect(entity.categoryName).toBe('Electrónica');

    const dto = ServiceMapper.toDto(entity);
    expect(dto.base_price).toBeNull();
    expect(dto.category_name).toBe('Electrónica');
    expect(dto.price_formatted).toBe('Consultar');
  });

  it('should treat legacy zero base_price as Consultar', () => {
    const entity = ServiceMapper.toEntity({
      id: 'svc-zero',
      name: 'Servicio sin precio',
      slug: 'servicio-sin-precio',
      base_price: 0,
      price: 0,
    });

    expect(entity.basePrice).toBeNull();
    expect(entity.money.format()).toBe('Consultar');
  });

  it('should normalize invalid or incomplete icon values back to the fallback', () => {
    const entity = ServiceMapper.toEntity({
      id: 'svc-icon',
      name: 'Servicio sin ícono',
      slug: 'servicio-sin-icono',
      icon: 'fa-',
    });

    expect(entity.icon).toBe('fa-tools');
  });

  it('should use stored canonical URL and exclude disabled blocks in public DTO', () => {
    const service = new Service({
      id: 'svc-1',
      name: 'Servicio',
      slug: 'servicio',
      short_description: 'Descripción',
      base_price: 1000,
      canonical_url: 'https://arecofix.com.ar/servicios/servicio',
    });
    const blocks = [
      new ServiceBlock({
        id: 'b-1',
        owner_type: 'service',
        owner_id: 'svc-1',
        block_type: 'hero',
        content: { title: 'Hero' },
        is_enabled: true,
      }),
      new ServiceBlock({
        id: 'b-2',
        owner_type: 'service',
        owner_id: 'svc-1',
        block_type: 'faq',
        content: { title: 'FAQ' },
        is_enabled: false,
      }),
    ];

    const publicDto = ServiceMapper.toPublicDto(service, [], blocks, 'https://arecofix.com.ar');

    expect(publicDto.canonical_url).toBe('https://arecofix.com.ar/servicios/servicio');
    expect(publicDto.blocks).toHaveLength(1);
    expect(publicDto.blocks[0].block_type).toBe('hero');
  });

  it('should generate valid Schema.org JSON-LD graph with Service, LocalBusiness and Breadcrumbs', () => {
    const service = new Service({
      id: 'svc-123',
      name: 'Auditoría de Sitios Web',
      slug: 'auditoria-de-sitios-web',
      base_price: 69000,
      short_description: 'Optimización y análisis de software',
      is_published: true,
    });

    const features = [
      new ServiceFeature({ id: 'f-1', service_id: 'svc-123', label: 'Velocidad' }),
    ];

    const blocks = [
      new ServiceBlock({
        id: 'b-1',
        owner_type: 'service',
        owner_id: 'svc-123',
        block_type: 'hero',
        content: { title: 'Hero' },
        is_enabled: true,
      }),
    ];

    const publicDto = ServiceMapper.toPublicDto(service, features, blocks, 'https://arecofix.com.ar');

    expect(publicDto.schema_org).toBeDefined();
    expect(publicDto.schema_org['@context']).toBe('https://schema.org');
    expect(publicDto.schema_org['@graph']).toBeDefined();

    const graph = publicDto.schema_org['@graph'];
    const serviceNode = graph.find((n: any) => n['@type'] === 'Service');
    const breadcrumbNode = graph.find((n: any) => n['@type'] === 'BreadcrumbList');

    expect(serviceNode).toBeDefined();
    expect(serviceNode.name).toBe('Auditoría de Sitios Web');
    expect(serviceNode.provider['@type']).toBe('LocalBusiness');
    expect(serviceNode.offers.price).toBe(69000);

    expect(breadcrumbNode).toBeDefined();
    expect(breadcrumbNode.itemListElement.length).toBe(3);
    expect(breadcrumbNode.itemListElement[1].name).toBe('Servicios');
  });

});
