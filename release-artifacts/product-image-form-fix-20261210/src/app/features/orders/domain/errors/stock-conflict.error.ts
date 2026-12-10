export interface StockConflict {
  productId: string;
  productName: string;
  requested: number;
  available: number;
}

export class StockConflictError extends Error {
  readonly conflicts: StockConflict[];

  constructor(conflicts: StockConflict[]) {
    super(`Stock conflict detected for ${conflicts.length} item(s)`);
    this.name = 'StockConflictError';
    this.conflicts = conflicts;
    Object.setPrototypeOf(this, StockConflictError.prototype);
  }
}
