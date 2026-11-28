/** Promoción global aplicable automáticamente a todos los productos. */
export interface GlobalPromotion {
  id: string;
  /** Si la promoción está activa. */
  active: boolean;
  /** Porcentaje de descuento (1-100). */
  percent: number;
  /** Motivo o evento (ej. "Black Friday", "Cyber Day"). */
  label: string;
  /** Inicio de vigencia (YYYY-MM-DD), opcional. */
  startsAt?: string;
  /** Fin de vigencia (YYYY-MM-DD), opcional. */
  endsAt?: string;
  /** Muestra un aviso flotante en el inicio cuando la promoción está vigente. */
  floatingNoticeEnabled?: boolean;
  /** Texto del aviso flotante (ej. "- 10% BLACK FRIDAY"). */
  floatingNoticeText?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type Promotion = GlobalPromotion;

export interface PromotionInput {
  active: boolean;
  percent: number;
  label: string;
  startsAt?: string;
  endsAt?: string;
  floatingNoticeEnabled?: boolean;
  floatingNoticeText?: string;
}

export const EMPTY_PROMOTION: GlobalPromotion = {
  id: "",
  active: false,
  percent: 0,
  label: "",
  floatingNoticeEnabled: false,
  floatingNoticeText: "",
};
