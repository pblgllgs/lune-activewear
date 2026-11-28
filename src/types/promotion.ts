/** Promoción global aplicable automáticamente a todos los productos. */
export interface GlobalPromotion {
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
  updatedAt?: string;
}

export const EMPTY_PROMOTION: GlobalPromotion = {
  active: false,
  percent: 0,
  label: "",
};
