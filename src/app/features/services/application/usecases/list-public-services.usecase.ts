import { ServiceRepository } from '../../domain/repositories/service.repository';
import { ServiceDto } from '../../domain/dtos/service.dto';
import { ServiceMapper } from '../mappers/service.mapper';

export class ListPublicServicesUseCase {
  constructor(private serviceRepo: ServiceRepository) {}

  async execute(): Promise<ServiceDto[]> {
    const services = await this.serviceRepo.getPublicList();

    return Promise.all(
      services.map(async service => {
        let features: string[] = [];
        try {
          const rows = await this.serviceRepo.getFeatures(service.id);
          features = rows.map(f => f.label).filter(label => !!label.trim());
        } catch (err) {
          console.warn(`No se pudieron cargar características del servicio ${service.id}:`, err);
        }
        return ServiceMapper.toDto(service, service.categoryName || undefined, features);
      })
    );
  }
}
