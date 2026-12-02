import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { diffAuditFields, logAudit } from "@/lib/audit";
import type {
  SupplierPurchase,
  SupplierPurchaseInput,
  SupplierPurchaseItem,
  SupplierPurchaseStatus,
} from "@/types/supplier-purchase";

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const MAX_UNITS = 9999;

function normalizeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value
    .map((name) => (typeof name === "string" ? name.trim() : ""))
    .filter(Boolean);
  return [...new Set(names)];
}

/** Compatibilidad con compras antiguas que guardaban líneas con `productName`. */
function legacyNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return normalizeNames(
    value.map((item) => {
      if (!item || typeof item !== "object") return "";
      return str((item as Record<string, unknown>).productName);
    })
  );
}

function normalizeQuantities(value: unknown): Record<string, Record<string, number>> {
  if (!value || typeof value !== "object") return {};
  const out: Record<string, Record<string, number>> = {};
  for (const [color, sizes] of Object.entries(value as Record<string, unknown>)) {
    if (!sizes || typeof sizes !== "object") continue;
    const bySize: Record<string, number> = {};
    for (const [size, qty] of Object.entries(sizes as Record<string, unknown>)) {
      if (typeof qty !== "number" || !Number.isFinite(qty) || qty === 0) continue;
      const n = Math.floor(qty);
      bySize[size] = Math.max(-MAX_UNITS, Math.min(MAX_UNITS, n));
    }
    if (Object.keys(bySize).length > 0) out[color] = bySize;
  }
  return out;
}

function normalizeItem(value: unknown): SupplierPurchaseItem | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const productName = str(data.productName);
  if (!productName) return null;
  return {
    ...(str(data.productId) ? { productId: str(data.productId) } : {}),
    productName,
    quantities: normalizeQuantities(data.quantities),
  };
}

function normalizeItems(value: unknown): SupplierPurchaseItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeItem)
    .filter((item): item is SupplierPurchaseItem => item !== null);
}

/** Nombres derivados de los productos comprados. */
function itemNames(items: SupplierPurchaseItem[]): string[] {
  return [...new Set(items.map((item) => item.productName))];
}

function normalizeStatus(value: unknown, hasLegacyStock: boolean): SupplierPurchaseStatus {
  if (value === "draft" || value === "received") return value;
  // Las compras antiguas sin estado ya afectaban stock.
  return hasLegacyStock ? "received" : "draft";
}

export function normalizePurchase(
  id: string,
  supplierId: string,
  data: Record<string, unknown>
): SupplierPurchase {
  const normalized = normalizeItems(data.items);
  const legacy = legacyNames(data.items);
  const items =
    normalized.length > 0
      ? normalized
      : (normalizeNames(data.productNames).length > 0
          ? normalizeNames(data.productNames)
          : legacy
        ).map((productName) => ({ productName, quantities: {} }));
  const hasLegacyStock = normalized.length > 0 || legacy.length > 0 || Boolean(data.createdAt);

  return {
    id,
    supplierId,
    date: str(data.date),
    items,
    productNames: itemNames(items),
    status: normalizeStatus(data.status, hasLegacyStock),
    documentUrl: str(data.documentUrl) || undefined,
    documentName: str(data.documentName) || undefined,
    notes: str(data.notes) || undefined,
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

/** Escucha las compras de un proveedor, más recientes primero. */
export function subscribePurchases(
  supplierId: string,
  callback: (purchases: SupplierPurchase[]) => void
): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, "suppliers", supplierId, "purchases"),
    (snap) => {
      callback(
        snap.docs
          .map((document) => normalizePurchase(document.id, supplierId, document.data()))
          .sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
          )
      );
    },
    () => callback([])
  );
}

function payload(input: SupplierPurchaseInput) {
  const items = normalizeItems(input.items);
  return {
    supplierId: input.supplierId,
    date: input.date,
    items,
    productNames: itemNames(items),
    status: input.status ?? "draft",
    documentUrl: input.documentUrl?.trim() || "",
    documentName: input.documentName?.trim() || "",
    notes: input.notes?.trim() || "",
  };
}

/** Unidades netas de una compra (positivas ingresan, negativas ajustan). */
function totalUnits(items: SupplierPurchaseItem[]): number {
  let total = 0;
  for (const item of items) {
    for (const bySize of Object.values(item.quantities)) {
      for (const qty of Object.values(bySize)) total += qty;
    }
  }
  return total;
}

type ColorDeltas = Map<string, Map<string, number>>;
type Deltas = Map<string, ColorDeltas>;

/** Agrupa las cantidades de una compra por producto, color y talla. */
function buildDeltas(items: SupplierPurchaseItem[], sign: 1 | -1): Deltas {
  const deltas: Deltas = new Map();
  for (const item of items) {
    if (!item.productId) continue;
    for (const [color, bySize] of Object.entries(item.quantities)) {
      for (const [size, qty] of Object.entries(bySize)) {
        if (qty === 0) continue;
        const byColor = deltas.get(item.productId) ?? new Map<string, Map<string, number>>();
        const sizes = byColor.get(color) ?? new Map<string, number>();
        sizes.set(size, (sizes.get(size) ?? 0) + sign * qty);
        byColor.set(color, sizes);
        deltas.set(item.productId, byColor);
      }
    }
  }
  return deltas;
}

function mergeDeltas(base: Deltas, extra: Deltas): Deltas {
  for (const [productId, byColor] of extra) {
    const target = base.get(productId) ?? new Map<string, Map<string, number>>();
    for (const [color, sizes] of byColor) {
      const targetSizes = target.get(color) ?? new Map<string, number>();
      for (const [size, qty] of sizes) {
        targetSizes.set(size, (targetSizes.get(size) ?? 0) + qty);
      }
      target.set(color, targetSizes);
    }
    base.set(productId, target);
  }
  return base;
}

function readVariantMap(value: unknown): Record<string, Record<string, number>> | null {
  if (!value || typeof value !== "object") return null;
  const out: Record<string, Record<string, number>> = {};
  for (const [color, sizes] of Object.entries(value as Record<string, unknown>)) {
    const bySize: Record<string, number> = {};
    if (sizes && typeof sizes === "object") {
      for (const [size, qty] of Object.entries(sizes as Record<string, unknown>)) {
        if (typeof qty === "number" && Number.isFinite(qty)) {
          bySize[size] = Math.max(0, Math.floor(qty));
        }
      }
    }
    out[color] = bySize;
  }
  return out;
}

function readSizeMap(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object") return null;
  const out: Record<string, number> = {};
  for (const [size, qty] of Object.entries(value as Record<string, unknown>)) {
    if (typeof qty === "number" && Number.isFinite(qty)) {
      out[size] = Math.max(0, Math.floor(qty));
    }
  }
  return out;
}

function clampUnits(value: number): number {
  return Math.min(MAX_UNITS, Math.max(0, Math.floor(value)));
}

/**
 * Suma o resta las unidades de la compra al stock de los productos.
 * Debe ejecutarse dentro de una transacción: primero lee todos los productos
 * afectados y luego escribe, como exige Firestore.
 */
function readColors(value: unknown): Array<{ name: string; hex: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const data = item as Record<string, unknown>;
      const name = str(data.name);
      if (!name) return null;
      return { name, hex: str(data.hex) || "#999999" };
    })
    .filter((item): item is { name: string; hex: string } => item !== null);
}

function readSizes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((size): size is string => typeof size === "string" && Boolean(size.trim()));
}

async function applyStockDeltas(
  firestore: Firestore,
  transaction: Transaction,
  deltas: Deltas,
  now: string
): Promise<void> {
  const productIds = [...deltas.keys()];
  if (productIds.length === 0) return;

  const refs = new Map(productIds.map((id) => [id, doc(firestore, "products", id)]));
  const snapshots = new Map<string, DocumentSnapshot>();
  for (const id of productIds) {
    snapshots.set(id, await transaction.get(refs.get(id)!));
  }

  for (const id of productIds) {
    const snap = snapshots.get(id);
    if (!snap?.exists()) continue;
    const data = snap.data() ?? {};
    const byColor = deltas.get(id);
    if (!byColor) continue;

    const currentColors = readColors(data.colors);
    const currentSizes = readSizes(data.sizes);
    const nextColors = [...currentColors];
    const nextSizes = [...currentSizes];
    for (const [color, sizes] of byColor) {
      if (!nextColors.some((item) => item.name === color)) {
        nextColors.push({ name: color, hex: "#999999" });
      }
      for (const size of sizes.keys()) {
        if (!nextSizes.includes(size)) nextSizes.push(size);
      }
    }
    const productMeta: Record<string, unknown> = {};
    if (nextColors.length !== currentColors.length) productMeta.colors = nextColors;
    if (nextSizes.length !== currentSizes.length) productMeta.sizes = nextSizes;

    const currentVariant = readVariantMap(data.stockByVariant);
    if (currentVariant) {
      const next = currentVariant;
      for (const [color, sizes] of byColor) {
        if (!next[color]) next[color] = {};
        for (const [size, delta] of sizes) {
          const current = next[color][size];
          const base = typeof current === "number" ? current : 0;
          next[color][size] = clampUnits(base + delta);
        }
      }
      transaction.update(refs.get(id)!, { ...productMeta, stockByVariant: next, updatedAt: now });
      continue;
    }

    // Compatibilidad: productos con stock legado por talla (compartido por color).
    const currentLegacy = readSizeMap(data.stockBySize);
    if (currentLegacy) {
      const next = currentLegacy;
      for (const sizes of byColor.values()) {
        for (const [size, delta] of sizes) {
          next[size] = clampUnits((next[size] ?? 0) + delta);
        }
      }
      transaction.update(refs.get(id)!, { ...productMeta, stockBySize: next, updatedAt: now });
      continue;
    }

    // Producto sin stock registrado: la compra inicia el inventario.
    const created: Record<string, Record<string, number>> = {};
    for (const [color, sizes] of byColor) {
      created[color] = {};
      for (const [size, delta] of sizes) {
        created[color][size] = clampUnits(delta);
      }
    }
    transaction.update(refs.get(id)!, { ...productMeta, stockByVariant: created, updatedAt: now });
  }
}

export async function createPurchase(input: SupplierPurchaseInput): Promise<string> {
  const firestore = db;
  if (!firestore) throw new Error("Firebase no está configurado.");

  const next = payload(input);
  const now = new Date().toISOString();
  const ref = doc(collection(firestore, "suppliers", input.supplierId, "purchases"));

  await runTransaction(firestore, async (transaction) => {
    if (next.status === "received") {
      await applyStockDeltas(firestore, transaction, buildDeltas(next.items, 1), now);
    }
    transaction.set(ref, { ...next, createdAt: now, updatedAt: now });
  });

  void logAudit({
    action: "purchase.create",
    entity: "purchase",
    entityId: ref.id,
    entityLabel: `Compra del ${input.date}`,
    summary:
      next.status === "received"
        ? `Registró e ingresó una compra del ${input.date} (${next.items.length} productos, ${totalUnits(next.items)} unidades).`
        : `Creó un ingreso en borrador del ${input.date} (${next.items.length} productos, ${totalUnits(next.items)} unidades).`,
    metadata: {
      supplierId: input.supplierId,
      status: next.status,
      productNames: next.productNames,
      units: totalUnits(next.items),
      documentName: input.documentName ?? "",
    },
  });
  return ref.id;
}

export async function updatePurchase(
  supplierId: string,
  purchaseId: string,
  input: SupplierPurchaseInput
): Promise<void> {
  const firestore = db;
  if (!firestore) throw new Error("Firebase no está configurado.");

  const ref = doc(firestore, "suppliers", supplierId, "purchases", purchaseId);
  const next = payload(input);
  const now = new Date().toISOString();
  let before: SupplierPurchase | null = null;

  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error("La compra no existe.");
    before = normalizePurchase(purchaseId, supplierId, snap.data());

    const wasReceived = before.status === "received";
    const willReceive = next.status === "received";
    const deltas: Deltas = new Map();
    if (wasReceived) mergeDeltas(deltas, buildDeltas(before.items, -1));
    if (willReceive) mergeDeltas(deltas, buildDeltas(next.items, 1));
    await applyStockDeltas(firestore, transaction, deltas, now);
    transaction.update(ref, { ...next, updatedAt: now });
  });

  const previous = before as SupplierPurchase | null;
  const finalized = previous?.status === "draft" && next.status === "received";
  void logAudit({
    action: "purchase.update",
    entity: "purchase",
    entityId: purchaseId,
    entityLabel: `Compra del ${next.date}`,
    summary: finalized
      ? `Finalizó el ingreso del ${next.date} y sumó ${totalUnits(next.items)} unidades al stock.`
      : `Actualizó una compra del ${next.date} (${next.items.length} productos, ${totalUnits(next.items)} unidades).`,
    changes: previous
      ? diffAuditFields(
          {
            date: previous.date,
            status: previous.status,
            productNames: previous.productNames,
            documentUrl: previous.documentUrl || null,
            documentName: previous.documentName || null,
            notes: previous.notes || null,
          },
          {
            date: next.date,
            status: next.status,
            productNames: next.productNames,
            documentUrl: next.documentUrl || null,
            documentName: next.documentName || null,
            notes: next.notes || null,
          },
          ["date", "status", "productNames", "documentUrl", "documentName", "notes"]
        )
      : undefined,
    metadata: {
      supplierId,
      status: next.status,
      units: totalUnits(next.items),
    },
  });
}

export async function deletePurchase(supplierId: string, purchaseId: string): Promise<void> {
  const firestore = db;
  if (!firestore) throw new Error("Firebase no está configurado.");

  const ref = doc(firestore, "suppliers", supplierId, "purchases", purchaseId);
  const now = new Date().toISOString();
  let before: SupplierPurchase | null = null;

  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    before = normalizePurchase(purchaseId, supplierId, snap.data());
    if (before.status === "received") {
      await applyStockDeltas(firestore, transaction, buildDeltas(before.items, -1), now);
    }
    transaction.delete(ref);
  });

  const previous = before as SupplierPurchase | null;
  void logAudit({
    action: "purchase.delete",
    entity: "purchase",
    entityId: purchaseId,
    entityLabel: previous ? `Compra del ${previous.date}` : `Compra ${purchaseId}`,
    summary: previous
      ? previous.status === "received"
        ? `Eliminó una compra del ${previous.date} y devolvió sus unidades al stock.`
        : `Eliminó un ingreso en borrador del ${previous.date}.`
      : "Eliminó una compra de proveedor.",
    metadata: {
      supplierId,
      status: previous?.status ?? "draft",
      productNames: previous?.productNames ?? [],
      units: previous ? totalUnits(previous.items) : 0,
      documentName: previous?.documentName ?? "",
    },
  });
}
