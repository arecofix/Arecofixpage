import { TestBed } from '@angular/core/testing';
import { CsvService } from './csv.service';
import { StructuredLoggerService } from '@app/core/infrastructure/logging/structured-logger.service';

describe('CsvService', () => {
  let service: CsvService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CsvService,
        {
          provide: StructuredLoggerService,
          useValue: {
            startTimer: () => jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
          },
        },
      ],
    });
    service = TestBed.inject(CsvService);
  });

  it('should parse CSV with UTF-8 BOM, quoted headers, and multiline quoted values', async () => {
    const csvContent =
      '\uFEFF"id","title","description","price"\n' +
      '"p-1","Modulo A10","Linea 1\nLinea 2","15000.00 ARS"\n' +
      '"p-2","Pin Carga","Original, con flex","3500.00 ARS"';

    const file = new File([csvContent], 'catalog.csv', { type: 'text/csv' });

    const result = await service.parse<Record<string, string>>(file, (values, headers) => {
      const row: Record<string, string> = {};
      headers.forEach((h, i) => (row[h] = values[i]));
      return row;
    });

    expect(result.errors).toBe(0);
    expect(result.data).toHaveLength(2);
    expect(result.data[0]).toEqual({
      id: 'p-1',
      title: 'Modulo A10',
      description: 'Linea 1\nLinea 2',
      price: '15000.00 ARS',
    });
    expect(result.data[1]['description']).toBe('Original, con flex');
  });

  it('should auto-detect semicolon delimiter from Argentine/Spanish Excel exports', async () => {
    const csvContent = 'id;title;price;stock\np-1;Bateria Moto G8;12000;5';
    const file = new File([csvContent], 'excel.csv', { type: 'text/csv' });

    const result = await service.parse<Record<string, string>>(file, (values, headers) => {
      const row: Record<string, string> = {};
      headers.forEach((h, i) => (row[h] = values[i]));
      return row;
    });

    expect(result.errors).toBe(0);
    expect(result.data[0]).toEqual({
      id: 'p-1',
      title: 'Bateria Moto G8',
      price: '12000',
      stock: '5',
    });
  });
});
