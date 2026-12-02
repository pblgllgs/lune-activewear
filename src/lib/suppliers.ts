import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  updateDoc,
  type DocumentSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { diffAuditFields, logAudit } from "@/lib/audit";
import type { Supplier, SupplierInput } from "@/types/supplier";

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function normalizeSupplier(id: string, data: Record<string, unknown>): Supplier {
  return {
    id,
    name: str(data.name),
    contactName: str(data.contactName) || undefined,
    phone: str(data.phone) || undefined,
    email: str(data.email) || undefined,
    notes: str(data.notes) || undefined,
    productIds: Array.isArray(data.productIds)
      ? data.productIds.filter(
          (value): value is string => typeof value === "string" && Boolean(value)
        )
      : [],
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

/** Escucha la colección `suppliers` en vivo (solo admin por reglas). */
export function subscribeSuppliers(callback: (suppliers: Supplier[]) => void): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, "suppliers"),
    (snap) => {
      callback(
        snap.docs
          .map((document) => normalizeSupplier(document.id, document.data()))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    },
    () => callback([])
  );
}

function payload(input: SupplierInput) {
  return {
    name: input.name.trim(),
    contactName: input.contactName?.trim() || "",
    phone: input.phone?.trim() || "",
    email: input.email?.trim() || "",
    notes: input.notes?.trim() || "",
    productIds: [...new Set(input.productIds)],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Un producto pertenece a un solo proveedor: al guardar, se quita de cualquier
 * otro proveedor que lo tuviera asignado.
 */
async function detachProductsFromOtherSuppliers(
  keepId: string,
  productIds: string[]
): Promise<void> {
  if (!db || productIds.length === 0) return;
  const ids = new Set(productIds);
  const snap = await getDocs(collection(db, "suppliers"));
  await Promise.all(
    snap.docs
      .filter((document) => document.id !== keepId)
      .map((document) => {
        const data = document.data();
        const current = Array.isArray(data.productIds)
          ? data.productIds.filter(
              (value): value is string => typeof value === "string" && Boolean(value)
            )
          : [];
        const next = current.filter((id) => !ids.has(id));
        if (next.length === current.length) return null;
        return updateDoc(document.ref, {
          productIds: next,
          updatedAt: new Date().toISOString(),
        });
      })
      .filter((promise): promise is Promise<void> => promise !== null)
  );
}

/**
 * Asigna un producto a un proveedor y lo quita de cualquier otro, para que
 * cada producto pertenezca siempre a un solo proveedor.
 */
export async function setProductSupplier(
  supplierId: string,
  productId: string
): Promise<void> {
  const firestore = db;
  if (!firestore) throw new Error("Firebase no está configurado.");
  const id = productId.trim();
  if (!id) return;

  const suppliersSnap = await getDocs(collection(firestore, "suppliers"));
  const refs = new Map(
    suppliersSnap.docs.map((document) => [
      document.id,
      doc(firestore, "suppliers", document.id),
    ])
  );
  if (!refs.has(supplierId)) {
    refs.set(supplierId, doc(firestore, "suppliers", supplierId));
  }

  await runTransaction(firestore, async (transaction) => {
    const scans = new Map<string, DocumentSnapshot>();
    for (const [supplier, ref] of refs) {
      scans.set(supplier, await transaction.get(ref));
    }
    if (!scans.get(supplierId)?.exists()) {
      throw new Error("El proveedor seleccionado ya no existe.");
    }

    const now = new Date().toISOString();
    for (const [supplier, snap] of scans) {
      if (!snap.exists()) continue;
      const data = snap.data();
      const current = Array.isArray(data.productIds)
        ? data.productIds.filter(
            (value): value is string => typeof value === "string" && Boolean(value)
          )
        : [];
      const shouldHave = supplier === supplierId;
      const next = shouldHave
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((value) => value !== id);
      const changed =
        next.length !== current.length ||
        next.some((value, index) => value !== current[index]);
      if (changed) {
        transaction.update(refs.get(supplier)!, { productIds: next, updatedAt: now });
      }
    }
  });
}

export async function createSupplier(input: SupplierInput): Promise<string> {
  if (!db) throw new Error("Firebase no está configurado.");
  const name = input.name.trim();
  const ref = await addDoc(collection(db, "suppliers"), {
    ...payload(input),
    createdAt: new Date().toISOString(),
  });
  await detachProductsFromOtherSuppliers(ref.id, input.productIds);
  void logAudit({
    action: "supplier.create",
    entity: "supplier",
    entityId: ref.id,
    entityLabel: name,
    summary: `Creó el proveedor «${name}».`,
    metadata: {
      productIds: input.productIds.length,
      phone: input.phone ?? "",
      email: input.email ?? "",
    },
  });
  return ref.id;
}

export async function updateSupplier(id: string, input: SupplierInput): Promise<void> {
  if (!db) throw new Error("Firebase no está configurado.");
  const ref = doc(db, "suppliers", id);
  const beforeSnap = await getDoc(ref);
  const before = beforeSnap.exists() ? normalizeSupplier(id, beforeSnap.data()) : null;
  const next = payload(input);
  await updateDoc(ref, next);
  await detachProductsFromOtherSuppliers(id, next.productIds);

  void logAudit({
    action: "supplier.update",
    entity: "supplier",
    entityId: id,
    entityLabel: next.name,
    summary: `Actualizó el proveedor «${next.name}».`,
    changes: before
      ? diffAuditFields(
          {
            name: before.name,
            contactName: before.contactName || null,
            phone: before.phone || null,
            email: before.email || null,
            notes: before.notes || null,
            productIds: before.productIds,
          },
          {
            name: next.name,
            contactName: next.contactName || null,
            phone: next.phone || null,
            email: next.email || null,
            notes: next.notes || null,
            productIds: next.productIds,
          },
          ["name", "contactName", "phone", "email", "notes", "productIds"]
        )
      : undefined,
  });
}

export async function deleteSupplier(id: string): Promise<void> {
  if (!db) throw new Error("Firebase no está configurado.");
  const ref = doc(db, "suppliers", id);
  const beforeSnap = await getDoc(ref);
  const before = beforeSnap.exists() ? normalizeSupplier(id, beforeSnap.data()) : null;
  await deleteDoc(ref);
  void logAudit({
    action: "supplier.delete",
    entity: "supplier",
    entityId: id,
    entityLabel: before?.name ?? id,
    summary: `Eliminó el proveedor «${before?.name ?? id}».`,
    metadata: {
      productIds: before?.productIds.length ?? 0,
      phone: before?.phone ?? "",
      email: before?.email ?? "",
    },
  });
}
