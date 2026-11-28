import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Loader2,
  Mail,
  MapPin,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Truck,
  UserRoundSearch,
  X,
} from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  createManualOrder,
  deleteOrder,
  setOrderStatus,
  subscribeOrders,
  updateOrder,
} from "@/lib/orders";
import { notifyOrderEmail, type OrderEmailEvent } from "@/lib/email";
import { auth } from "@/lib/firebase";
import { SHIPPING_CARRIERS, isKnownCarrier } from "@/lib/shipping";
import { stockColors, variantStock } from "@/lib/stock";
import { usePagination } from "@/lib/use-pagination";
import { formatCLP } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Order, OrderCustomer, OrderItem, OrderStatus } from "@/types/order";
import type { Product } from "@/types/product";

type Filter = "todas" | OrderStatus;

type EditForm = {
  customer: OrderCustomer;
  coupon: string;
  discount: number;
  notes: string;
  items: OrderItem[];
};

type ManualItem = {
  productId: string;
  name: string;
  image: string;
  color: string;
  size: string;
  qty: number;
  price: number;
};

const STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "pagado", label: "Pagado" },
  { value: "enviado", label: "Enviado" },
  { value: "aprobada", label: "Aprobada" },
  { value: "rechazada", label: "Rechazada" },
];

function isSale(status: OrderStatus): boolean {
  return status === "aprobada" || status === "pagado" || status === "enviado";
}

function formatDateTime(value?: string): string {
  if (!value) return "Sin fecha";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(status: OrderStatus): string {
  return STATUS_OPTIONS.find((s) => s.value === status)?.label ?? "Pendiente";
}

const EMAIL_EVENT_LABELS: Record<string, string> = {
  confirmation: "Confirmación",
  aprobada: "Pedido confirmado",
  pagado: "Pago recibido",
  enviado: "Pedido enviado",
  rechazada: "Pedido rechazado",
  actualizada: "Pedido actualizado",
};

/** Último correo enviado del pedido, si hay alguno. */
function lastEmail(order: Order): { event: string; sentAt?: string } | null {
  const entries = Object.entries(order.emails ?? {}).filter(([, state]) => state?.sentAt);
  if (entries.length === 0) return null;
  entries.sort((a, b) => (b[1].sentAt ?? "").localeCompare(a[1].sentAt ?? ""));
  return { event: entries[0][0], sentAt: entries[0][1].sentAt };
}

function StatusBadge({ status }: { status: OrderStatus }) {
  const className =
    status === "aprobada" || status === "pagado"
      ? "border-emerald-600/20 bg-emerald-600/10 text-emerald-700"
      : status === "enviado"
        ? "border-sky-600/20 bg-sky-600/10 text-sky-700"
        : status === "rechazada"
          ? "border-destructive/20 bg-destructive/10 text-destructive"
          : "border-amber-600/20 bg-amber-500/10 text-amber-700";
  return (
    <Badge variant="outline" className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

function itemCount(order: Order): number {
  return order.items.reduce((sum, item) => sum + item.qty, 0);
}

function formSubtotal(items: OrderItem[] | ManualItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function emptyManualItem(): ManualItem {
  return {
    productId: "",
    name: "",
    image: "",
    color: "",
    size: "",
    qty: 1,
    price: 0,
  };
}

/**
 * Selector de proveedor de envío con opción «Otro» para couriers que no están
 * en la lista. El valor guardado es el texto final (lista o escrito a mano).
 */
function CarrierField({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [custom, setCustom] = useState(() => Boolean(value) && !isKnownCarrier(value));

  return (
    <div>
      <select
        id={id}
        value={custom ? "__otro__" : value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "__otro__") {
            setCustom(true);
            onChange("");
          } else {
            setCustom(false);
            onChange(next);
          }
        }}
        className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <option value="">Sin especificar</option>
        {SHIPPING_CARRIERS.map((carrier) => (
          <option key={carrier} value={carrier}>
            {carrier}
          </option>
        ))}
        <option value="__otro__">Otro…</option>
      </select>
      {custom && (
        <Input
          className="mt-2 h-10"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Nombre del proveedor"
        />
      )}
    </div>
  );
}

export function OrdersManager({ products = [] }: { products?: Product[] }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("todas");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailBusyId, setEmailBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);

  // Registro manual
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualStatus, setManualStatus] = useState<OrderStatus>("pagado");
  const [manualCustomer, setManualCustomer] = useState<OrderCustomer>({
    name: "",
    phone: "",
    email: "",
    address: "",
    city: "",
  });
  const [manualCoupon, setManualCoupon] = useState("");
  const [manualDiscount, setManualDiscount] = useState(0);
  const [manualNotes, setManualNotes] = useState("");
  const [manualCarrier, setManualCarrier] = useState("");
  const [manualTracking, setManualTracking] = useState("");
  const [manualItems, setManualItems] = useState<ManualItem[]>([emptyManualItem()]);
  const [selectedCustomerKey, setSelectedCustomerKey] = useState("");

  const knownCustomers = useMemo(() => {
    const map = new Map<string, OrderCustomer & { key: string; label: string }>();
    // prefer most recent occurrence
    const sorted = [...orders].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    for (const order of sorted) {
      const c = order.customer;
      const email = (order.customerEmail || c.email || "").trim().toLowerCase();
      const phone = (c.phone || "").replace(/\s+/g, "").trim();
      const name = (c.name || "").trim().toLowerCase();
      const key = email || (phone ? `${phone}|${name}` : name ? `name:${name}` : "");
      if (!key || map.has(key)) continue;
      if (!c.name && !c.phone && !c.address) continue;
      const label = [c.name || "Sin nombre", c.phone, c.city].filter(Boolean).join(" · ");
      map.set(key, {
        key,
        label,
        name: c.name || "",
        phone: c.phone || "",
        email: c.email,
        address: c.address || "",
        city: c.city || "",
      });
    }
    return Array.from(map.values());
  }, [orders]);

  const fillManualCustomer = (key: string) => {
    setSelectedCustomerKey(key);
    const found = knownCustomers.find((c) => c.key === key);
    if (!found) return;
    setManualCustomer({
      name: found.name,
      phone: found.phone,
      email: found.email,
      address: found.address,
      city: found.city,
    });
  };

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeOrders((next) => {
      setOrders(next);
      setLoading(false);
    });
    return unsubscribe;
  }, [reloadKey]);

  const stats = useMemo(() => {
    const pending = orders.filter((order) => order.status === "pendiente");
    const sales = orders.filter((order) => isSale(order.status));
    const rejected = orders.filter((order) => order.status === "rechazada");
    return {
      pending: pending.length,
      pendingUnits: pending.reduce((sum, order) => sum + itemCount(order), 0),
      sales: sales.length,
      salesTotal: sales.reduce(
        (sum, order) => sum + Math.max(0, order.subtotal - (order.discount ?? 0)),
        0
      ),
      rejected: rejected.length,
    };
  }, [orders]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter !== "todas" && order.status !== filter) return false;
      if (!term) return true;
      return [order.code, order.customer.name, order.customer.phone, order.customer.city, order.customer.address]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [orders, filter, query]);

  const orderPagination = usePagination(visible, {
    pageSize: 10,
    resetKey: `${filter}|${query}`,
  });

  const adminEmail = auth?.currentUser?.email ?? "admin";
  const catalog = useMemo(
    () =>
      products
        .filter((p) => p.active !== false && p.published !== false)
        .sort((a, b) => a.name.localeCompare(b.name, "es")),
    [products]
  );

  const startEdit = (order: Order) => {
    setEditingId(order.id);
    setExpandedId(order.id);
    setEditForm({
      customer: { ...order.customer },
      coupon: order.coupon ?? "",
      discount: order.discount ?? 0,
      notes: order.notes ?? "",
      items: order.items.map((item) => ({ ...item })),
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
  };

  const updateCustomer = (field: keyof OrderCustomer, value: string) => {
    setEditForm((current) =>
      current ? { ...current, customer: { ...current.customer, [field]: value } } : current
    );
  };

  const updateItem = (index: number, patch: Partial<OrderItem>) => {
    setEditForm((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item, itemIndex) =>
              itemIndex === index ? { ...item, ...patch } : item
            ),
          }
        : current
    );
  };

  const removeEditItem = (index: number) => {
    setEditForm((current) =>
      current ? { ...current, items: current.items.filter((_, i) => i !== index) } : current
    );
  };

  const addEditItem = () => {
    setEditForm((current) =>
      current
        ? {
            ...current,
            items: [
              ...current.items,
              { productId: "", name: "", image: "", size: "", color: "", qty: 1, price: 0 },
            ],
          }
        : current
    );
  };

  const selectEditProduct = (index: number, productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      updateItem(index, { productId: "", name: "", image: "", color: "", size: "", price: 0 });
      return;
    }
    const colors = stockColors(product);
    const color = colors[0] ?? "Único";
    const size =
      product.sizes.find((option) => variantStock(product, option, color) !== 0) ??
      product.sizes[0] ??
      "Único";
    updateItem(index, {
      productId: product.id,
      name: product.name,
      image: product.images[0] ?? "",
      color,
      size,
      qty: 1,
      price: product.price,
    });
  };

  const validateEdit = (): string => {
    if (!editForm) return "No hay datos para guardar.";
    if (editForm.customer.name.trim().length < 2) return "Escribe el nombre de la clienta.";
    if (editForm.customer.phone.replace(/\D/g, "").length < 8) return "Escribe un teléfono válido.";
    if (editForm.customer.address.trim().length < 4) return "Escribe la dirección de envío.";
    if (editForm.customer.city.trim().length < 2) return "Indica la comuna o ciudad.";
    if (editForm.items.length === 0) return "La orden debe tener al menos un producto.";
    for (const item of editForm.items) {
      if (!item.name.trim()) return "Cada producto necesita un nombre.";
      if (!item.size.trim()) return "Cada producto necesita una talla.";
      if (!item.color.trim()) return "Cada producto necesita un color.";
      if (item.qty < 1) return "La cantidad debe ser al menos 1.";
      if (item.price < 0) return "El precio no puede ser negativo.";
    }
    return "";
  };

  const saveEdit = async (order: Order) => {
    if (!editForm) return;
    const validation = validateEdit();
    if (validation) {
      toast.error(validation);
      return;
    }

    setSaving(true);
    try {
      await updateOrder(order.id, {
        customer: {
          name: editForm.customer.name.trim(),
          phone: editForm.customer.phone.trim(),
          email: editForm.customer.email?.trim() || undefined,
          address: editForm.customer.address.trim(),
          city: editForm.customer.city.trim(),
        },
        coupon: editForm.coupon,
        discount: editForm.discount,
        notes: editForm.notes,
        items: editForm.items.map((item) => ({
          productId: item.productId.trim(),
          name: item.name.trim(),
          image: item.image?.trim() || undefined,
          size: item.size.trim(),
          color: item.color.trim(),
          qty: Math.max(1, Math.floor(item.qty || 1)),
          price: Math.max(0, Math.round(item.price || 0)),
        })),
      });
      const email = editForm.customer.email?.trim() || order.customer.email?.trim();
      toast.success(
        email
          ? `Orden ${order.code} actualizada y correo enviado al comprador.`
          : `Orden ${order.code} actualizada.`
      );
      cancelEdit();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar la orden.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (order: Order, nextStatus: OrderStatus) => {
    if (nextStatus === order.status) return;

    const units = itemCount(order);
    const nextSale = isSale(nextStatus);
    const currentSale = isSale(order.status);
    const deducting = nextSale && !order.stockApplied;
    const restoring = order.stockApplied && !nextSale;
    const title = `¿Cambiar la orden ${order.code} a ${statusLabel(nextStatus)}?`;
    const html = deducting
      ? `Se descontarán <b>${units} ${units === 1 ? "unidad" : "unidades"}</b> del stock de los productos de la orden.`
      : restoring
        ? `Se devolverán <b>${units} ${units === 1 ? "unidad" : "unidades"}</b> al stock de los productos de la orden.`
        : nextSale && currentSale
          ? `La orden seguirá como venta confirmada; el stock ya está descontado.`
          : `La orden quedará en estado <b>${statusLabel(nextStatus)}</b>.`;

    const result =
      nextStatus === "rechazada"
        ? await Swal.fire({
            title,
            html,
            input: "textarea",
            inputLabel: "Motivo (opcional)",
            inputPlaceholder: "Ej: sin stock, datos incompletos, pago no confirmado…",
            showCancelButton: true,
            confirmButtonText: "Sí, rechazar",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#49372D",
          })
        : nextStatus === "enviado"
          ? await Swal.fire({
              title,
              html: `${html}
                <div style="margin-top:16px;text-align:left;">
                  <label for="swal-carrier" style="display:block;font-size:12px;color:#49372D;margin-bottom:4px;">Proveedor de envío</label>
                  <select id="swal-carrier" class="swal2-select" style="display:flex;width:100%;margin:0 0 14px;">
                    <option value="">Sin especificar</option>
                    ${SHIPPING_CARRIERS.map((carrier) => `<option value="${carrier}">${carrier}</option>`).join("")}
                    <option value="__otro__">Otro…</option>
                  </select>
                  <input id="swal-carrier-other" class="swal2-input" style="display:none;width:100%;margin:0 0 14px;" placeholder="Nombre del proveedor" />
                  <label for="swal-tracking" style="display:block;font-size:12px;color:#49372D;margin-bottom:4px;">Número de seguimiento (opcional)</label>
                  <input id="swal-tracking" class="swal2-input" style="width:100%;margin:0;" placeholder="Ej: 1234567890" />
                </div>
                <p style="margin-top:12px;font-size:12px;color:#7A6C61;">El proveedor y el número se incluyen en el correo de «pedido en camino».</p>`,
              focusConfirm: false,
              showCancelButton: true,
              confirmButtonText: "Sí, marcar enviado",
              cancelButtonText: "Cancelar",
              confirmButtonColor: "#49372D",
              didOpen: () => {
                const select = document.getElementById("swal-carrier") as HTMLSelectElement | null;
                const other = document.getElementById("swal-carrier-other") as HTMLInputElement | null;
                const tracking = document.getElementById("swal-tracking") as HTMLInputElement | null;
                if (tracking) tracking.value = order.trackingNumber ?? "";
                if (!select) return;
                if (order.carrier && !isKnownCarrier(order.carrier)) {
                  select.value = "__otro__";
                  if (other) {
                    other.value = order.carrier;
                    other.style.display = "block";
                  }
                } else if (order.carrier) {
                  select.value = order.carrier;
                }
                select.addEventListener("change", () => {
                  if (!other) return;
                  const custom = select.value === "__otro__";
                  other.style.display = custom ? "block" : "none";
                  if (custom) other.focus();
                });
              },
              preConfirm: () => {
                const select = document.getElementById("swal-carrier") as HTMLSelectElement | null;
                const other = document.getElementById("swal-carrier-other") as HTMLInputElement | null;
                const tracking = document.getElementById("swal-tracking") as HTMLInputElement | null;
                const carrier =
                  select?.value === "__otro__" ? (other?.value.trim() ?? "") : (select?.value ?? "");
                return { carrier, tracking: tracking?.value.trim() ?? "" };
              },
            })
          : await Swal.fire({
              title,
              html,
              icon: "question",
              showCancelButton: true,
              confirmButtonText: "Sí, cambiar",
              cancelButtonText: "Cancelar",
              confirmButtonColor: "#49372D",
            });
    if (!result.isConfirmed) return;

    setBusyId(order.id);
    try {
      const shipped =
        nextStatus === "enviado" && result.value && typeof result.value === "object"
          ? (result.value as { carrier?: string; tracking?: string })
          : null;
      await setOrderStatus(
        order.id,
        nextStatus,
        adminEmail,
        nextStatus === "rechazada" && typeof result.value === "string" ? result.value : "",
        shipped?.tracking ?? "",
        shipped?.carrier ?? ""
      );
      const message = deducting
        ? `Orden ${order.code} marcada como ${statusLabel(nextStatus)} y stock descontado.`
        : restoring
          ? `Orden ${order.code} marcada como ${statusLabel(nextStatus)} y stock devuelto.`
          : `Orden ${order.code} actualizada a ${statusLabel(nextStatus)}.`;
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cambiar el estado.");
    } finally {
      setBusyId(null);
    }
  };

  /** Reenvía el correo del estado actual (o la confirmación si sigue pendiente). */
  const resendEmail = async (order: Order) => {
    const event: OrderEmailEvent = order.status === "pendiente" ? "confirmation" : order.status;
    setEmailBusyId(order.id);
    try {
      await notifyOrderEmail(order.id, event, { force: true });
      toast.success(
        `Correo reenviado a ${order.customerEmail || order.customer.email || "la clienta"}.`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo enviar el correo."
      );
    } finally {
      setEmailBusyId(null);
    }
  };

  const removeOrder = async (order: Order) => {    const result = await Swal.fire({
      title: `¿Eliminar la orden ${order.code}?`,
      html: order.stockApplied
        ? "Se eliminará el registro y se devolverá al stock lo descontado.<br/>Esta acción no se puede deshacer."
        : "Se eliminará el registro de la orden.<br/>Esta acción no se puede deshacer.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;

    setBusyId(order.id);
    try {
      await deleteOrder(order.id);
      if (editingId === order.id) cancelEdit();
      toast.success(`Orden ${order.code} eliminada${order.stockApplied ? " y stock devuelto" : ""}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar la orden.");
    } finally {
      setBusyId(null);
    }
  };

  // --------- Manual order form ---------
  const resetManual = () => {
    setManualStatus("pagado");
    setManualCustomer({ name: "", phone: "", email: "", address: "", city: "" });
    setManualCoupon("");
    setManualDiscount(0);
    setManualNotes("");
    setManualCarrier("");
    setManualTracking("");
    setManualItems([emptyManualItem()]);
    setSelectedCustomerKey("");
  };

  const updateManualCustomer = (field: keyof OrderCustomer, value: string) => {
    setManualCustomer((c) => ({ ...c, [field]: value }));
  };

  const updateManualItem = (index: number, patch: Partial<ManualItem>) => {
    setManualItems((items) => items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const selectManualProduct = (index: number, productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      updateManualItem(index, { productId: "", name: "", image: "", color: "", size: "", price: 0 });
      return;
    }
    const colors = stockColors(product);
    const color = colors[0] ?? "Único";
    // Parte con la primera talla que tenga stock en el color elegido.
    const size =
      product.sizes.find((option) => variantStock(product, option, color) !== 0) ??
      product.sizes[0] ??
      "Único";
    updateManualItem(index, {
      productId: product.id,
      name: product.name,
      image: product.images[0] ?? "",
      color,
      size,
      qty: 1,
      price: product.price,
    });
  };

  const addManualItem = () => setManualItems((items) => [...items, emptyManualItem()]);
  const removeManualItem = (index: number) =>
    setManualItems((items) => (items.length <= 1 ? items : items.filter((_, i) => i !== index)));

  const saveManual = async () => {
    if (manualCustomer.name.trim().length < 2) return toast.error("Escribe el nombre de la clienta.");
    if (manualCustomer.phone.replace(/\D/g, "").length < 8) return toast.error("Escribe un teléfono válido.");
    if (manualCustomer.address.trim().length < 4) return toast.error("Escribe la dirección de envío.");
    if (manualCustomer.city.trim().length < 2) return toast.error("Indica la comuna o ciudad.");

    for (const item of manualItems) {
      if (!item.productId || !item.color) continue;
      const product = products.find((p) => p.id === item.productId);
      if (product && product.sizes.length > 0 && !item.size) {
        return toast.error(`«${product.name}» no tiene tallas con stock en ${item.color}.`);
      }
    }

    const items: OrderItem[] = manualItems.map((it) => ({
      productId: it.productId.trim(),
      name: it.name.trim(),
      image: it.image.trim() || undefined,
      size: it.size.trim(),
      color: it.color.trim(),
      qty: Math.max(1, Math.floor(it.qty || 1)),
      price: Math.max(0, Math.round(it.price || 0)),
    }));
    if (items.length === 0) return toast.error("Agrega al menos un producto.");
    for (const item of items) {
      if (!item.name) return toast.error("Cada producto necesita un nombre.");
      if (!item.size) return toast.error("Cada producto necesita una talla.");
      if (!item.color) return toast.error("Cada producto necesita un color.");
    }

    setManualSaving(true);
    try {
      const order = await createManualOrder({
        customer: {
          name: manualCustomer.name.trim(),
          phone: manualCustomer.phone.trim(),
          email: manualCustomer.email?.trim() || undefined,
          address: manualCustomer.address.trim(),
          city: manualCustomer.city.trim(),
        },
        items,
        subtotal: formSubtotal(items),
        discount: manualDiscount,
        coupon: manualCoupon.trim() || undefined,
        notes: manualNotes.trim() || undefined,
        status: manualStatus,
        trackingNumber: manualStatus === "enviado" ? manualTracking.trim() || undefined : undefined,
        carrier: manualStatus === "enviado" ? manualCarrier.trim() || undefined : undefined,
        adminEmail,
      });
      toast.success(
        isSale(order.status)
          ? `Pedido ${order.code} registrado (${statusLabel(order.status)}) y stock descontado.`
          : `Pedido ${order.code} registrado como pendiente.`
      );
      resetManual();
      setManualOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el pedido.");
    } finally {
      setManualSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-3xl">
              {stats.pending}
              <Clock className="h-5 w-5 text-amber-600" />
            </CardTitle>
            <CardDescription>
              Órdenes pendientes · {stats.pendingUnits} {stats.pendingUnits === 1 ? "unidad" : "unidades"}
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-3xl">
              {stats.sales}
              <PackageCheck className="h-5 w-5 text-emerald-600" />
            </CardTitle>
            <CardDescription>Ventas realizadas (aprobada/pagado/enviado)</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-3xl">{formatCLP(stats.salesTotal)}</CardTitle>
            <CardDescription>Total ventas realizadas</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-3xl">
              {stats.rejected}
              <X className="h-5 w-5 text-destructive" />
            </CardTitle>
            <CardDescription>Órdenes rechazadas</CardDescription>
          </CardHeader>
        </Card>
      </div>

      {manualOpen ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Registrar pedido manual</CardTitle>
                <CardDescription>
                  Registra ventas cerradas por WhatsApp u otros medios. Si el estado es pagado, enviado o
                  aprobado, se validará y descontará el stock al guardar.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setManualOpen(false)}>
                <X className="h-4 w-4" /> Cerrar
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {knownCustomers.length > 0 && (
              <div className="max-w-md">
                <Label>Seleccionar cliente</Label>
                <Select value={selectedCustomerKey || "none"} onValueChange={(v) => fillManualCustomer(v === "none" ? "" : v)}>
                  <SelectTrigger className="mt-1 h-10">
                    <div className="flex items-center gap-2 truncate">
                      <UserRoundSearch className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <SelectValue placeholder="Elegir cliente para autocompletar" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin seleccionar</SelectItem>
                    {knownCustomers.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="m-name">Nombre completo *</Label>
                <Input id="m-name" value={manualCustomer.name} onChange={(e) => updateManualCustomer("name", e.target.value)} className="mt-1 h-10" />
              </div>
              <div>
                <Label htmlFor="m-phone">Teléfono *</Label>
                <Input id="m-phone" value={manualCustomer.phone} onChange={(e) => updateManualCustomer("phone", e.target.value)} className="mt-1 h-10" />
              </div>
              <div>
                <Label htmlFor="m-email">Correo</Label>
                <Input id="m-email" type="email" value={manualCustomer.email ?? ""} onChange={(e) => updateManualCustomer("email", e.target.value)} className="mt-1 h-10" />
              </div>
              <div className="lg:col-span-2">
                <Label htmlFor="m-address">Dirección *</Label>
                <Input id="m-address" value={manualCustomer.address} onChange={(e) => updateManualCustomer("address", e.target.value)} className="mt-1 h-10" />
              </div>
              <div>
                <Label htmlFor="m-city">Comuna / Ciudad *</Label>
                <Input id="m-city" value={manualCustomer.city} onChange={(e) => updateManualCustomer("city", e.target.value)} className="mt-1 h-10" />
              </div>
              <div>
                <Label>Estado</Label>
                <Select value={manualStatus} onValueChange={(v) => setManualStatus(v as OrderStatus)}>
                  <SelectTrigger className="mt-1 h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pendiente">Pendiente</SelectItem>
                    <SelectItem value="pagado">Pagado</SelectItem>
                    <SelectItem value="enviado">Enviado</SelectItem>
                  </SelectContent>
                </Select>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isSale(manualStatus) ? "Se descontará stock al guardar." : "No descuenta stock."}
                </p>
              </div>
              {manualStatus === "enviado" && (
                <>
                  <div>
                    <Label htmlFor="m-carrier">Proveedor de envío</Label>
                    <CarrierField id="m-carrier" value={manualCarrier} onChange={setManualCarrier} />
                  </div>
                  <div>
                    <Label htmlFor="m-tracking">Número de seguimiento</Label>
                    <Input
                      id="m-tracking"
                      value={manualTracking}
                      onChange={(event) => setManualTracking(event.target.value)}
                      className="mt-1 h-10"
                      placeholder="Ej: 1234567890"
                    />
                  </div>
                </>
              )}
              <div>
                <Label htmlFor="m-coupon">Cupón</Label>
                <Input
                  id="m-coupon"
                  value={manualCoupon}
                  onChange={(e) => {
                    const code = e.target.value.toUpperCase().replace(/[^A-Z0-9-_]/g, "").slice(0, 24);
                    setManualCoupon(code);
                    if (!code) setManualDiscount(0);
                  }}
                  className="mt-1 h-10 uppercase placeholder:normal-case"
                  placeholder="Código"
                />
              </div>
              <div>
                <Label htmlFor="m-discount">Descuento (CLP)</Label>
                <Input
                  id="m-discount"
                  type="number"
                  min={0}
                  value={manualDiscount}
                  onChange={(e) =>
                    setManualDiscount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                  className="mt-1 h-10"
                  placeholder="0"
                  disabled={!manualCoupon.trim()}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <Label htmlFor="m-notes">Notas (canal, referencia, etc.)</Label>
                <Textarea id="m-notes" value={manualNotes} onChange={(e) => setManualNotes(e.target.value)} rows={2} className="mt-1" placeholder="Ej: Venta por WhatsApp, transferencia confirmada" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Productos</p>
                <Button type="button" variant="outline" size="sm" onClick={addManualItem}>
                  <Plus className="h-3.5 w-3.5" /> Agregar ítem
                </Button>
              </div>
              <div className="mt-2 space-y-3">
                {manualItems.map((item, index) => {
                  const product = products.find((p) => p.id === item.productId);
                  const colors = product ? stockColors(product) : [];
                  const sizes = product?.sizes ?? [];
                  // Solo las tallas con stock (o sin información registrada) del
                  // color elegido; así el pedido manual no ofrece variantes agotadas.
                  const availableSizes =
                    product && item.color
                      ? sizes.filter((size) => variantStock(product, size, item.color) !== 0)
                      : sizes;
                  const stockInfo =
                    product && item.color && item.size ? variantStock(product, item.size, item.color) : null;
                  return (
                    <div key={index} className="rounded-md border bg-card p-3">
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                        <div className="lg:col-span-2">
                          <Label className="text-[10px]">Producto del catálogo</Label>
                          <Select value={item.productId || "__none__"} onValueChange={(v) => selectManualProduct(index, v === "__none__" ? "" : v)}>
                            <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Selecciona un producto" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Producto personalizado</SelectItem>
                              {catalog.map((p) => (
                                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="lg:col-span-2">
                          <Label className="text-[10px]">Nombre</Label>
                          <Input value={item.name} onChange={(e) => updateManualItem(index, { name: e.target.value })} className="mt-1 h-9" placeholder="Nombre del producto" />
                        </div>
                        <div>
                          <Label className="text-[10px]">Color</Label>
                          {colors.length > 0 ? (
                            <Select
                              value={item.color || colors[0]}
                              onValueChange={(v) => {
                                // Al cambiar de color, la talla pasa a la primera
                                // que tenga stock en ese color.
                                const nextSizes = product
                                  ? product.sizes.filter(
                                      (size) => variantStock(product, size, v) !== 0
                                    )
                                  : [];
                                const nextSize =
                                  nextSizes[0] ??
                                  (product && product.sizes.length === 0 ? "Único" : "");
                                updateManualItem(index, { color: v, size: nextSize });
                              }}
                            >
                              <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {colors.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input value={item.color} onChange={(e) => updateManualItem(index, { color: e.target.value })} className="mt-1 h-9" placeholder="Color" />
                          )}
                        </div>
                        <div>
                          <Label className="text-[10px]">Talla</Label>
                          {availableSizes.length > 0 ? (
                            <Select value={item.size} onValueChange={(v) => updateManualItem(index, { size: v })}>
                              <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Talla" /></SelectTrigger>
                              <SelectContent>
                                {availableSizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : product && sizes.length > 0 ? (
                            <div className="mt-1 flex h-9 items-center rounded-md border border-dashed px-3 text-xs text-muted-foreground">
                              Sin stock en este color
                            </div>
                          ) : (
                            <Input value={item.size} onChange={(e) => updateManualItem(index, { size: e.target.value })} className="mt-1 h-9" placeholder="Talla" />
                          )}
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          <div className="w-24">
                            <Label className="text-[10px]">Cantidad</Label>
                            <Input type="number" min={1} value={item.qty} onChange={(e) => updateManualItem(index, { qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} className="mt-1 h-9" />
                          </div>
                          <div className="w-32">
                            <Label className="text-[10px]">Precio unitario</Label>
                            <Input type="number" min={0} value={item.price} onChange={(e) => updateManualItem(index, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className="mt-1 h-9" />
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {stockInfo !== null && (
                            <span className={`text-[11px] ${stockInfo === 0 ? "text-destructive" : "text-muted-foreground"}`}>
                              Stock variante: {stockInfo}
                            </span>
                          )}
                          <p className="text-xs text-muted-foreground">
                            Subtotal: <span className="font-medium text-foreground">{formatCLP(item.price * item.qty)}</span>
                          </p>
                          <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => removeManualItem(index)} disabled={manualItems.length <= 1}>
                            <Trash2 className="h-3.5 w-3.5" /> Quitar
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <div className="text-sm space-y-0.5">
                <p>Subtotal: <span className="font-medium">{formatCLP(formSubtotal(manualItems))}</span></p>
                {manualDiscount > 0 && manualCoupon.trim() && (
                  <p className="text-primary">
                    Descuento ({manualCoupon.trim()}): -{formatCLP(Math.min(formSubtotal(manualItems), manualDiscount))}
                  </p>
                )}
                <p>
                  Total:{" "}
                  <span className="font-display text-lg">
                    {formatCLP(
                      Math.max(
                        0,
                        formSubtotal(manualItems) -
                          (manualCoupon.trim()
                            ? Math.min(formSubtotal(manualItems), manualDiscount)
                            : 0)
                      )
                    )}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => { resetManual(); setManualOpen(false); }} disabled={manualSaving}>Cancelar</Button>
                <Button onClick={() => void saveManual()} disabled={manualSaving}>
                  {manualSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {manualSaving ? "Guardando…" : "Registrar pedido"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Historial de órdenes</CardTitle>
              <CardDescription>
                Pedidos del carrito y ventas registradas manualmente. Al confirmar una venta (aprobada,
                pagada o enviada) se descuenta el stock; al volver a pendiente o rechazar, el stock se devuelve.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Actualizar
              </Button>
              <Button type="button" size="sm" onClick={() => setManualOpen(true)} disabled={manualOpen}>
                <Plus className="h-3.5 w-3.5" /> Nuevo pedido manual
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por código, clienta, teléfono o comuna…"
                className="h-10 pl-9"
                aria-label="Buscar órdenes"
              />
            </div>
            <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
              <SelectTrigger className="h-10 w-full sm:w-48">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label === "Aprobada" ? "Aprobadas" : s.label === "Pendiente" ? "Pendientes" : s.label === "Rechazada" ? "Rechazadas" : s.label === "Pagado" ? "Pagadas" : "Enviadas"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Cargando órdenes…</p>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <ClipboardList className="h-6 w-6" />
              <p>{orders.length === 0 ? "Todavía no hay órdenes registradas." : "No hay órdenes que coincidan con la búsqueda."}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {orderPagination.pageItems.map((order) => {
                const isOpen = expandedId === order.id;
                const emailLog = lastEmail(order);
                const emailAddress = order.customerEmail || order.customer.email;
                const isEditing = editingId === order.id;
                const busy = busyId === order.id;
                const units = itemCount(order);
                return (
                  <div key={order.id} className="rounded-lg border bg-card">
                    <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-base font-medium">{order.code}</p>
                          <StatusBadge status={order.status} />
                          {order.source === "manual" && <Badge variant="secondary">Manual</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDateTime(order.createdAt)} · {order.customer.name || "Sin nombre"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-lg">
                          {formatCLP(Math.max(0, order.subtotal - (order.discount ?? 0)))}
                        </p>
                        {(order.discount ?? 0) > 0 && (
                          <p className="text-[11px] text-muted-foreground line-through">
                            {formatCLP(order.subtotal)}
                          </p>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          {units} {units === 1 ? "unidad" : "unidades"} · {order.items.length} {order.items.length === 1 ? "ítem" : "ítems"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 pb-3 text-xs text-muted-foreground">
                      {order.customer.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {order.customer.phone}</span>}
                      {order.customer.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {order.customer.city}</span>}
                      {order.customer.address && <span>{order.customer.address}</span>}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : order.id)}
                        className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider2 text-muted-foreground transition hover:text-foreground"
                        aria-expanded={isOpen}
                      >
                        {isOpen ? <>Ocultar detalle <ChevronUp className="h-3.5 w-3.5" /></> : <>Ver detalle <ChevronDown className="h-3.5 w-3.5" /></>}
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <Select value={order.status} onValueChange={(value) => void changeStatus(order, value as OrderStatus)} disabled={busy || saving}>
                          <SelectTrigger className="h-9 w-36" aria-label={`Cambiar estado de ${order.code}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STATUS_OPTIONS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void resendEmail(order)}
                          disabled={busy || saving || emailBusyId === order.id || !emailAddress}
                          title={emailAddress ? "Reenviar el correo del pedido" : "El pedido no tiene correo"}
                        >
                          {emailBusyId === order.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" />
                          )}
                          Correo
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => startEdit(order)} disabled={busy || saving}>
                          <Pencil className="h-3.5 w-3.5" /> Editar
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive hover:border-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={() => void removeOrder(order)} disabled={busy || saving}>
                          <Trash2 className="h-3.5 w-3.5" /> Eliminar
                        </Button>
                      </div>
                    </div>

                    {isOpen && !isEditing && (
                      <div className="space-y-4 border-t bg-secondary/20 p-4">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Productos</p>
                          <ol className="mt-2 list-decimal divide-y rounded-md border bg-card pl-7 pr-3 marker:text-muted-foreground">
                            {order.items.map((item, index) => (
                              <li key={`${order.id}-${item.productId}-${item.size}-${item.color}-${index}`} className="py-2 text-xs">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="truncate font-medium">{item.name}</p>
                                    <p className="text-muted-foreground">Talla {item.size || "—"} · {item.color || "—"}</p>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <p className="font-medium">{item.qty} × {formatCLP(item.price)}</p>
                                    <p className="text-muted-foreground">{formatCLP(item.qty * item.price)}</p>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>

                        <div className="grid gap-3 text-xs sm:grid-cols-2">
                          <div>
                            <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Clienta</p>
                            <p className="mt-1 font-medium">{order.customer.name || "Sin nombre"}</p>
                            {order.customer.phone && <p>{order.customer.phone}</p>}
                            {order.customer.email && <p>{order.customer.email}</p>}
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Envío</p>
                            <p className="mt-1">{order.customer.address || "Sin dirección"}</p>
                            <p>{order.customer.city}</p>
                          </div>
                        </div>

                        {(order.coupon || order.notes || (order.discount ?? 0) > 0 || (order.promotionDiscount ?? 0) > 0) && (
                          <div className="space-y-1 text-xs">
                            {order.promotionLabel && (order.promotionDiscount ?? 0) > 0 && (
                              <p>
                                <span className="text-muted-foreground">Promoción: </span>
                                {order.promotionLabel}
                                {order.promotionPercent ? ` (-${order.promotionPercent}%)` : ""}
                              </p>
                            )}
                            {order.coupon && <p><span className="text-muted-foreground">Cupón: </span>{order.coupon}</p>}
                            {order.notes && <p><span className="text-muted-foreground">Notas: </span>{order.notes}</p>}
                          </div>
                        )}

                        <div className="space-y-1 border-t pt-3 text-[11px] text-muted-foreground">
                          <p>Subtotal: {formatCLP(order.subtotal + (order.promotionDiscount ?? 0))}</p>
                          {(order.promotionDiscount ?? 0) > 0 && (
                            <p>
                              Promoción{order.promotionLabel ? ` (${order.promotionLabel})` : ""}: -{formatCLP(order.promotionDiscount ?? 0)}
                            </p>
                          )}
                          {(order.discount ?? 0) > 0 && (
                            <p>Descuento cupón{order.coupon ? ` (${order.coupon})` : ""}: -{formatCLP(order.discount ?? 0)}</p>
                          )}
                          <p className="font-medium text-foreground">
                            Total: {formatCLP(Math.max(0, order.subtotal - (order.discount ?? 0)))}
                          </p>
                          <p>Origen: {order.source === "manual" ? "Manual (registrada en admin)" : "Web (carrito)"}</p>
                          {order.status === "aprobada" && <p>Aprobada {formatDateTime(order.approvedAt)}{order.approvedBy ? ` por ${order.approvedBy}` : ""} · Stock descontado: {order.stockApplied ? "sí" : "no"}</p>}
                          {order.status === "pagado" && <p>Pagada {formatDateTime(order.paidAt)}{order.paidBy ? ` por ${order.paidBy}` : ""} · Stock descontado: {order.stockApplied ? "sí" : "no"}</p>}
                          {order.status === "enviado" && <p><Truck className="mr-1 inline h-3 w-3" />Enviada {formatDateTime(order.shippedAt)}{order.shippedBy ? ` por ${order.shippedBy}` : ""}{order.paidAt ? ` · Pagada ${formatDateTime(order.paidAt)}` : ""} · Stock descontado: {order.stockApplied ? "sí" : "no"}</p>}
                          {order.status === "rechazada" && (
                            <>
                              <p>Rechazada {formatDateTime(order.rejectedAt)}{order.rejectedBy ? ` por ${order.rejectedBy}` : ""}</p>
                              {order.rejectionReason && <p>Motivo: {order.rejectionReason}</p>}
                            </>
                          )}
                          {order.status === "pendiente" && <p>Al confirmar la venta (pagado/enviado/aprobada) se descuenta el stock.</p>}
                          {(order.carrier || order.trackingNumber) && (
                            <p>
                              <Truck className="mr-1 inline h-3 w-3" />
                              {order.carrier ? `Envío: ${order.carrier}` : "Seguimiento"}
                              {order.trackingNumber ? (
                                <>
                                  {" · "}
                                  <span className="font-mono text-foreground">
                                    {order.trackingNumber}
                                  </span>
                                </>
                              ) : null}
                            </p>
                          )}
                          <p>
                            <Mail className="mr-1 inline h-3 w-3" />
                            {!emailAddress
                              ? "Sin correo registrado"
                              : emailLog
                                ? `Último correo: ${
                                    EMAIL_EVENT_LABELS[emailLog.event] ?? emailLog.event
                                  } · ${formatDateTime(emailLog.sentAt)}`
                                : "Sin correos enviados todavía"}
                          </p>
                        </div>
                      </div>
                    )}

                    {isEditing && editForm && (
                      <div className="space-y-4 border-t bg-secondary/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-display text-sm font-medium">Editar orden {order.code}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {order.stockApplied
                              ? "Puedes editar datos y productos. Al guardar se ajustará el stock por los cambios y se enviará un correo al comprador con la nueva información."
                              : "Puedes editar datos y productos. Al guardar se recalculará el total y se enviará un correo al comprador con la nueva información."}
                          </p>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <Label htmlFor={`edit-name-${order.id}`}>Nombre completo</Label>
                            <Input id={`edit-name-${order.id}`} value={editForm.customer.name} onChange={(event) => updateCustomer("name", event.target.value)} className="mt-1 h-10" />
                          </div>
                          <div>
                            <Label htmlFor={`edit-phone-${order.id}`}>Teléfono</Label>
                            <Input id={`edit-phone-${order.id}`} value={editForm.customer.phone} onChange={(event) => updateCustomer("phone", event.target.value)} className="mt-1 h-10" />
                          </div>
                          <div>
                            <Label htmlFor={`edit-email-${order.id}`}>Email</Label>
                            <Input id={`edit-email-${order.id}`} type="email" value={editForm.customer.email ?? ""} onChange={(event) => updateCustomer("email", event.target.value)} className="mt-1 h-10" />
                          </div>
                          <div>
                            <Label htmlFor={`edit-city-${order.id}`}>Comuna / Ciudad</Label>
                            <Input id={`edit-city-${order.id}`} value={editForm.customer.city} onChange={(event) => updateCustomer("city", event.target.value)} className="mt-1 h-10" />
                          </div>
                          <div className="sm:col-span-2">
                            <Label htmlFor={`edit-address-${order.id}`}>Dirección de envío</Label>
                            <Input id={`edit-address-${order.id}`} value={editForm.customer.address} onChange={(event) => updateCustomer("address", event.target.value)} className="mt-1 h-10" />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <Label htmlFor={`edit-coupon-${order.id}`}>Cupón</Label>
                            <Input
                              id={`edit-coupon-${order.id}`}
                              value={editForm.coupon}
                              onChange={(event) => {
                                const code = event.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9-_]/g, "")
                                  .slice(0, 24);
                                setEditForm((c) =>
                                  c ? { ...c, coupon: code, discount: code ? c.discount : 0 } : c
                                );
                              }}
                              className="mt-1 h-10 uppercase placeholder:normal-case"
                              placeholder="Sin cupón"
                            />
                          </div>
                          <div>
                            <Label htmlFor={`edit-discount-${order.id}`}>Descuento (CLP)</Label>
                            <Input
                              id={`edit-discount-${order.id}`}
                              type="number"
                              min={0}
                              value={editForm.discount}
                              onChange={(event) =>
                                setEditForm((c) =>
                                  c
                                    ? {
                                        ...c,
                                        discount: Math.max(
                                          0,
                                          Math.round(Number(event.target.value) || 0)
                                        ),
                                      }
                                    : c
                                )
                              }
                              className="mt-1 h-10"
                              disabled={!editForm.coupon.trim()}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <Label htmlFor={`edit-notes-${order.id}`}>Notas</Label>
                            <Textarea id={`edit-notes-${order.id}`} value={editForm.notes} onChange={(event) => setEditForm((c) => c ? { ...c, notes: event.target.value } : c)} rows={2} className="mt-1" />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Productos</p>
                            <Button type="button" variant="outline" size="sm" onClick={addEditItem}>
                              <Plus className="h-3.5 w-3.5" /> Agregar ítem
                            </Button>
                          </div>
                          <div className="mt-2 space-y-3">
                            {editForm.items.map((item, index) => {
                              const product = products.find((p) => p.id === item.productId);
                              const colors = product ? stockColors(product) : [];
                              const sizes = product?.sizes ?? [];
                              const stockInfo =
                                product && item.color && item.size
                                  ? variantStock(product, item.size, item.color)
                                  : null;
                              return (
                                <div key={`${item.productId || "item"}-${index}`} className="rounded-md border bg-card p-3">
                                  <p className="mb-2 text-[10px] font-medium uppercase tracking-wider2 text-muted-foreground">
                                    Ítem {index + 1}
                                  </p>
                                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                                    <div className="lg:col-span-2">
                                      <Label className="text-[10px]">Producto del catálogo</Label>
                                      <Select
                                        value={item.productId || "__none__"}
                                        onValueChange={(v) =>
                                          selectEditProduct(index, v === "__none__" ? "" : v)
                                        }
                                      >
                                        <SelectTrigger className="mt-1 h-9">
                                          <SelectValue placeholder="Selecciona un producto" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="__none__">Producto personalizado</SelectItem>
                                          {catalog.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                              {p.name}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="lg:col-span-2">
                                      <Label className="text-[10px]">Nombre</Label>
                                      <Input
                                        value={item.name}
                                        onChange={(event) => updateItem(index, { name: event.target.value })}
                                        className="mt-1 h-9"
                                        placeholder="Nombre del producto"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-[10px]">Color</Label>
                                      {colors.length > 0 ? (
                                        <Select
                                          value={item.color || colors[0]}
                                          onValueChange={(v) => {
                                            const nextSize =
                                              product?.sizes.find(
                                                (size) => variantStock(product, size, v) !== 0
                                              ) ??
                                              product?.sizes[0] ??
                                              (product && product.sizes.length === 0 ? "Único" : item.size);
                                            updateItem(index, { color: v, size: nextSize || "Único" });
                                          }}
                                        >
                                          <SelectTrigger className="mt-1 h-9">
                                            <SelectValue />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {colors.map((c) => (
                                              <SelectItem key={c} value={c}>
                                                {c}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      ) : (
                                        <Input
                                          value={item.color}
                                          onChange={(event) => updateItem(index, { color: event.target.value })}
                                          className="mt-1 h-9"
                                          placeholder="Color"
                                        />
                                      )}
                                    </div>
                                    <div>
                                      <Label className="text-[10px]">Talla</Label>
                                      {sizes.length > 0 ? (
                                        <Select
                                          value={item.size || sizes[0]}
                                          onValueChange={(v) => updateItem(index, { size: v })}
                                        >
                                          <SelectTrigger className="mt-1 h-9">
                                            <SelectValue placeholder="Talla" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {sizes.map((s) => (
                                              <SelectItem key={s} value={s}>
                                                {s}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      ) : (
                                        <Input
                                          value={item.size}
                                          onChange={(event) => updateItem(index, { size: event.target.value })}
                                          className="mt-1 h-9"
                                          placeholder="Talla"
                                        />
                                      )}
                                    </div>
                                  </div>
                                  <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                                    <div className="flex flex-wrap gap-2">
                                      <div className="w-24">
                                        <Label className="text-[10px]">Cantidad</Label>
                                        <Input
                                          type="number"
                                          min={1}
                                          value={item.qty}
                                          onChange={(event) =>
                                            updateItem(index, {
                                              qty: Math.max(1, Math.floor(Number(event.target.value) || 1)),
                                            })
                                          }
                                          className="mt-1 h-9"
                                        />
                                      </div>
                                      <div className="w-32">
                                        <Label className="text-[10px]">Precio unitario</Label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={item.price}
                                          onChange={(event) =>
                                            updateItem(index, {
                                              price: Math.max(0, Math.round(Number(event.target.value) || 0)),
                                            })
                                          }
                                          className="mt-1 h-9"
                                        />
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      {stockInfo !== null && (
                                        <span
                                          className={`text-[11px] ${
                                            stockInfo === 0 ? "text-destructive" : "text-muted-foreground"
                                          }`}
                                        >
                                          Stock variante: {stockInfo}
                                        </span>
                                      )}
                                      <p className="text-xs text-muted-foreground">
                                        Subtotal:{" "}
                                        <span className="font-medium text-foreground">
                                          {formatCLP(item.price * item.qty)}
                                        </span>
                                      </p>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="text-destructive"
                                        onClick={() => removeEditItem(index)}
                                        disabled={editForm.items.length <= 1}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Quitar
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {order.stockApplied && (
                            <p className="mt-2 text-[11px] text-amber-700">
                              Esta orden ya descontó stock: al guardar, los aumentos se descontarán (si hay stock disponible) y las reducciones o cambios se devolverán al inventario.
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                          <div className="text-sm space-y-0.5">
                            <p>
                              Subtotal:{" "}
                              <span className="font-medium">{formatCLP(formSubtotal(editForm.items))}</span>
                            </p>
                            {editForm.discount > 0 && editForm.coupon.trim() && (
                              <p className="text-primary">
                                Descuento ({editForm.coupon.trim()}): -
                                {formatCLP(Math.min(formSubtotal(editForm.items), editForm.discount))}
                              </p>
                            )}
                            <p>
                              Total:{" "}
                              <span className="font-display text-lg">
                                {formatCLP(
                                  Math.max(
                                    0,
                                    formSubtotal(editForm.items) -
                                      (editForm.coupon.trim()
                                        ? Math.min(formSubtotal(editForm.items), editForm.discount)
                                        : 0)
                                  )
                                )}
                              </span>
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="ghost" onClick={cancelEdit} disabled={saving}>Cancelar</Button>
                            <Button type="button" onClick={() => void saveEdit(order)} disabled={saving}>
                              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                              {saving ? "Guardando…" : "Guardar cambios"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <Pagination
                page={orderPagination.page}
                pageSize={orderPagination.pageSize}
                total={orderPagination.total}
                totalPages={orderPagination.totalPages}
                onPageChange={orderPagination.setPage}
                onPageSizeChange={orderPagination.setPageSize}
                itemLabel="órdenes"
                className="pt-1"
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
