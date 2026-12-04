import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, FileText, PackageCheck, PackagePlus, Plus, Trash2, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  createPurchase,
  deletePurchase,
  subscribePurchases,
  updatePurchase,
} from "@/lib/supplier-purchases";
import { createSupplier } from "@/lib/suppliers";
import { deleteFromR2, isUploadConfigured, uploadToR2 } from "@/lib/upload";
/* stock helpers no longer needed - stock managed via entries */
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination } from "@/components/ui/pagination";
import { usePagination } from "@/lib/use-pagination";
import type { Product } from "@/types/product";
import type { Supplier } from "@/types/supplier";
import type { SupplierPurchase, SupplierPurchaseItem } from "@/types/supplier-purchase";

type ItemDraft = {
  productId: string;
  name: string;
  quantities: Record<string, Record<string, number>>;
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

function draftItem(product: Product, source?: Record<string, Record<string, number>>): ItemDraft {
  return { productId: product.id, name: product.name, quantities: buildQuantities(product, source) };
}

function itemUnits(item: Pick<SupplierPurchaseItem, "quantities">): number {
  let total = 0;
  for (const bySize of Object.values(item.quantities)) {
    for (const qty of Object.values(bySize)) total += qty;
  }
  return total;
}

function purchaseUnits(purchase: SupplierPurchase): number {
  return purchase.items.reduce((total, item) => total + itemUnits(item), 0);
}

const MAX_DOCUMENT_SIZE = 15 * 1024 * 1024;

function purchaseDocumentFile(file: File, supplierName: string, date: string): File {
  const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : "";
  const safeDate = date || new Date().toISOString().slice(0, 10);
  const name = `Compra ${supplierName} ${safeDate}${ext}`.replace(/[\\/:*?"<>|]+/g, "").trim();
  return new File([file], name, { type: file.type, lastModified: file.lastModified });
}

function DraftItemCard({
  item,
  product,
  onSetQuantity,
  onSetQuantities,
  onEdit,
}: {
  item: ItemDraft;
  product: Product;
  onSetQuantity: (color: string, size: string, raw: string) => void;
  onSetQuantities: (next: Record<string, Record<string, number>>) => void;
  onEdit?: () => void;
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
        {onEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="min-w-0 truncate text-left text-xs font-medium underline-offset-2 hover:underline"
            title={`Editar ${item.name}`}
          >
            {item.name}
          </button>
        ) : (
          <p className="min-w-0 truncate text-xs font-medium">{item.name}</p>
        )}
        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
          {itemUnits(item)} uds.
        </span>
      </div>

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
                    min={0}
                    max={9999}
                    inputMode="numeric"
                    value={item.quantities[color]?.[size] ?? ""}
                    onChange={(event) => onSetQuantity(color, size, event.target.value)}
                    placeholder="0"
                    className="w-10 bg-transparent text-center tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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
    </div>
  );
}

/** Ingreso de stock: crea un ingreso en borrador y lo finaliza para sumar stock. */
export function StockEntryPanel({
  products,
  suppliers,
  onCreateProduct,
  onEditProduct,
}: {
  products: Product[];
  suppliers: Supplier[];
  onCreateProduct?: (supplierId: string) => void;
  onEditProduct?: (
    product: Product,
    entryQuantities: Record<string, Record<string, number>> | undefined,
    onSaveQuantities: (quantities: Record<string, Record<string, number>>) => void
  ) => void;
}) {
  const [supplierId, setSupplierId] = useState("");
  const [entries, setEntries] = useState<SupplierPurchase[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [documentUrl, setDocumentUrl] = useState("");
  const [documentName, setDocumentName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [removeDocument, setRemoveDocument] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [newSupplier, setNewSupplier] = useState({
    name: "",
    contactName: "",
    phone: "",
    email: "",
    notes: "",
  });
  const [busy, setBusy] = useState<"save" | "finalize" | "create" | "delete" | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!supplierId) {
      setEntries([]);
      setActiveId(null);
      return;
    }
    return subscribePurchases(supplierId, setEntries);
  }, [supplierId]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );
  const supplier = useMemo(
    () => suppliers.find((item) => item.id === supplierId) ?? null,
    [suppliers, supplierId]
  );
  const supplierProducts = useMemo(
    () =>
      (supplier?.productIds ?? [])
        .map((id) => productById.get(id))
        .filter((product): product is Product => Boolean(product)),
    [supplier, productById]
  );

  const drafts = entries.filter((entry) => entry.status === "draft");
  const received = entries.filter((entry) => entry.status === "received");
  const active = drafts.find((entry) => entry.id === activeId) ?? null;

  const receivedPagination = usePagination(received, {
    pageSize: 10,
    resetKey: supplierId,
  });

  useEffect(() => {
    if (!supplierId) return;
    if (activeId && drafts.some((entry) => entry.id === activeId)) return;
    setActiveId(drafts[0]?.id ?? null);
  }, [supplierId, drafts, activeId]);

  useEffect(() => {
    if (!active) {
      setDate(todayIso());
      setNotes("");
      setItems([]);
      setDocumentUrl("");
      setDocumentName("");
      setFile(null);
      setRemoveDocument(false);
      return;
    }
    setDate(active.date || todayIso());
    setNotes(active.notes ?? "");
    setDocumentUrl(active.documentUrl ?? "");
    setDocumentName(active.documentName ?? "");
    setFile(null);
    setRemoveDocument(false);
    setItems(
      active.items.map((item) => {
        const product = item.productId ? productById.get(item.productId) : undefined;
        return product
          ? draftItem(product, item.quantities)
          : {
              productId: item.productId ?? "",
              name: item.productName,
              quantities: item.quantities,
            };
      }).filter((item) => item.productId)
    );
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setItems((current) =>
      current.map((item) => {
        const product = productById.get(item.productId);
        if (!product) return item;
        const quantities = buildQuantities(product, item.quantities);
        if (
          item.name === product.name &&
          JSON.stringify(quantities) === JSON.stringify(item.quantities)
        )
          return item;
        return { ...item, name: product.name, quantities };
      })
    );
  }, [productById]);

  const totalUnits = items.reduce((total, item) => total + itemUnits(item), 0);

  const changeSupplier = (id: string) => {
    setSupplierId(id);
    setActiveId(null);
    setItems([]);
    setNotes("");
    setDate(todayIso());
  };

  const registerSupplier = async () => {
    const name = newSupplier.name.trim();
    if (!name) return toast.error("El nombre del proveedor es obligatorio.");
    if (suppliers.some((item) => item.name.trim().toLowerCase() === name.toLowerCase())) {
      return toast.error("Ya existe un proveedor con ese nombre.");
    }
    setCreatingSupplier(true);
    try {
      const id = await createSupplier({
        name,
        contactName: newSupplier.contactName.trim(),
        phone: newSupplier.phone.trim(),
        email: newSupplier.email.trim(),
        notes: newSupplier.notes.trim(),
        productIds: [],
      });
      changeSupplier(id);
      setNewSupplier({ name: "", contactName: "", phone: "", email: "", notes: "" });
      setSupplierModalOpen(false);
      toast.success("Proveedor registrado. Crea un ingreso para comenzar.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el proveedor.");
    } finally {
      setCreatingSupplier(false);
    }
  };

  const createDraft = async () => {
    if (!supplierId) return;
    setBusy("create");
    try {
      const id = await createPurchase({
        supplierId,
        date: todayIso(),
        items: [],
        status: "draft",
        notes: "",
      });
      setActiveId(id);
      toast.success("Ingreso creado. Agrega productos antes de finalizarlo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo crear el ingreso.");
    } finally {
      setBusy(null);
    }
  };

  const toggleProduct = (product: Product) => {
    setItems((current) => {
      const exists = current.some((item) => item.productId === product.id);
      return exists
        ? current.filter((item) => item.productId !== product.id)
        : [...current, draftItem(product)];
    });
  };

  const openProductEdit = (product: Product) => {
    onEditProduct?.(
      product,
      items.find((i) => i.productId === product.id)?.quantities,
      (quantities) => {
        setItems((current) => {
          const exists = current.some((i) => i.productId === product.id);
          if (exists) {
            return current.map((i) =>
              i.productId === product.id ? { ...i, name: product.name, quantities } : i
            );
          }
          return [...current, { productId: product.id, name: product.name, quantities }];
        });
      }
    );
  };

  const setQuantity = (itemIndex: number, color: string, size: string, raw: string) => {
    const parsed = raw.trim() === "" || raw.trim() === "-" ? 0 : Math.floor(Number(raw));
    if (!Number.isFinite(parsed)) return;
    const value = Math.min(9999, Math.max(0, parsed));
    setItems((current) =>
      current.map((item, index) =>
        index === itemIndex
          ? {
              ...item,
              quantities: {
                ...item.quantities,
                [color]: { ...item.quantities[color], [size]: value },
              },
            }
          : item
      )
    );
  };

  const selectFile = (next: File | null) => {
    if (next && next.size > MAX_DOCUMENT_SIZE) {
      toast.error("El documento supera el máximo de 15 MB.");
      return;
    }
    setFile(next);
    if (next) setRemoveDocument(false);
  };

  const buildInput = (
    status: "draft" | "received",
    doc: { documentUrl: string; documentName: string }
  ) => ({
    supplierId,
    date,
    notes,
    status,
    ...doc,
    items: items.map((item) => ({
      productId: item.productId,
      productName: item.name,
      quantities: item.quantities,
    })),
  });

  const saveDraft = async () => {
    if (!active) return;
    if (file && !isUploadConfigured()) {
      toast.error("La subida de documentos no está configurada.");
      return;
    }
    setBusy("save");
    let uploadedUrl: string | null = null;
    try {
      let nextDocUrl = removeDocument ? "" : documentUrl;
      let nextDocName = removeDocument ? "" : documentName;
      if (file) {
        uploadedUrl = await uploadToR2(
          purchaseDocumentFile(file, supplier?.name ?? "Proveedor", date),
          `suppliers/${supplierId}/purchases`
        );
        nextDocUrl = uploadedUrl;
        nextDocName = purchaseDocumentFile(file, supplier?.name ?? "Proveedor", date).name;
      }
      await updatePurchase(supplierId, active.id, buildInput("draft", { documentUrl: nextDocUrl, documentName: nextDocName }));
      if (documentUrl && documentUrl !== nextDocUrl) void deleteFromR2(documentUrl).catch(() => {});
      setDocumentUrl(nextDocUrl);
      setDocumentName(nextDocName);
      setFile(null);
      setRemoveDocument(false);
      toast.success("Ingreso guardado. Aún no afecta el stock.");
    } catch (error) {
      if (uploadedUrl) void deleteFromR2(uploadedUrl).catch(() => {});
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el ingreso.");
    } finally {
      setBusy(null);
    }
  };

  const finalize = async () => {
    if (!active) return;
    if (items.length === 0) return toast.error("Agrega al menos un producto.");
    if (totalUnits === 0) return toast.error("Ingresa al menos una unidad.");
    if (file && !isUploadConfigured()) {
      toast.error("La subida de documentos no está configurada.");
      return;
    }
    const action = `Se sumarán ${totalUnits} ${totalUnits === 1 ? "unidad" : "unidades"} al stock de la tienda.`;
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
    setBusy("finalize");
    let uploadedUrl: string | null = null;
    try {
      let nextDocUrl = removeDocument ? "" : documentUrl;
      let nextDocName = removeDocument ? "" : documentName;
      if (file) {
        uploadedUrl = await uploadToR2(
          purchaseDocumentFile(file, supplier?.name ?? "Proveedor", date),
          `suppliers/${supplierId}/purchases`
        );
        nextDocUrl = uploadedUrl;
        nextDocName = purchaseDocumentFile(file, supplier?.name ?? "Proveedor", date).name;
      }
      await updatePurchase(supplierId, active.id, buildInput("received", { documentUrl: nextDocUrl, documentName: nextDocName }));
      if (documentUrl && documentUrl !== nextDocUrl) void deleteFromR2(documentUrl).catch(() => {});
      setDocumentUrl(nextDocUrl);
      setDocumentName(nextDocName);
      setFile(null);
      setRemoveDocument(false);
      toast.success("Ingreso finalizado. El stock fue actualizado.");
    } catch (error) {
      if (uploadedUrl) void deleteFromR2(uploadedUrl).catch(() => {});
      toast.error(error instanceof Error ? error.message : "No se pudo finalizar el ingreso.");
    } finally {
      setBusy(null);
    }
  };

  const removeDraft = async () => {
    if (!active) return;
    const result = await Swal.fire({
      title: "¿Eliminar ingreso?",
      text: "Se eliminará este ingreso en borrador. No afecta el stock.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;
    setBusy("delete");
    try {
      await deletePurchase(supplierId, active.id);
      toast.success("Ingreso eliminado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar el ingreso.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Ingreso de stock</CardTitle>
        <CardDescription>
          Crea un ingreso, agrega productos mientras esté “En ingreso” y finalízalo para
          que las unidades pasen al stock de la tienda.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3 rounded-lg border bg-secondary/20 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <Label>Proveedor *</Label>
              <p className="text-[11px] text-muted-foreground">
                Todo ingreso comienza con un proveedor registrado.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSupplierModalOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" /> Nuevo proveedor
            </Button>
          </div>

          {suppliers.length > 0 ? (
            <Select value={supplierId} onValueChange={changeSupplier}>
              <SelectTrigger>
                <SelectValue placeholder="Selecciona un proveedor" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="rounded-md border border-dashed bg-card px-3 py-3 text-xs text-muted-foreground">
              <p>No hay proveedores registrados. Crea el primero para poder ingresar stock.</p>
              <Button
                type="button"
                size="sm"
                className="mt-2"
                onClick={() => setSupplierModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" /> Registrar proveedor
              </Button>
            </div>
          )}
        </div>

        {!supplier ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
            <PackagePlus className="h-6 w-6" />
            <p>Selecciona un proveedor para crear o continuar un ingreso.</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Ingresos de {supplier.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {drafts.length} en ingreso · {received.length} ingresados
                </p>
              </div>
              <Button type="button" onClick={() => void createDraft()} disabled={busy !== null}>
                <Plus className="h-4 w-4" /> Nuevo ingreso
              </Button>
            </div>

            {drafts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {drafts.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setActiveId(entry.id)}
                    className={`rounded-full border px-3 py-1 text-[11px] transition ${
                      entry.id === activeId
                        ? "border-primary/40 bg-secondary text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {formatDate(entry.date)} · {purchaseUnits(entry)} uds.
                  </button>
                ))}
              </div>
            )}

            {!active ? (
              <div className="rounded-lg border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
                {drafts.length === 0
                  ? "No hay ingresos en curso. Crea uno nuevo para agregar productos."
                  : "Selecciona un ingreso en curso."}
              </div>
            ) : (
              <div className="space-y-4 rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium">Ingreso en curso</p>
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        En ingreso
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Los productos no pasan al stock hasta finalizar el ingreso.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeDraft()}
                    disabled={busy !== null}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" /> Eliminar
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="stock-entry-date">Fecha</Label>
                    <Input
                      id="stock-entry-date"
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stock-entry-notes">Notas (opcional)</Label>
                    <Input
                      id="stock-entry-notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Factura, guía de despacho…"
                      maxLength={1000}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="stock-entry-document">Factura o documento de respaldo</Label>

                  {documentUrl && !removeDocument && !file && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-secondary/30 px-3 py-2 text-xs">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <a
                        href={documentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 flex-1 truncate underline-offset-2 hover:underline"
                      >
                        {documentName || "Ver documento adjunto"}
                      </a>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setRemoveDocument(true)}
                      >
                        Quitar
                      </Button>
                    </div>
                  )}

                  {removeDocument && (
                    <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
                      El documento actual se eliminará al guardar.{" "}
                      <button
                        type="button"
                        className="underline underline-offset-2"
                        onClick={() => setRemoveDocument(false)}
                      >
                        Deshacer
                      </button>
                    </p>
                  )}

                  {file && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-secondary/30 px-3 py-2 text-xs">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{file.name}</span>
                      <Button type="button" variant="ghost" size="icon" title="Quitar archivo" onClick={() => selectFile(null)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )}

                  {!file && (
                    <label
                      htmlFor="stock-entry-document"
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-3 text-xs text-muted-foreground transition hover:border-primary/30 hover:text-foreground"
                    >
                      <UploadCloud className="h-4 w-4" />
                      <span>
                        {documentUrl && !removeDocument
                          ? "Subir un documento nuevo (reemplaza el actual)"
                          : "Subir factura o documento (PDF o imagen, máx. 15 MB)"}
                      </span>
                      <input
                        id="stock-entry-document"
                        type="file"
                        accept="application/pdf,image/*"
                        className="sr-only"
                        onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                      />
                    </label>
                  )}

                  {!isUploadConfigured() && (
                    <p className="text-[11px] text-amber-700">
                      La subida de archivos no está configurada; puedes guardar el ingreso sin documento.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label>Productos de {supplier.name}</Label>
                    {onCreateProduct && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onCreateProduct(supplierId)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Crear producto
                      </Button>
                    )}
                  </div>
                  {supplierProducts.length === 0 ? (
                    <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                      Este proveedor aún no tiene productos asociados. Crea uno nuevo para
                      agregarlo a este ingreso.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {supplierProducts.map((product) => {
                        const added = items.some((item) => item.productId === product.id);
                        return (
                          <div
                            key={product.id}
                            className={`inline-flex items-center rounded-full border text-[11px] transition ${
                              added
                                ? "border-primary/40 bg-secondary text-foreground"
                                : "border-border bg-background text-muted-foreground hover:border-primary/25"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleProduct(product)}
                              className="inline-flex items-center gap-1 px-2 py-1 hover:text-foreground"
                              aria-label={added ? `Quitar ${product.name}` : `Agregar ${product.name}`}
                            >
                              {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openProductEdit(product)}
                              className="max-w-[14rem] truncate py-1 pr-2.5 text-left hover:text-foreground"
                              title={`Editar ${product.name}`}
                            >
                              {product.name}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {items.length > 0 && (
                  <div className="space-y-2">
                    {items.map((item, index) => {
                      const product = productById.get(item.productId);
                      if (!product) return null;
                      return (
                        <DraftItemCard
                          key={item.productId}
                          item={item}
                          product={product}
                          onSetQuantity={(color, size, raw) => setQuantity(index, color, size, raw)}
                          onSetQuantities={(next) =>
                            setItems((current) =>
                              current.map((entry, i) =>
                                i === index ? { ...entry, quantities: next } : entry
                              )
                            )
                          }
                          onEdit={() => openProductEdit(product)}
                        />
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                  <p className="text-[11px] text-muted-foreground">
                    Total: <span className="font-medium text-foreground">{totalUnits}</span>{" "}
                    {totalUnits === 1 ? "unidad" : "unidades"}. No se suma al stock hasta finalizar.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void saveDraft()}
                      disabled={busy !== null}
                    >
                      {busy === "save" ? "Guardando…" : "Guardar"}
                    </Button>
                    <Button type="button" onClick={() => void finalize()} disabled={busy !== null}>
                      <PackageCheck className="h-4 w-4" />
                      {busy === "finalize" ? "Finalizando…" : "Finalizar ingreso"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {received.length > 0 && (
              <div className="border-t pt-4">
                <p className="text-[10px] uppercase tracking-brand text-muted-foreground">
                  Ingresos finalizados
                </p>
                <div className="mt-2 space-y-1.5">
                  {receivedPagination.pageItems.map((entry) => {
                    const expanded = expandedIds.has(entry.id);
                    const units = purchaseUnits(entry);
                    return (
                      <div key={entry.id} className="rounded-md border bg-card text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((current) => {
                              const next = new Set(current);
                              if (next.has(entry.id)) next.delete(entry.id);
                              else next.add(entry.id);
                              return next;
                            })
                          }
                          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition ${expanded ? "rotate-180" : ""}`}
                            />
                            <span className="font-medium">{formatDate(entry.date)}</span>
                            <span className="rounded-full border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700">
                              Ingresado
                            </span>
                          </div>
                          <span className="shrink-0 text-muted-foreground">
                            {units} {units === 1 ? "unidad" : "unidades"}
                          </span>
                        </button>

                        {expanded && (
                          <div className="space-y-2 border-t px-2.5 py-2">
                            {entry.items.length > 0 && (
                              <div className="space-y-1">
                                {entry.items.map((item, idx) => (
                                  <div key={`${item.productId ?? item.productName}-${idx}`} className="flex justify-between gap-2">
                                    <span className="min-w-0 truncate">{item.productName}</span>
                                    <span className="shrink-0 tabular-nums text-muted-foreground">{itemUnits(item)} uds.</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {entry.notes && <p className="text-muted-foreground">Nota: {entry.notes}</p>}
                            {entry.documentUrl && (
                              <a
                                href={entry.documentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {entry.documentName || "Ver documento"}
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <Pagination
                  page={receivedPagination.page}
                  pageSize={receivedPagination.pageSize}
                  total={receivedPagination.total}
                  totalPages={receivedPagination.totalPages}
                  onPageChange={receivedPagination.setPage}
                  onPageSizeChange={receivedPagination.setPageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="ingresos"
                  className="mt-3"
                />
              </div>
            )}
          </div>
        )}

        {supplierModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Registrar proveedor"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSupplierModalOpen(false);
            }}
          >
            <div className="w-full max-w-lg rounded-lg border bg-card p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-medium">Nuevo proveedor</p>
                  <p className="text-[11px] text-muted-foreground">
                    Registra los datos del proveedor para usarlo en este ingreso.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setSupplierModalOpen(false)}
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-supplier-name">Nombre *</Label>
                  <Input
                    id="new-supplier-name"
                    value={newSupplier.name}
                    onChange={(event) =>
                      setNewSupplier((current) => ({ ...current, name: event.target.value }))
                    }
                    placeholder="Nombre del proveedor"
                    maxLength={120}
                    autoFocus
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-supplier-contact">Contacto</Label>
                  <Input
                    id="new-supplier-contact"
                    value={newSupplier.contactName}
                    onChange={(event) =>
                      setNewSupplier((current) => ({ ...current, contactName: event.target.value }))
                    }
                    placeholder="Nombre de contacto"
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-supplier-phone">Teléfono</Label>
                  <Input
                    id="new-supplier-phone"
                    value={newSupplier.phone}
                    onChange={(event) =>
                      setNewSupplier((current) => ({ ...current, phone: event.target.value }))
                    }
                    placeholder="+56 9 ..."
                    maxLength={40}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-supplier-email">Correo</Label>
                  <Input
                    id="new-supplier-email"
                    type="email"
                    value={newSupplier.email}
                    onChange={(event) =>
                      setNewSupplier((current) => ({ ...current, email: event.target.value }))
                    }
                    placeholder="correo@proveedor.cl"
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-supplier-notes">Notas</Label>
                  <Textarea
                    id="new-supplier-notes"
                    value={newSupplier.notes}
                    onChange={(event) =>
                      setNewSupplier((current) => ({ ...current, notes: event.target.value }))
                    }
                    placeholder="Observaciones, condiciones, etc."
                    rows={3}
                    maxLength={500}
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSupplierModalOpen(false)}
                  disabled={creatingSupplier}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={() => void registerSupplier()}
                  disabled={creatingSupplier}
                >
                  {creatingSupplier ? "Registrando…" : "Registrar proveedor"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
