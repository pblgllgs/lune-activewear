export type OrderStatus = "pendiente" | "aprobada" | "rechazada" | "pagado" | "enviado";

/** Estados que representan una venta confirmada (stock descontado cuando aplica). */
export const SALE_STATUSES: readonly OrderStatus[] = ["aprobada", "pagado", "enviado"];

export interface OrderItem {
  productId: string;
  name: string;
  image?: string;
  size: string;
  color: string;
  qty: number;
  price: number;
}

export interface OrderCustomer {
  name: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
}

export interface Order {
  id: string;
  code: string;
  status: OrderStatus;
  customer: OrderCustomer;
  /** Correo normalizado (minúsculas) para que la clienta encuentre sus pedidos. */
  customerEmail?: string;
  /** UID de Firebase si la compra se hizo con sesión iniciada. */
  userId?: string;
  items: OrderItem[];
  /** Suma de los productos antes de descuentos de cupón (ya con promoción aplicada). */
  subtotal: number;
  /** Monto descontado por la promoción global (pesos). */
  promotionDiscount?: number;
  /** Motivo/evento de la promoción global (ej. "Black Friday"). */
  promotionLabel?: string;
  /** Porcentaje de la promoción global aplicada. */
  promotionPercent?: number;
  /** Monto descontado por el cupón (pesos). */
  discount?: number;
  coupon?: string;
  notes?: string;
  /** `true` cuando la venta se confirmó y se descontó el stock. */
  stockApplied: boolean;
  /** Origen de la orden: compra web o registro manual del admin (WhatsApp, etc.). */
  source?: "web" | "manual";
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  paidAt?: string;
  paidBy?: string;
  shippedAt?: string;
  shippedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectionReason?: string;
  /** Número de seguimiento del envío (courier). Se envía en el correo de «enviado». */
  trackingNumber?: string;
  /** Proveedor de envío (`Chilexpress`, `Starken`…). Se muestra junto al seguimiento. */
  carrier?: string;
  /** Correos enviados, por evento (`confirmation`, `pagado`, `enviado`…). */
  emails?: Record<string, OrderEmailState>;
}

export interface OrderEmailState {
  sentAt?: string;
  messageId?: string;
  to?: string;
  by?: string;
}

export interface CreateOrderInput {
  customer: OrderCustomer;
  items: OrderItem[];
  subtotal: number;
  promotionDiscount?: number;
  promotionLabel?: string;
  promotionPercent?: number;
  discount?: number;
  coupon?: string;
  notes?: string;
  /** UID de la clienta si tiene sesión; ausente en compras de invitada. */
  userId?: string;
}

export interface CreateManualOrderInput {
  customer: OrderCustomer;
  items: OrderItem[];
  subtotal?: number;
  discount?: number;
  coupon?: string;
  notes?: string;
  status: OrderStatus;
  /** Número de seguimiento (solo si el estado es «enviado»). */
  trackingNumber?: string;
  /** Proveedor de envío (solo si el estado es «enviado»). */
  carrier?: string;
  /** Correo del admin que registra la orden. */
  adminEmail: string;
}

export interface UpdateOrderInput {
  customer: OrderCustomer;
  /** Solo se aplica cuando la orden está pendiente. */
  items?: OrderItem[];
  subtotal?: number;
  discount?: number;
  coupon?: string;
  notes?: string;
}
