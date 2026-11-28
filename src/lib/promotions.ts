import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { logAudit } from "@/lib/audit";
import { EMPTY_PROMOTION, type GlobalPromotion, type PromotionInput } from "@/types/promotion";

const COLLECTION = "promotions";

function promotionsCol() {
  if (!db) throw new Error("Firebase no está configurado.");
  return collection(db, COLLECTION);
}

function promotionRef(id: string) {
  if (!db) throw new Error("Firebase no está configurado.");
  return doc(db, COLLECTION, id);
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

export function normalizePromotion(
  id: string,
  data: Record<string, unknown> | undefined | null
): GlobalPromotion {
  if (!data) return { ...EMPTY_PROMOTION, id };
  const percent = clampPercent(data.percent);
  const label = str(data.label).slice(0, 80);
  const startsAt = dateStr(data.startsAt);
  const endsAt = dateStr(data.endsAt);
  const active = data.active === true;
  const floatingNoticeEnabled = data.floatingNoticeEnabled === true;
  const floatingNoticeText = str(data.floatingNoticeText).slice(0, 120);
  return {
    id,
    active,
    percent,
    label,
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    floatingNoticeEnabled,
    ...(floatingNoticeText ? { floatingNoticeText } : {}),
    ...(str(data.createdAt) ? { createdAt: str(data.createdAt) } : {}),
    ...(str(data.updatedAt) ? { updatedAt: str(data.updatedAt) } : {}),
  };
}

function isPromoConfigValid(promo: GlobalPromotion): boolean {
  return promo.percent > 0 && Boolean(promo.label);
}

/** Indica si la promoción está activa y vigente en la fecha dada. */
export function isPromotionActive(
  promo: GlobalPromotion | null | undefined,
  now: Date = new Date()
): promo is GlobalPromotion & { active: true } {
  if (!promo?.active || !isPromoConfigValid(promo)) return false;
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

function pickActivePromotion(promos: GlobalPromotion[], now = new Date()): GlobalPromotion {
  const active = promos.filter((p) => isPromotionActive(p, now));
  if (active.length === 0) return { ...EMPTY_PROMOTION };
  // Si hay varias activas, usar la de mayor descuento; empate por más reciente.
  return [...active].sort((a, b) => {
    if (b.percent !== a.percent) return b.percent - a.percent;
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  })[0];
}

export function subscribePromotions(onChange: (promos: GlobalPromotion[]) => void): () => void {
  if (!db) {
    onChange([]);
    return () => {};
  }
  const q = query(promotionsCol(), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => normalizePromotion(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => {
      console.warn("No se pudieron leer las promociones.", error);
      onChange([]);
    }
  );
}

/** Compat: retorna la promoción activa vigente (o vacía). */
export async function getPromotion(): Promise<GlobalPromotion> {
  if (!db) return { ...EMPTY_PROMOTION };
  try {
    const snap = await getDocs(query(promotionsCol(), orderBy("updatedAt", "desc")));
    const promos = snap.docs.map((d) => normalizePromotion(d.id, d.data() as Record<string, unknown>));
    return pickActivePromotion(promos);
  } catch (error) {
    console.warn("No se pudo leer la promoción global.", error);
    return { ...EMPTY_PROMOTION };
  }
}

function validateInput(input: PromotionInput, requireActiveValid: boolean): {
  active: boolean;
  percent: number;
  label: string;
  startsAt?: string;
  endsAt?: string;
  floatingNoticeEnabled: boolean;
  floatingNoticeText?: string;
} {
  const percent = clampPercent(input.percent);
  const label = str(input.label).slice(0, 80);
  const startsAt = dateStr(input.startsAt);
  const endsAt = dateStr(input.endsAt);
  const active = input.active === true;
  const floatingNoticeEnabled = input.floatingNoticeEnabled === true;
  const floatingNoticeText = str(input.floatingNoticeText).slice(0, 120);
  if (requireActiveValid && active) {
    if (!label) throw new Error("Escribe el motivo o evento de la promoción.");
    if (percent <= 0 || percent > 100) throw new Error("El porcentaje debe estar entre 1 y 100.");
  }
  if (label && (percent <= 0 || percent > 100)) {
    throw new Error("El porcentaje debe estar entre 1 y 100.");
  }
  if (startsAt && endsAt && startsAt > endsAt) {
    throw new Error("La fecha de inicio no puede ser posterior a la fecha de término.");
  }
  return {
    active,
    percent,
    label,
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    floatingNoticeEnabled,
    ...(floatingNoticeText ? { floatingNoticeText } : {}),
  };
}

export async function createPromotion(input: PromotionInput): Promise<GlobalPromotion> {
  const data = validateInput(input, true);
  if (data.active && (!data.label || data.percent <= 0)) {
    throw new Error("Completa motivo y porcentaje para activar la promoción.");
  }
  const now = new Date().toISOString();
  const payload = { ...data, createdAt: now, updatedAt: now };
  const ref = await addDoc(promotionsCol(), payload);
  const promo: GlobalPromotion = { id: ref.id, ...payload };
  void logAudit({
    action: "settings.promotion",
    entity: "settings",
    entityId: ref.id,
    entityLabel: promo.label || "Promoción",
    summary: promo.active
      ? `Creó y activó la promoción «${promo.label}» (${promo.percent}%).`
      : `Creó la promoción «${promo.label || ref.id}».`,
    changes: {
      active: { after: promo.active },
      percent: { after: promo.percent },
      label: { after: promo.label || null },
    },
  });
  return promo;
}

export async function updatePromotion(id: string, input: PromotionInput): Promise<void> {
  const data = validateInput(input, true);
  if (data.active && (!data.label || data.percent <= 0)) {
    throw new Error("Completa motivo y porcentaje para activar la promoción.");
  }
  await updateDoc(promotionRef(id), { ...data, updatedAt: new Date().toISOString() });
  void logAudit({
    action: "settings.promotion",
    entity: "settings",
    entityId: id,
    entityLabel: data.label || "Promoción",
    summary: data.active
      ? `Actualizó la promoción «${data.label}» (${data.percent}%).`
      : `Actualizó la promoción «${data.label || id}».`,
    changes: {
      active: { after: data.active },
      percent: { after: data.percent },
      label: { after: data.label || null },
      startsAt: { after: data.startsAt || null },
      endsAt: { after: data.endsAt || null },
    },
  });
}

export async function setPromotionActive(id: string, active: boolean): Promise<void> {
  await updateDoc(promotionRef(id), { active, updatedAt: new Date().toISOString() });
  void logAudit({
    action: "settings.promotion",
    entity: "settings",
    entityId: id,
    entityLabel: "Promoción",
    summary: active ? "Activó una promoción global." : "Desactivó una promoción global.",
    changes: { active: { after: active } },
  });
}

export async function deletePromotion(id: string, label?: string): Promise<void> {
  await deleteDoc(promotionRef(id));
  void logAudit({
    action: "settings.promotion",
    entity: "settings",
    entityId: id,
    entityLabel: label || "Promoción",
    summary: `Eliminó la promoción «${label || id}».`,
  });
}

/** Compat: crea o actualiza una promoción única. */
export async function savePromotion(input: PromotionInput): Promise<GlobalPromotion> {
  const existing = await getDocs(query(promotionsCol(), orderBy("updatedAt", "desc")));
  if (existing.empty) return createPromotion(input);
  const first = existing.docs[0];
  await updatePromotion(first.id, input);
  return normalizePromotion(first.id, { ...first.data(), ...input, updatedAt: new Date().toISOString() });
}

// --- Store singleton para la promoción activa vigente ---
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
        query(promotionsCol(), orderBy("updatedAt", "desc")),
        (snap) => {
          promotionInitialized = true;
          const promos = snap.docs.map((d) =>
            normalizePromotion(d.id, d.data() as Record<string, unknown>)
          );
          const next = pickActivePromotion(promos);
          if (JSON.stringify(next) === JSON.stringify(promotionState)) return;
          promotionState = next;
          emitPromotion();
        },
        (error) => {
          console.warn("No se pudo escuchar la promoción global.", error);
          promotionInitialized = true;
          if (promotionState.id !== "" || promotionState.active) {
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

export function isPromotionInitialized(): boolean {
  return promotionInitialized || !db;
}
