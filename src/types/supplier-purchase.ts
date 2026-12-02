/** Producto comprado a un proveedor, con las unidades adquiridas por variante. */
export interface SupplierPurchaseItem {
  /** ID del producto del catálogo. Vacío si se registró solo el nombre. */
  productId?: string;
  productName: string;
  /** Unidades adquiridas por color y talla (`color → talla → unidades`). */
  quantities: Record<string, Record<string, number>>;
}

export interface SupplierPurchase {
  id: string;
  supplierId: string;
  /** Fecha de la compra en formato ISO `YYYY-MM-DD`. */
  date: string;
  /** Productos comprados con sus cantidades por variante. */
  items: SupplierPurchaseItem[];
  /** Nombres de los productos comprados (derivado de `items`). */
  productNames: string[];
  /** URL pública del documento adjunto (factura o boleta). */
  documentUrl?: string;
  /** Nombre original del archivo adjunto. */
  documentName?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupplierPurchaseInput {
  supplierId: string;
  date: string;
  items: SupplierPurchaseItem[];
  documentUrl?: string;
  documentName?: string;
  notes?: string;
}
