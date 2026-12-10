import { Injectable, inject } from '@angular/core';
import { StructuredLoggerService } from '@app/core/infrastructure/logging/structured-logger.service';

// Type-safe CSV export interface
export interface CsvExportable {
  [key: string]: string | number | boolean | null | undefined;
}

// Extended interface for entities with specific properties
export interface CsvExportableEntity extends CsvExportable {
  id?: string;
  name?: string;
  slug?: string;
  description?: string;
  price?: number;
  stock?: number;
  category_id?: string;
  brand_id?: string;
  image_url?: string;
  is_active?: boolean;
  is_featured?: boolean;
  sku?: string;
  barcode?: string;
}

export interface CsvImportResult<T> {
  data: Partial<T>[];
  errors: number;
}

@Injectable({
  providedIn: 'root'
})
export class CsvService {
  private logger = inject(StructuredLoggerService);

  /**
   * Export data to CSV with proper type safety
   */
  exportToCsv<T extends CsvExportable>(
    data: T[], 
    filename: string, 
    headers?: (keyof T)[]
  ): void {
    try {
      if (!data || data.length === 0) {
        this.logger.warn('CsvService', 'No data to export');
        return;
      }

      // Use provided headers or extract from first item
      const csvHeaders = headers || (Object.keys(data[0]) as (keyof T)[]);
      
      const csvContent = this.buildCsvContent(data, csvHeaders);
      this.downloadCsv(csvContent, filename);
      
      this.logger.info('CsvService', 'CSV exported successfully', { 
        filename, 
        recordCount: data.length 
      });
    } catch (error) {
      this.logger.error('CsvService', 'Failed to export CSV', error as Error);
      throw error;
    }
  }

  /**
   * Parse CSV file with type safety
   */
  async parse<T>(
    file: File, 
    parser: (values: string[], headers: string[]) => T | null
  ): Promise<CsvImportResult<T>> {
    const endTimer = this.logger.startTimer('CsvService', 'parseCsv');
    
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e: ProgressEvent<FileReader>) => {
        try {
          const rawCsv = e.target?.result as string;
          if (!rawCsv) {
            reject(new Error('Empty file'));
            return;
          }

          // Strip UTF-8 BOM if present (e.g. files exported by Excel or buildCsvContent)
          const csv = rawCsv.replace(/^\uFEFF/, '');
          const delimiter = this.detectDelimiter(csv);
          const records = this.splitCsvRecords(csv, delimiter);

          if (records.length === 0) {
            reject(new Error('Empty file'));
            return;
          }

          const headers = records[0].map((h) => h.trim());
          const data: Partial<T>[] = [];
          let errorCount = 0;

          for (let i = 1; i < records.length; i++) {
            const values = records[i];
            if (values.length === 1 && values[0] === '') continue;

            if (values.length !== headers.length) {
              this.logger.warn('CsvService', `Skipping line ${i + 1}: Column count mismatch`);
              errorCount++;
              continue;
            }

            const item = parser(values, headers);
            if (item) {
              data.push(item);
            } else {
              errorCount++;
            }
          }

          endTimer();
          this.logger.info('CsvService', 'CSV parsed successfully', { 
            recordCount: data.length,
            errors: errorCount
          });
          
          resolve({ data, errors: errorCount });
        } catch (error) {
          endTimer();
          this.logger.error('CsvService', 'Failed to parse CSV', error as Error);
          reject(error);
        }
      };

      reader.onerror = () => {
        endTimer();
        this.logger.error('CsvService', 'File read error');
        reject(new Error('Failed to read file'));
      };

      reader.readAsText(file);
    });
  }

  private buildCsvContent<T extends CsvExportable>(
    data: T[], 
    headers: (keyof T)[]
  ): string {
    const csvContent = [
      headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...data.map(item => {
        return headers.map(header => {
          const value = item[header];
          const safeValue = value === undefined || value === null ? '' : String(value);
          
          // Escape commas, quotes, and newlines
          if (safeValue.includes(',') || safeValue.includes('"') || safeValue.includes('\n')) {
            return `"${safeValue.replace(/"/g, '""')}"`;
          }
          return safeValue;
        }).join(',');
      })
    ].join('\n');

    return csvContent;
  }

  private downloadCsv(csvContent: string, filename: string): void {
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}.csv`);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    URL.revokeObjectURL(url);
  }

  private detectDelimiter(csv: string): ',' | ';' {
    const firstNewline = csv.search(/\r?\n/);
    const headerLine = firstNewline === -1 ? csv : csv.slice(0, firstNewline);
    let inQuotes = false;
    let commas = 0;
    let semicolons = 0;

    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ',') commas++;
        else if (ch === ';') semicolons++;
      }
    }
    return semicolons > commas ? ';' : ',';
  }

  /**
   * RFC-4180-compatible CSV parser supporting quoted multiline fields,
   * escaped quotes (""), and auto-detected ',' or ';' delimiters.
   */
  private splitCsvRecords(csv: string, delimiter: ',' | ';'): string[][] {
    const records: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < csv.length; i++) {
      const char = csv[i];
      const nextChar = csv[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if ((char === '\r' || char === '\n') && !inQuotes) {
        if (char === '\r' && nextChar === '\n') i++;
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell !== '')) {
          records.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        records.push(currentRow);
      }
    }

    return records;
  }
}
