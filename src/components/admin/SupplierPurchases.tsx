import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  createPurchase,
  deletePurchase,
  subscribePurchases,
  updatePurchase,
} from "@/lib/supplier-purchases";
import { deleteFromR2, isUploadConfigured, uploadToR2 } from "@/lib/upload";
/* stock helpers no longer needed - stock managed via entries */
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Textarea } from "@/components/ui/textarea";
import { usePagination } from "@/lib/use-pagination";
import type { Product } from "@/types/product";
import type { Supplier } from "@/types/supplier";
import type {
  SupplierPurchase,
  SupplierPurchaseItem,
  SupplierPurchaseStatus,
} from "@/types/supplier-purchase";

type PurchaseItemDraft = {
  productId?: string;
  name: string;
  quantities: Record<string, Record<string, number>>;
};

type FormState = {
  date: string;
  notes: string;
  items: PurchaseItemDraft[];
  status: SupplierPurchaseStatus;
  documentUrl: string;
  documentName: string;
  file: File | null;
  removeDocument: boolean;
};

function todayIso(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function formatDate(value: string): string {
  if (!value) return "Sin fecha";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function emptyForm(): FormState {
  return {
    date: todayIso(),
    notes: "",
    items: [],
    status: "draft",
    documentUrl: "",
    documentName: "",
    file: null,
    removeDocument: false,
  };
}

/** Matriz de cantidades inicializada con lo que ya tuviera la compra. */
function buildQuantities(
  product: Product,
  source?: Record<string, Record<string, number>>
): Record<string, Record<string, number>> {
  const sourceColors = Object.keys(source ?? {});
  const sourceSizes = [...new Set(Object.values(source ?? {}).flatMap((s) => Object.keys(s)))];
  const productColors = product.colors.map((c) => c.name);
  const colors = [...sourceColors];
  for (const c of productColors) if (!colors.includes(c)) colors.push(c);
  const sizes = [...sourceSizes];
  for (const s of product.sizes) if (!sizes.includes(s)) sizes.push(s);
  const quantities: Record<string, Record<string, number>> = {};
  for (const color of colors) {
    quantities[color] = {};
    for (const size of sizes) {
      quantities[color][size] = source?.[color]?.[size] ?? 0;
    }
  }
  return quantities;
}

function draftForProduct(product: Product, source?: Record<string, Record<string, number>>) {
  return {
    productId: product.id,
    name: product.name,
    quantities: buildQuantities(product, source),
  };
}

function draftFromPurchaseItem(
  item: SupplierPurchaseItem,
  product?: Product
): PurchaseItemDraft {
  return product
    ? draftForProduct(product, item.quantities)
    : {
        ...(item.productId ? { productId: item.productId } : {}),
        name: item.productName,
        quantities: item.quantities,
      };
}

function itemUnits(item: Pick<SupplierPurchaseItem, "quantities">): number {
  let total = 0;
  for (const bySize of Object.values(item.quantities)) {
    for (const qty of Object.values(bySize)) total += qty;
  }
  return total;
}

function variantBreakdown(quantities: Record<string, Record<string, number>>): string {
  const parts: string[] = [];
  for (const [color, bySize] of Object.entries(quantities)) {
    for (const [size, qty] of Object.entries(bySize)) {
      if (qty <= 0) continue;
      const label = [color, size].filter((value) => value && value !== "Único").join(" ");
      parts.push(label ? `${label}: ${qty}` : `${qty}`);
    }
  }
  return parts.join(" · ");
}

const MAX_DOCUMENT_SIZE = 15 * 1024 * 1024;

function purchaseDocumentFile(file: File, supplierName: string, date: string): File {
  const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : "";
  const safeDate = date || new Date().toISOString().slice(0, 10);
  const name = `Compra ${supplierName} ${safeDate}${ext}`.replace(/[\\/:*?"<>|]+/g, "").trim();
  return new File([file], name, { type: file.type, lastModified: file.lastModified });
}

function PurchaseItemEditor({
  item,
  product,
  onSetQuantity,
  onSetQuantities,
  onRemove,
}: {
  item: PurchaseItemDraft;
  product?: Product;
  onSetQuantity: (color: string, size: string, raw: string) => void;
  onSetQuantities: (next: Record<string, Record<string, number>>) => void;
  onRemove: () => void;
}) {
  const [newColor, setNewColor] = useState("");
  const [newSize, setNewSize] = useState("");
  const colors = Object.keys(item.quantities);
  const sizes = [...new Set(Object.values(item.quantities).flatMap((s) => Object.keys(s)))];

  const addColor = () => {
    const name = newColor.trim();
    if (!name || colors.includes(name)) return;
    const next = { ...item.quantities, [name]: {} as Record<string, number> };
    for (const size of sizes) next[name][size] = 0;
    onSetQuantities(next);
    setNewColor("");
  };
  const addSize = () => {
    const size = newSize.trim().toUpperCase();
    if (!size || sizes.includes(size)) return;
    const next: Record<string, Record<string, number>> = {};
    for (const color of colors) next[color] = { ...item.quantities[color], [size]: 0 };
    onSetQuantities(next);
    setNewSize("");
  };

  return (
    <div className="rounded-md border bg-secondary/20 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs font-medium">{item.name}</p>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[10px] tabular-nums text-muted-foreground">{itemUnits(item)} uds.</span>
          <button
            type="button"
            onClick={onRemove}
            className="text-muted-foreground transition hover:text-destructive"
            aria-label={`Quitar ${item.name}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {product ? (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <div className="flex items-center gap-1">
              <Input
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                placeholder="Color"
                className="h-7 w-24 text-[11px]"
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addColor())}
              />
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={addColor}>
                + Color
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <Input
                value={newSize}
                onChange={(e) => setNewSize(e.target.value)}
                placeholder="Talla"
                className="h-7 w-20 text-[11px]"
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addSize())}
              />
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={addSize}>
                + Talla
              </Button>
            </div>
          </div>

          <div className="mt-2 space-y-1">
            {colors.map((color) => {
              const hex = product.colors.find((c) => c.name === color)?.hex;
              return (
                <div key={color} className="flex flex-wrap items-center gap-1">
                  {hex ? (
                    <span
                      title={color}
                      className="mr-0.5 h-2 w-2 shrink-0 rounded-full border border-primary/20"
                      style={{ backgroundColor: hex }}
                    />
                  ) : null}
                  <span className="w-14 shrink-0 truncate text-[10px] text-muted-foreground">{color}</span>
                  {sizes.map((size) => (
                    <label
                      key={`${color}-${size}`}
                      className="inline-flex items-center gap-1 rounded border bg-background px-1 py-0.5 text-[10px]"
                    >
                      <span className="text-muted-foreground">{size}</span>
                      <input
                        type="number"
                        min={-9999}
                        max={9999}
                        inputMode="numeric"
                        value={item.quantities[color]?.[size] ?? ""}
                        onChange={(event) => onSetQuantity(color, size, event.target.value)}
                        placeholder="0"
                        className="w-10 bg-transparent text-center tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        aria-label={`${item.name} ${color} ${size}`}
                      />
                    </label>
                  ))}
                </div>
              );
            })}
            {colors.length === 0 && (
              <p className="text-[11px] text-muted-foreground">Agrega color y talla para ingresar unidades.</p>
            )}
          </div>
        </>
      ) : (
        <p className="mt-1 text-[10px] text-muted-foreground">
          Sin vincular a un producto del catálogo: no modifica el stock.
        </p>
      )}
    </div>
  );
}

export function SupplierPurchases({
  supplier,
  products,
}: {
  supplier: Supplier;
  products: Product[];
}) {
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [productInput, setProductInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribePurchases(supplier.id, (next) => {
      setPurchases(next);
      setLoading(false);
    });
    return unsubscribe;
  }, [supplier.id]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );

  const supplierProducts = useMemo(
    () =>
      supplier.productIds
        .map((id) => productById.get(id))
        .filter((product): product is Product => Boolean(product)),
    [supplier.productIds, productById]
  );

  const purchasePagination = usePagination(purchases, { pageSize: 5 });

  const totalFormUnits = form.items.reduce((total, item) => total + itemUnits(item), 0);

  const addFreeItem = (value: string) => {
    const name = value.trim();
    if (!name) return;
    const match = supplierProducts.find(
      (product) => product.name.toLowerCase() === name.toLowerCase()
    );
    setForm((current) => {
      const exists = current.items.some(
        (item) =>
          item.name.toLowerCase() === name.toLowerCase() ||
          (match ? item.productId === match.id : false)
      );
      return exists
        ? current
        : {
            ...current,
            items: [
              ...current.items,
              match ? draftForProduct(match) : { name, quantities: {} },
            ],
          };
    });
    setProductInput("");
  };

  const removeItem = (index: number) => {
    setForm((current) => ({
      ...current,
      items: current.items.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const toggleSupplierProduct = (product: Product) => {
    setForm((current) => {
      const exists = current.items.some(
        (item) =>
          item.productId === product.id ||
          item.name.toLowerCase() === product.name.toLowerCase()
      );
      return exists
        ? {
            ...current,
            items: current.items.filter(
              (item) =>
                item.productId !== product.id &&
                item.name.toLowerCase() !== product.name.toLowerCase()
            ),
          }
        : { ...current, items: [...current.items, draftForProduct(product)] };
    });
  };

  const setItemQuantity = (
    index: number,
    color: string,
    size: string,
    raw: string
  ) => {
    const parsed = raw.trim() === "" || raw.trim() === "-" ? 0 : Math.floor(Number(raw));
    if (!Number.isFinite(parsed)) return;
    const value = Math.min(9999, Math.max(-9999, parsed));
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              quantities: {
                ...item.quantities,
                [color]: { ...item.quantities[color], [size]: value },
              },
            }
          : item
      ),
    }));
  };

  const setItemQuantities = (index: number, quantities: Record<string, Record<string, number>>) => {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, quantities } : item
      ),
    }));
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setProductInput("");
    setFormOpen(true);
  };

  const openEdit = (purchase: SupplierPurchase) => {
    setEditingId(purchase.id);
    setForm({
      date: purchase.date || todayIso(),
      notes: purchase.notes ?? "",
      items: purchase.items.map((item) =>
        draftFromPurchaseItem(
          item,
          item.productId
            ? productById.get(item.productId)
            : supplierProducts.find(
                (product) => product.name.toLowerCase() === item.productName.toLowerCase()
              )
        )
      ),
      status: purchase.status,
      documentUrl: purchase.documentUrl ?? "",
      documentName: purchase.documentName ?? "",
      file: null,
      removeDocument: false,
    });
    setProductInput("");
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setProductInput("");
    setForm(emptyForm());
  };

  const selectFile = (file: File | null) => {
    if (file && file.size > MAX_DOCUMENT_SIZE) {
      toast.error("El documento supera el máximo de 15 MB.");
      return;
    }
    setForm((current) => ({ ...current, file, removeDocument: false }));
  };

  const save = async (
    event: React.FormEvent | null,
    statusOverride?: SupplierPurchaseStatus
  ) => {
    event?.preventDefault();
    const status = statusOverride ?? form.status;
    if (!form.date) {
      toast.error("Indica la fecha de la compra.");
      return;
    }
    if (form.items.length === 0) {
      toast.error("Agrega al menos un producto comprado.");
      return;
    }
    if (status === "received") {
      const units = form.items.reduce((total, item) => total + itemUnits(item), 0);
      if (units === 0) {
        toast.error("Ingresa al menos una unidad o ajuste antes de finalizar.");
        return;
      }
    }

    let uploadedUrl: string | null = null;
    setSaving(true);
    try {
      let documentUrl = form.removeDocument ? "" : form.documentUrl;
      let documentName = form.removeDocument ? "" : form.documentName;

      if (form.file) {
        if (!isUploadConfigured()) {
          throw new Error(
            "La subida de documentos no está configurada (VITE_R2_WORKER_URL / VITE_UPLOAD_TOKEN)."
          );
        }
        uploadedUrl = await uploadToR2(
          purchaseDocumentFile(form.file, supplier.name, form.date),
          `suppliers/${supplier.id}/purchases`
        );
        documentUrl = uploadedUrl;
        documentName = purchaseDocumentFile(form.file, supplier.name, form.date).name;
      }

      const input = {
        supplierId: supplier.id,
        date: form.date,
        status,
        items: form.items.map((item) => ({
          ...(item.productId ? { productId: item.productId } : {}),
          productName: item.name,
          quantities: item.quantities,
        })),
        documentUrl,
        documentName,
        notes: form.notes,
      };

      if (editingId) {
        await updatePurchase(supplier.id, editingId, input);
      } else {
        await createPurchase(input);
      }

      if (form.documentUrl && form.documentUrl !== documentUrl) {
        void deleteFromR2(form.documentUrl).catch(() => {});
      }

      toast.success(
        status === "received"
          ? "Ingreso finalizado. El stock fue actualizado."
          : editingId
            ? "Ingreso guardado. Aún no afecta el stock."
            : "Ingreso creado. Finalízalo para sumar el stock."
      );
      closeForm();
    } catch (error) {
      if (uploadedUrl) void deleteFromR2(uploadedUrl).catch(() => {});
      toast.error(error instanceof Error ? error.message : "No se pudo guardar la compra.");
    } finally {
      setSaving(false);
    }
  };

  const finalize = async (purchase: SupplierPurchase) => {
    const units = purchase.items.reduce((total, item) => total + itemUnits(item), 0);
    if (units === 0) {
      toast.error("Ingresa al menos una unidad o ajuste antes de finalizar.");
      return;
    }
    const action =
      units > 0
        ? `Se sumarán ${units} ${units === 1 ? "unidad" : "unidades"} al stock de la tienda.`
        : `Se descontarán ${Math.abs(units)} ${
            Math.abs(units) === 1 ? "unidad" : "unidades"
          } del stock de la tienda.`;
    const result = await Swal.fire({
      title: "¿Finalizar ingreso?",
      text: action,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, finalizar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;
    setBusyId(purchase.id);
    try {
      await updatePurchase(supplier.id, purchase.id, {
        supplierId: supplier.id,
        date: purchase.date,
        status: "received",
        items: purchase.items,
        documentUrl: purchase.documentUrl,
        documentName: purchase.documentName,
        notes: purchase.notes,
      });
      toast.success("Ingreso finalizado. El stock fue actualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo finalizar el ingreso.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (purchase: SupplierPurchase) => {
    const units = purchase.items.reduce((total, item) => total + itemUnits(item), 0);
    const result = await Swal.fire({
      title: "¿Eliminar compra?",
      text: `Se eliminará la compra del ${formatDate(purchase.date)}${
        purchase.documentUrl ? " y su documento adjunto" : ""
      }${
        purchase.status === "received" && units > 0
          ? `. Se devolverán ${units} ${units === 1 ? "unidad" : "unidades"} al stock`
          : ""
      }.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;
    setBusyId(purchase.id);
    try {
      await deletePurchase(supplier.id, purchase.id);
      if (purchase.documentUrl) void deleteFromR2(purchase.documentUrl).catch(() => {});
      if (editingId === purchase.id) closeForm();
      toast.success(
        purchase.status === "received"
          ? "Compra eliminada y stock ajustado."
          : "Ingreso eliminado."
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar la compra.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mt-5 border-t pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-brand text-muted-foreground">
            Ingresos / compras
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {purchases.length === 0
              ? "Aún no hay ingresos registrados con este proveedor."
              : `${purchases.length} ${
                  purchases.length === 1 ? "registro" : "registros"
                }`}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={openCreate} disabled={formOpen}>
          <Plus className="h-3.5 w-3.5" /> Nuevo ingreso
        </Button>
      </div>

      {formOpen && (
        <form
          onSubmit={(event) => void save(event)}
          className="mt-3 space-y-4 rounded-lg border bg-card p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-base font-medium">
                {editingId ? "Editar ingreso" : "Nuevo ingreso"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {form.status === "received"
                  ? "Este ingreso ya está aplicado al stock."
                  : "Guarda el ingreso en borrador y finalízalo cuando quieras sumar el stock."}
              </p>
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={closeForm} title="Cerrar">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-3">
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor={`purchase-date-${supplier.id}`}>Fecha</Label>
              <Input
                id={`purchase-date-${supplier.id}`}
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`purchase-notes-${supplier.id}`}>Notas (opcional)</Label>
              <Textarea
                id={`purchase-notes-${supplier.id}`}
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Número de factura, condiciones de pago, observaciones…"
                rows={2}
                maxLength={1000}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Label>Productos comprados</Label>
              {form.items.length > 0 && (
                <span className="text-[11px] text-muted-foreground">
                  {form.items.length} {form.items.length === 1 ? "producto" : "productos"} ·{" "}
                  {totalFormUnits} {totalFormUnits === 1 ? "unidad" : "unidades"}
                </span>
              )}
            </div>

            {form.items.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                Agrega al menos un producto.
              </p>
            ) : (
              <div className="space-y-2">
                {form.items.map((item, index) => {
                  const product = item.productId ? productById.get(item.productId) : undefined;
                  return (
                    <PurchaseItemEditor
                      key={`${item.productId ?? item.name}-${index}`}
                      item={item}
                      product={product}
                      onSetQuantity={(color, size, raw) => setItemQuantity(index, color, size, raw)}
                      onSetQuantities={(next) => setItemQuantities(index, next)}
                      onRemove={() => removeItem(index)}
                    />
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Input
                value={productInput}
                onChange={(event) => setProductInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addFreeItem(productInput);
                  }
                }}
                placeholder="Otro producto (solo registro)"
                className="min-w-[12rem] flex-1"
                maxLength={120}
                aria-label="Nombre del producto comprado"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => addFreeItem(productInput)}
                disabled={!productInput.trim()}
              >
                <Plus className="h-4 w-4" /> Agregar
              </Button>
            </div>

            {supplierProducts.length > 0 && (
              <div>
                <p className="mt-1 text-[10px] uppercase tracking-wider2 text-muted-foreground">
                  Productos de este proveedor
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {supplierProducts.map((product) => {
                    const added = form.items.some(
                      (item) =>
                        item.productId === product.id ||
                        item.name.toLowerCase() === product.name.toLowerCase()
                    );
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => toggleSupplierProduct(product)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition ${
                          added
                            ? "border-primary/40 bg-secondary text-foreground"
                            : "border-border bg-background text-muted-foreground hover:border-primary/25 hover:text-foreground"
                        }`}
                      >
                        {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        {product.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor={`purchase-document-${supplier.id}`}>Factura o boleta</Label>

            {form.documentUrl && !form.removeDocument && !form.file && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-secondary/30 px-3 py-2 text-xs">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <a
                  href={form.documentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate underline-offset-2 hover:underline"
                >
                  {form.documentName || "Ver documento adjunto"}
                </a>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setForm({ ...form, removeDocument: true })}
                >
                  Quitar
                </Button>
              </div>
            )}

            {form.removeDocument && (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
                El documento actual se eliminará al guardar.{" "}
                <button
                  type="button"
                  className="underline underline-offset-2"
                  onClick={() => setForm({ ...form, removeDocument: false })}
                >
                  Deshacer
                </button>
              </p>
            )}

            {form.file && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-secondary/30 px-3 py-2 text-xs">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{form.file.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Quitar archivo"
                  onClick={() => selectFile(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {!form.file && (
              <label
                htmlFor={`purchase-document-${supplier.id}`}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-3 text-xs text-muted-foreground transition hover:border-primary/30 hover:text-foreground"
              >
                <UploadCloud className="h-4 w-4" />
                <span>
                  {form.documentUrl && !form.removeDocument
                    ? "Subir un documento nuevo (reemplaza el actual)"
                    : "Subir factura o boleta (PDF o imagen, máx. 15 MB)"}
                </span>
                <input
                  id={`purchase-document-${supplier.id}`}
                  type="file"
                  accept="application/pdf,image/*"
                  className="sr-only"
                  onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                />
              </label>
            )}

            {!isUploadConfigured() && (
              <p className="text-[11px] text-amber-700">
                La subida de archivos no está configurada; puedes guardar la compra sin documento.
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" variant="outline" disabled={saving}>
              {saving
                ? "Guardando…"
                : form.status === "received"
                  ? "Guardar cambios"
                  : "Guardar borrador"}
            </Button>
            {form.status === "draft" && (
              <Button
                type="button"
                disabled={saving}
                onClick={() => void save(null, "received")}
              >
                {saving ? "Finalizando…" : "Guardar y finalizar"}
              </Button>
            )}
          </div>
        </form>
      )}

      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground">Cargando compras…</p>
      ) : purchases.length === 0 ? (
        <div className="mt-3 flex flex-col items-center gap-2 rounded-lg border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
          <ShoppingCart className="h-6 w-6" />
          <p>Sin ingresos registrados todavía.</p>
          <Button variant="outline" size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Registrar el primero
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {purchasePagination.pageItems.map((purchase) => {
            const units = purchase.items.reduce(
              (total, item) => total + itemUnits(item),
              0
            );
            return (
              <div key={purchase.id} className="rounded-lg border bg-card p-3">
                {(() => {
                  const expanded = expandedIds.has(purchase.id);
                  return (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((current) => {
                              const next = new Set(current);
                              if (next.has(purchase.id)) next.delete(purchase.id);
                              else next.add(purchase.id);
                              return next;
                            })
                          }
                          className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        >
                          <ChevronDown
                            className={`mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition ${expanded ? "rotate-180" : ""}`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium">{formatDate(purchase.date)}</p>
                              <span
                                className={`rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${
                                  purchase.status === "received"
                                    ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700"
                                    : "border-amber-500/30 bg-amber-500/10 text-amber-700"
                                }`}
                              >
                                {purchase.status === "received" ? "Ingresado" : "En ingreso"}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {purchase.items.length}{" "}
                              {purchase.items.length === 1 ? "producto" : "productos"}
                              {units > 0 ? ` · ${units} ${units === 1 ? "unidad" : "unidades"}` : ""}
                            </p>
                          </div>
                        </button>
                        <div className="flex shrink-0 gap-1">
                          {purchase.status === "draft" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Finalizar ingreso"
                              onClick={() => void finalize(purchase)}
                              disabled={busyId === purchase.id}
                            >
                              <Check className="h-4 w-4 text-emerald-600" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar compra"
                            onClick={() => openEdit(purchase)}
                            disabled={busyId === purchase.id}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Eliminar compra"
                            onClick={() => void remove(purchase)}
                            disabled={busyId === purchase.id}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="mt-2 border-t pt-2">
                          <div className="grid gap-1 sm:grid-cols-2">
                            {purchase.items.map((item, index) => {
                              const itemTotal = itemUnits(item);
                              const breakdown = variantBreakdown(item.quantities);
                              return (
                                <div
                                  key={`${item.productId ?? item.productName}-${index}`}
                                  className="rounded-md border bg-secondary/30 px-2 py-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="min-w-0 truncate text-[11px] font-medium">
                                      {item.productName}
                                    </span>
                                    {itemTotal > 0 ? (
                                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                                        {itemTotal} uds.
                                      </span>
                                    ) : null}
                                  </div>
                                  {breakdown && (
                                    <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                                      {breakdown}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {purchase.documentUrl && (
                            <a
                              href={purchase.documentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              {purchase.documentName || "Ver factura o boleta"}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}

                          {purchase.notes && (
                            <p className="mt-2 whitespace-pre-line text-[11px] leading-relaxed text-muted-foreground">
                              {purchase.notes}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            );
          })}
          <Pagination
            page={purchasePagination.page}
            pageSize={purchasePagination.pageSize}
            total={purchasePagination.total}
            totalPages={purchasePagination.totalPages}
            onPageChange={purchasePagination.setPage}
            onPageSizeChange={purchasePagination.setPageSize}
            pageSizeOptions={[5, 10, 20]}
            itemLabel="compras"
          />
        </div>
      )}
    </div>
  );
}
