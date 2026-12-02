import { useEffect, useMemo, useState } from "react";
import { Check, PackageCheck, PackagePlus, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  createPurchase,
  deletePurchase,
  subscribePurchases,
  updatePurchase,
} from "@/lib/supplier-purchases";
import { createSupplier } from "@/lib/suppliers";
import { stockColors } from "@/lib/stock";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

function productSizes(product: Product): string[] {
  return product.sizes.length > 0 ? product.sizes : ["Único"];
}

function buildQuantities(
  product: Product,
  source?: Record<string, Record<string, number>>
): Record<string, Record<string, number>> {
  const quantities: Record<string, Record<string, number>> = {};
  for (const color of stockColors(product)) {
    quantities[color] = {};
    for (const size of productSizes(product)) {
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

/** Ingreso de stock: crea un ingreso en borrador y lo finaliza para sumar stock. */
export function StockEntryPanel({
  products,
  suppliers,
  onCreateProduct,
}: {
  products: Product[];
  suppliers: Supplier[];
  onCreateProduct?: (supplierId: string) => void;
}) {
  const [supplierId, setSupplierId] = useState("");
  const [entries, setEntries] = useState<SupplierPurchase[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [busy, setBusy] = useState<"save" | "finalize" | "create" | "delete" | null>(null);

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
      return;
    }
    setDate(active.date || todayIso());
    setNotes(active.notes ?? "");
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

  const totalUnits = items.reduce((total, item) => total + itemUnits(item), 0);

  const changeSupplier = (id: string) => {
    setSupplierId(id);
    setActiveId(null);
    setItems([]);
    setNotes("");
    setDate(todayIso());
  };

  const registerSupplier = async () => {
    const name = newSupplierName.trim();
    if (!name) return toast.error("Escribe el nombre del proveedor.");
    if (suppliers.some((item) => item.name.trim().toLowerCase() === name.toLowerCase())) {
      return toast.error("Ya existe un proveedor con ese nombre.");
    }
    setCreatingSupplier(true);
    try {
      const id = await createSupplier({ name, productIds: [] });
      changeSupplier(id);
      setNewSupplierName("");
      setSupplierFormOpen(false);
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

  const setQuantity = (itemIndex: number, color: string, size: string, raw: string) => {
    const parsed = raw.trim() === "" ? 0 : Math.floor(Number(raw));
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

  const buildInput = (status: "draft" | "received") => ({
    supplierId,
    date,
    notes,
    status,
    items: items.map((item) => ({
      productId: item.productId,
      productName: item.name,
      quantities: item.quantities,
    })),
  });

  const saveDraft = async () => {
    if (!active) return;
    setBusy("save");
    try {
      await updatePurchase(supplierId, active.id, buildInput("draft"));
      toast.success("Ingreso guardado. Aún no afecta el stock.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el ingreso.");
    } finally {
      setBusy(null);
    }
  };

  const finalize = async () => {
    if (!active) return;
    if (items.length === 0) return toast.error("Agrega al menos un producto.");
    if (totalUnits === 0) return toast.error("Ingresa al menos una unidad.");
    const result = await Swal.fire({
      title: "¿Finalizar ingreso?",
      text: `Se sumarán ${totalUnits} ${totalUnits === 1 ? "unidad" : "unidades"} al stock de la tienda.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, finalizar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;
    setBusy("finalize");
    try {
      await updatePurchase(supplierId, active.id, buildInput("received"));
      toast.success("Ingreso finalizado. El stock fue actualizado.");
    } catch (error) {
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
            {suppliers.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSupplierFormOpen((open) => !open)}
              >
                {supplierFormOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {supplierFormOpen ? "Cancelar" : "Nuevo proveedor"}
              </Button>
            )}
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
            <p className="rounded-md border border-dashed bg-card px-3 py-2 text-xs text-muted-foreground">
              No hay proveedores registrados. Crea el primero para poder ingresar stock.
            </p>
          )}

          {(supplierFormOpen || suppliers.length === 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={newSupplierName}
                onChange={(event) => setNewSupplierName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void registerSupplier();
                  }
                }}
                placeholder="Nombre del proveedor"
                className="min-w-[12rem] flex-1"
                maxLength={120}
              />
              <Button
                type="button"
                onClick={() => void registerSupplier()}
                disabled={creatingSupplier || !newSupplierName.trim()}
              >
                {creatingSupplier ? "Registrando…" : "Registrar proveedor"}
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
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => toggleProduct(product)}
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
                  )}
                </div>

                {items.length > 0 && (
                  <div className="space-y-2">
                    {items.map((item, index) => {
                      const product = productById.get(item.productId);
                      if (!product) return null;
                      return (
                        <div key={item.productId} className="rounded-md border bg-secondary/20 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate text-xs font-medium">{item.name}</p>
                            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                              {itemUnits(item)} uds.
                            </span>
                          </div>
                          <div className="mt-2 space-y-1">
                            {stockColors(product).map((color) => {
                              const hex = product.colors.find((c) => c.name === color)?.hex;
                              return (
                                <div key={color} className="flex flex-wrap items-center gap-1">
                                  {hex ? (
                                    <span
                                      className="mr-0.5 h-2 w-2 shrink-0 rounded-full border border-primary/20"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ) : null}
                                  <span className="w-14 shrink-0 truncate text-[10px] text-muted-foreground">
                                    {color}
                                  </span>
                                  {productSizes(product).map((size) => (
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
                                        value={item.quantities[color]?.[size] || ""}
                                        onChange={(event) =>
                                          setQuantity(index, color, size, event.target.value)
                                        }
                                        placeholder="0"
                                        className="w-9 bg-transparent text-center tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                      />
                                    </label>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        </div>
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
                  {received.slice(0, 5).map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{formatDate(entry.date)}</span>
                        <span className="rounded-full border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700">
                          Ingresado
                        </span>
                      </div>
                      <span className="text-muted-foreground">
                        {purchaseUnits(entry)} {purchaseUnits(entry) === 1 ? "unidad" : "unidades"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
