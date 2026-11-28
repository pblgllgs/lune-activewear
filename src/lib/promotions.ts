import { doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { logAudit } from "@/lib/audit";
import { EMPTY_PROMOTION, type GlobalPromotion } from "@/types/promotion";

const DOC_ID = "promotion";

function promotionDoc() {
  if (!db) throw new Error("Firebase no está configurado.");
  return doc(db, "settings", DOC_ID);
}

const clampPercent = (value: unknown): number => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
};

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const dateStr = (value: unknown): string | undefined => {
  const s = str(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};

export function normalizePromotion(data: Record<string, unknown> | undefined | null): GlobalPromotion {
  if (!data) return { ...EMPTY_PROMOTION };
  const percent = clampPercent(data.percent);
  const label = str(data.label).slice(0, 80);
  const startsAt = dateStr(data.startsAt);
  const endsAt = dateStr(data.endsAt);
  return {
    active: data.active === true && percent > 0 && Boolean(label),
    percent,
    label,
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    ...(str(data.updatedAt) ? { updatedAt: str(data.updatedAt) } : {}),
  };
}

/** Indica si la promoción está activa y vigente en la fecha dada. */
export function isPromotionActive(
  promo: GlobalPromotion | null | undefined,
  now: Date = new Date()
): promo is GlobalPromotion & { active: true } {
  if (!promo?.active || promo.percent <= 0 || !promo.label) return false;
  if (promo.startsAt) {
    const start = new Date(`${promo.startsAt}T00:00:00`);
    if (Number.isFinite(start.getTime()) && now < start) return false;
  }
  if (promo.endsAt) {
    const end = new Date(`${promo.endsAt}T23:59:59.999`);
    if (Number.isFinite(end.getTime()) && now > end) return false;
  }
  return true;
}

/** Precio con la promoción global aplicada (redondeado a peso). */
export function applyPromotionPrice(price: number, promo: GlobalPromotion | null | undefined): number {
  if (!isPromotionActive(promo)) return price;
  if (!Number.isFinite(price) || price <= 0) return price;
  const discounted = Math.round(price * (1 - promo.percent / 100));
  return Math.max(0, Math.min(price, discounted));
}

/** Monto descontado por la promoción global sobre un precio unitario. */
export function promotionDiscountAmount(
  price: number,
  promo: GlobalPromotion | null | undefined
): number {
  if (!isPromotionActive(promo)) return 0;
  return Math.max(0, price - applyPromotionPrice(price, promo));
}

export async function getPromotion(): Promise<GlobalPromotion> {
  if (!db) return { ...EMPTY_PROMOTION };
  try {
    const snap = await getDoc(promotionDoc());
    if (!snap.exists()) return { ...EMPTY_PROMOTION };
    return normalizePromotion(snap.data() as Record<string, unknown>);
  } catch (error) {
    console.warn("No se pudo leer la promoción global.", error);
    return { ...EMPTY_PROMOTION };
  }
}

/** Escucha la promoción global en tiempo real. */
export function subscribePromotion(onChange: (promo: GlobalPromotion) => void): () => void {
  if (!db) {
    onChange({ ...EMPTY_PROMOTION });
    return () => {};
  }
  return onSnapshot(
    promotionDoc(),
    (snap) => {
      onChange(snap.exists() ? normalizePromotion(snap.data() as Record<string, unknown>) : { ...EMPTY_PROMOTION });
    },
    (error) => {
      console.warn("No se pudo escuchar la promoción global.", error);
      onChange({ ...EMPTY_PROMOTION });
    }
  );
}

export interface PromotionInput {
  active: boolean;
  percent: number;
  label: string;
  startsAt?: string;
  endsAt?: string;
}

export async function savePromotion(input: PromotionInput): Promise<GlobalPromotion> {
  const percent = clampPercent(input.percent);
  const label = str(input.label).slice(0, 80);
  const startsAt = dateStr(input.startsAt);
  const endsAt = dateStr(input.endsAt);
  const active = input.active === true;

  if (active) {
    if (!label) throw new Error("Escribe el motivo o evento de la promoción.");
    if (percent <= 0 || percent > 100) throw new Error("El porcentaje debe estar entre 1 y 100.");
    if (startsAt && endsAt && startsAt > endsAt) {
      throw new Error("La fecha de inicio no puede ser posterior a la fecha de término.");
    }
  }

  const payload: GlobalPromotion = {
    active: active && percent > 0 && Boolean(label),
    percent,
    label,
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(promotionDoc(), payload, { merge: false });

  void logAudit({
    action: "settings.promotion",
    entity: "settings",
    entityId: "promotion",
    entityLabel: "Promoción global",
    summary: payload.active
      ? `Activó la promoción global «${payload.label}» (${payload.percent}%).`
      : "Desactivó la promoción global.",
    changes: {
      active: { after: payload.active },
      percent: { after: payload.percent },
      label: { after: payload.label || null },
      startsAt: { after: payload.startsAt || null },
      endsAt: { after: payload.endsAt || null },
    },
  });

  return payload;
}

// --- Store singleton para useSyncExternalStore ---
let promotionState: GlobalPromotion = { ...EMPTY_PROMOTION };
const promotionListeners = new Set<() => void>();
let promotionUnsub: (() => void) | null = null;
let promotionInitialized = false;

function emitPromotion() {
  promotionListeners.forEach((listener) => listener());
}

export function getPromotionState(): GlobalPromotion {
  return promotionState;
}

export function subscribePromotionStore(listener: () => void): () => void {
  promotionListeners.add(listener);
  if (!promotionUnsub) {
    if (!db) {
      promotionInitialized = true;
      promotionState = { ...EMPTY_PROMOTION };
    } else {
      promotionUnsub = onSnapshot(
        promotionDoc(),
        (snap) => {
          promotionInitialized = true;
          const next = snap.exists()
            ? normalizePromotion(snap.data() as Record<string, unknown>)
            : { ...EMPTY_PROMOTION };
          if (JSON.stringify(next) === JSON.stringify(promotionState)) return;
          promotionState = next;
          emitPromotion();
        },
        (error) => {
          console.warn("No se pudo escuchar la promoción global.", error);
          promotionInitialized = true;
          if (promotionState !== EMPTY_PROMOTION) {
            promotionState = { ...EMPTY_PROMOTION };
            emitPromotion();
          }
        }
      );
    }
  }
  return () => {
    promotionListeners.delete(listener);
    if (promotionListeners.size === 0 && promotionUnsub) {
      promotionUnsub();
      promotionUnsub = null;
    }
  };
}

/** True una vez que la primera lectura desde Firestore se completó (o no hay db). */
export function isPromotionInitialized(): boolean {
  return promotionInitialized || !db;
}
