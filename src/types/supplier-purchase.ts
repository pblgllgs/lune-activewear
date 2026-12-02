/** Producto comprado a un proveedor, con las unidades adquiridas por variante. */
export interface SupplierPurchaseItem {
  /** ID del producto del catálogo. Vacío si se registró solo el nombre. */
  productId?: string;
  productName: string;
  /** Unidades adquiridas por color y talla (`color → talla → unidades`). */
  quantities: Record<string, Record<string, number>>;
}

export type SupplierPurchaseStatus = "draft" | "received";

export interface SupplierPurchase {
  id: string;
  supplierId: string;
  /** Fecha de la compra en formato ISO `YYYY-MM-DD`. */
  date: string;
  /** Productos comprados con sus cantidades por variante. */
  items: SupplierPurchaseItem[];
  /** Nombres de los productos comprados (derivado de `items`). */
  productNames: string[];
  /** `draft` = en ingreso (no afecta stock). `received` = ingresado al stock. */
  status: SupplierPurchaseStatus;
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
  /** Por defecto `draft`: no afecta stock hasta finalizar el ingreso. */
  status?: SupplierPurchaseStatus;
  documentUrl?: string;
  documentName?: string;
  notes?: string;
}
