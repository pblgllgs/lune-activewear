import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  EyeOff,
  Hash,
  History,
  ImagePlus,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  PowerOff,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Star,
  TicketPercent,
  BadgePercent,
  Trash2,
  TrendingUp,
  Truck,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { auth, db, isFirebaseConfigured } from "@/lib/firebase";
import { isAdminEmail, isSuperAdminEmail, LEGACY_ADMIN_EMAILS, normalizeEmail } from "@/lib/admin";
import { subscribeAdminAccess } from "@/lib/admin-access";
import { diffAuditFields, logAudit } from "@/lib/audit";
import { AdminsManager } from "@/components/admin/AdminsManager";
import { AuditLogPanel } from "@/components/admin/AuditLogPanel";
import { AuthSettings } from "@/components/admin/AuthSettings";
import { PromotionsManager } from "@/components/admin/PromotionsManager";
import { ContentManager } from "@/components/admin/ContentManager";
import { CustomersManager } from "@/components/admin/CustomersManager";
import { GuidesManager } from "@/components/admin/GuidesManager";
import { InventoryPanel } from "@/components/admin/InventoryPanel";
import { OrdersManager } from "@/components/admin/OrdersManager";
import { CouponsManager } from "@/components/admin/CouponsManager";
import { SalesManager } from "@/components/admin/SalesManager";
import { ProductPreview } from "@/components/admin/ProductPreview";
import { ReviewsModeration } from "@/components/admin/ReviewsModeration";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { SuppliersManager } from "@/components/admin/SuppliersManager";
import { StockEntryPanel } from "@/components/admin/StockEntryPanel";
import { NavbarVisibility } from "@/components/admin/NavbarVisibility";
import { Pagination } from "@/components/ui/pagination";
import { usePagination } from "@/lib/use-pagination";
import { deleteFromR2, isUploadConfigured, slugify, uploadToR2 } from "@/lib/upload";
import { cutoutPhoto } from "@/lib/spin-photo";
import { normalizeProduct, seedDemoProducts } from "@/lib/catalog";
import { createSupplier, setProductSupplier, subscribeSuppliers } from "@/lib/suppliers";
import { richTextToPlainText, sanitizeRichText } from "@/lib/rich-text";
import { defaultSizeGuide, resolveSizeGuide } from "@/lib/size-guide";
import { generateSku } from "@/lib/sku";
import { notifyRestock } from "@/lib/email";
import { SIZE_OPTIONS } from "@/lib/sizes";
import { totalStock } from "@/lib/stock";
import { CATEGORIES, categoryLabel } from "@/lib/categories";
import { cn, formatCLP } from "@/lib/utils";
import { useSeo } from "@/lib/seo";
import { stockColors, variantStock } from "@/lib/stock";
import type { Product, ProductColor, SizeGuideRow } from "@/types/product";
import type { Supplier } from "@/types/supplier";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Tab =
  | "dashboard"
  | "ingreso"
  | "productos"
  | "inventario"
  | "proveedores"
  | "clientes"
  | "ordenes"
  | "ventas"
  | "cupones"
  | "promociones"
  | "guias"
  | "comentarios"
  | "contenido"
  | "visibilidad"
  | "auditoria"
  | "administradores"
  | "ajustes";

/** Columnas editables de la guía de tallas: cada medida es un rango desde/hasta. */const SIZE_GUIDE_FIELDS = [  { label: "Busto", min: "bustMin", max: "bustMax" },
  { label: "Cintura", min: "waistMin", max: "waistMax" },
  { label: "Cadera", min: "hipMin", max: "hipMax" },
] as const;

/** Cantidades disponibles en el selector de productos por página del admin. */
const PRODUCT_PAGE_SIZES = [8, 12, 16];

/* ------------------------------ Stock por talla ------------------------------ */

// El stock de productos se gestiona exclusivamente mediante ingresos de stock.

/* ------------------------------ Sin configurar ------------------------------ */

function SetupNotice() {
  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-16">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-secondary">
            <AlertCircle className="h-5 w-5" />
          </div>
          <CardTitle>Panel en modo demostración</CardTitle>
          <CardDescription>
            La tienda está funcionando con el catálogo de ejemplo. Para administrar productos
            reales, conecta Firebase.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>Crea un archivo <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">.env</code> en la raíz del proyecto con:</p>
          <pre className="overflow-x-auto rounded-lg bg-secondary p-4 text-xs leading-relaxed text-foreground">
{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_ADMIN_EMAILS=admin@luneactivewear.cl`}
          </pre>
          <p>
            Para subir imágenes a Cloudflare R2 agrega también{" "}
            <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">VITE_R2_WORKER_URL</code> y{" "}
            <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">VITE_UPLOAD_TOKEN</code>.
          </p>
          <Button asChild className="w-full">
            <Link to="/tienda">
              <Eye className="h-4 w-4" /> Ver la tienda
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------ Login ------------------------------ */

function LoginForm({ firebaseAuth }: { firebaseAuth: Auth }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await signInWithEmailAndPassword(firebaseAuth, email, password);
      await logAudit({
        action: "auth.login",
        entity: "session",
        entityLabel: "Panel de administración",
        summary: "Inició sesión en el panel de administración.",
      });
    } catch {
      setError("Credenciales incorrectas o usuario sin permisos.");
    }
  };

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <span className="mx-auto pl-[0.35em] font-display text-2xl font-semibold tracking-[0.35em]">
            LUNÉ
          </span>
          <CardTitle className="mt-4 text-xl">Acceso administrador</CardTitle>
          <CardDescription>Gestiona el catálogo de la tienda.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full">Entrar</Button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-wider2 text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> o <div className="h-px flex-1 bg-border" />
          </div>

          <Button
            variant="outline"
            className="w-full"
            onClick={() =>
              signInWithPopup(firebaseAuth, new GoogleAuthProvider())
                .then(() =>
                  logAudit({
                    action: "auth.login",
                    entity: "session",
                    entityLabel: "Panel de administración",
                    summary: "Inició sesión en el panel de administración con Google.",
                  })
                )
                .catch(() => setError("No se pudo iniciar sesión con Google."))
            }
          >
            Entrar con Google
          </Button>

          <Link
            to="/"
            className="mt-5 block text-center text-[10px] uppercase tracking-wider2 text-muted-foreground underline-offset-4 hover:underline"
          >
            Volver a la tienda
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------ Formulario ------------------------------ */

interface DraftImage {
  id: string;
  url: string;
  file?: File;
  /** Nombre del color al que se asocia la foto. Vacío = sin color. */
  color?: string;
}

/** Foto del giro de 180°: archivo pendiente de subir o URL ya guardada. */
interface SpinDraft {
  url: string;
  file?: File;
}

function ProductForm({
  editing,
  takenSkus,
  suppliers,
  initialSupplierId,
  onSaved,
  stockEntry,
}: {
  editing: Product | null;
  takenSkus: string[];
  suppliers: Supplier[];
  initialSupplierId?: string;
  onSaved?: (productId: string) => void;
  stockEntry?: {
    quantities?: Record<string, Record<string, number>>;
    onSaveQuantities: (quantities: Record<string, Record<string, number>>) => void;
  };
}) {
  const [form, setForm] = useState(() => ({
    name: editing?.name ?? "",
    category: editing?.category ?? CATEGORIES[0].id,
    price: editing ? String(editing.price) : "",
    compareAtPrice: editing?.compareAtPrice ? String(editing.compareAtPrice) : "",
    description: editing?.description ?? "",
    composition: editing?.composition ?? "",
    care: editing?.care ?? "",
    shipping:
      editing?.shipping ?? "Despacho a todo Chile en 2 a 5 días hábiles. Retiro gratis en Chillán.",
    featured: editing?.featured ?? false,
    bestSeller: editing?.bestSeller ?? false,
    isNew: editing?.isNew ?? false,
    published: editing?.published ?? false,
    active: editing?.active ?? true,
    isTest: editing?.isTest ?? false,
  }));

  const [supplierId, setSupplierId] = useState(() =>
    editing
      ? suppliers.find((supplier) => supplier.productIds.includes(editing.id))?.id ?? ""
      : initialSupplierId && suppliers.some((supplier) => supplier.id === initialSupplierId)
        ? initialSupplierId
        : ""
  );
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [creatingSupplier, setCreatingSupplier] = useState(false);

  useEffect(() => {
    if (!editing) return;
    setSupplierId((current) => {
      if (current && suppliers.some((supplier) => supplier.id === current)) return current;
      return suppliers.find((supplier) => supplier.productIds.includes(editing.id))?.id ?? "";
    });
  }, [editing, suppliers]);

  const [sizes, setSizes] = useState<string[]>(
    editing?.sizes?.length ? editing.sizes : []
  );
  const [colors, setColors] = useState<ProductColor[]>(
    editing?.colors?.length ? editing.colors : [{ name: "Negro", hex: "#000000" }]
  );

  const effectiveColorNames = (cols: ProductColor[]) => {
    const names = cols.map((c) => c.name.trim()).filter(Boolean);
    return names.length > 0 ? names : ["Único"];
  };

  const buildStockMatrix = (
    colorNames: string[],
    sizeList: string[],
    source?: Record<string, Record<string, number>> | null,
    legacy?: Record<string, number> | null
  ) => {
    const out: Record<string, Record<string, number>> = {};
    for (const color of colorNames) {
      const bySize: Record<string, number> = {};
      for (const size of sizeList) {
        const fromVariant = source?.[color]?.[size];
        const fromLegacy = legacy?.[size];
        const value =
          typeof fromVariant === "number" && Number.isFinite(fromVariant)
            ? Math.max(0, Math.floor(fromVariant))
            : typeof fromLegacy === "number" && Number.isFinite(fromLegacy)
              ? Math.max(0, Math.floor(fromLegacy))
              : 0;
        bySize[size] = value;
      }
      out[color] = bySize;
    }
    return out;
  };

  const [stockByVariant, setStockByVariant] = useState<Record<string, Record<string, number>>>(() => {
    const initialSizes = editing?.sizes?.length ? editing.sizes : [];
    const initialColors = editing?.colors?.length ? editing.colors : [{ name: "Negro", hex: "#000000" }];
    return buildStockMatrix(
      effectiveColorNames(initialColors),
      initialSizes,
      editing?.stockByVariant ?? null,
      editing?.stockBySize ?? null
    );
  });
  const [entryQuantities, setEntryQuantities] = useState<Record<string, Record<string, number>>>(() => {
    if (!stockEntry) return {};
    const initialSizes = editing?.sizes?.length ? editing.sizes : [];
    const initialColors = editing?.colors?.length ? editing.colors : [{ name: "Negro", hex: "#000000" }];
    const names = effectiveColorNames(initialColors);
    const out: Record<string, Record<string, number>> = {};
    for (const color of names) {
      out[color] = {};
      for (const size of initialSizes) out[color][size] = stockEntry.quantities?.[color]?.[size] ?? 0;
    }
    return out;
  });
  useEffect(() => {
    if (!stockEntry) return;
    setEntryQuantities((current) => {
      const names = effectiveColorNames(colors);
      const next: Record<string, Record<string, number>> = {};
      for (const color of names) {
        next[color] = {};
        for (const size of sizes) next[color][size] = current[color]?.[size] ?? 0;
      }
      return next;
    });
  }, [stockEntry, colors, sizes]);
  const [images, setImages] = useState<DraftImage[]>(
    editing
      ? editing.images.map((url) => {
          const color = editing.imageColors?.[url] ?? "";
          return {
            id: url,
            url,
            // Si el color guardado ya no existe, se deja sin asignar.
            color: editing.colors?.some((c) => c.name === color) ? color : "",
          };
        })
      : []
  );
  const [sizeGuide, setSizeGuide] = useState<SizeGuideRow[]>(() =>
    editing ? resolveSizeGuide(editing) : defaultSizeGuide()
  );
  /**
   * Giro de 180° del producto: dos fotos (frente y espalda) guardadas bajo la
   * clave `"*"` de `spinByColor`, así valen para cualquier color. Al editar se
   * precargan las que ya tenga (también las de un color concreto, para migrar).
   */
  const initialSpin = editing?.spinByColor
    ? editing.spinByColor["*"] ?? Object.values(editing.spinByColor)[0]
    : undefined;
  const [spinFront, setSpinFront] = useState<SpinDraft | null>(
    initialSpin ? { url: initialSpin.front } : null
  );
  const [spinBack, setSpinBack] = useState<SpinDraft | null>(
    initialSpin ? { url: initialSpin.back } : null
  );
  const [spinEnabled, setSpinEnabled] = useState(editing?.spinEnabled !== false);
  const [spinCutout, setSpinCutout] = useState(true);
  const [spinBusy, setSpinBusy] = useState<"front" | "back" | null>(null);
  const [status, setStatus] = useState("");
  const [restockBusy, setRestockBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const spinFrontInputRef = useRef<HTMLInputElement>(null);
  const spinBackInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setForm({ ...form, [key]: e.target.value });

  const registerSupplier = async () => {
    const name = newSupplierName.trim();
    if (!name) {
      toast.error("Escribe el nombre del proveedor.");
      return;
    }
    if (
      suppliers.some(
        (supplier) => supplier.name.trim().toLowerCase() === name.toLowerCase()
      )
    ) {
      toast.error("Ya existe un proveedor con ese nombre.");
      return;
    }
    setCreatingSupplier(true);
    try {
      const id = await createSupplier({ name, productIds: [] });
      setSupplierId(id);
      setNewSupplierName("");
      setSupplierFormOpen(false);
      toast.success("Proveedor registrado. Ahora completa el producto.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo registrar el proveedor."
      );
    } finally {
      setCreatingSupplier(false);
    }
  };

  const syncStock = (nextColorNames: string[], nextSizes: string[]) => {
    setStockByVariant((current) => buildStockMatrix(nextColorNames, nextSizes, current, null));
  };

  const toggleSize = (size: string) => {
    setSizes((current) => {
      const next = current.includes(size) ? current.filter((s) => s !== size) : [...current, size];
      syncStock(effectiveColorNames(colors), next);
      return next;
    });
  };

  const setEntryQty = (color: string, size: string, raw: string) => {
    const parsed = raw.trim() === "" ? 0 : Math.floor(Number(raw));
    if (!Number.isFinite(parsed)) return;
    const value = Math.min(9999, Math.max(0, parsed));
    setEntryQuantities((current) => ({
      ...current,
      [color]: { ...current[color], [size]: value },
    }));
  };

  const totalEntryUnits = effectiveColorNames(colors).reduce(
    (sum, color) => sum + sizes.reduce((s, size) => s + (entryQuantities[color]?.[size] ?? 0), 0),
    0
  );

  const totalUnits = effectiveColorNames(colors).reduce(
    (sum, color) =>
      sum + sizes.reduce((s, size) => s + (stockByVariant[color]?.[size] ?? 0), 0),
    0
  );

  const updateSizeGuide = (
    size: string,
    key: keyof Omit<SizeGuideRow, "size">,
    value: string
  ) =>
    setSizeGuide((current) =>
      current.map((row) =>
        row.size === size
          ? { ...row, [key]: Math.max(0, Math.floor(Number(value) || 0)) }
          : row
      )
    );

  const namedColors = colors.filter((c) => c.name.trim());
  /** Color por defecto para fotos nuevas: el primero de la lista. */
  const defaultImageColor = namedColors[0]?.name ?? "";

  const updateColor = (index: number, patch: Partial<ProductColor>) => {
    const target = colors[index];
    if (!target) return;
    const nextColors = colors.map((c, i) => (i === index ? { ...c, ...patch } : c));
    if (patch.name !== undefined && patch.name !== target.name) {
      // Mantiene la asociación de las fotos cuando se renombra el color.
      setImages((current) =>
        current.map((image) =>
          image.color === target.name ? { ...image, color: patch.name ?? "" } : image
        )
      );
      const oldName = target.name.trim() || "Único";
      const newName = (patch.name ?? "").trim() || "Único";
      setStockByVariant((current) => {
        const next = { ...current };
        if (oldName !== newName && next[oldName]) {
          next[newName] = { ...next[newName], ...next[oldName] };
          delete next[oldName];
        }
        return buildStockMatrix(effectiveColorNames(nextColors), sizes, next, null);
      });
    } else {
      setStockByVariant((current) =>
        buildStockMatrix(effectiveColorNames(nextColors), sizes, current, null)
      );
    }
    setColors(nextColors);
  };

  const removeColor = (index: number) => {
    const target = colors[index];
    const nextColors = colors.filter((_, i) => i !== index);
    if (target) {
      setImages((current) =>
        current.map((image) => (image.color === target.name ? { ...image, color: "" } : image))
      );
      const removed = target.name.trim() || "Único";
      setStockByVariant((current) => {
        const next = { ...current };
        delete next[removed];
        return buildStockMatrix(effectiveColorNames(nextColors), sizes, next, null);
      });
    }
    setColors(nextColors);
  };

  const addColor = () => {
    const nextColors = [...colors, { name: "", hex: "#B9A99C" }];
    setColors(nextColors);
    setStockByVariant((current) =>
      buildStockMatrix(effectiveColorNames(nextColors), sizes, current, null)
    );
  };

  const updateImageColor = (id: string, color: string) =>
    setImages((current) => current.map((image) => (image.id === id ? { ...image, color } : image)));

  const handlePickFiles = (files: File[]) => {
    if (!files.length) return;
    const drafts: DraftImage[] = files.map((file) => ({
      id: `f${Math.random().toString(36).slice(2)}`,
      url: URL.createObjectURL(file),
      file,
      color: defaultImageColor,
    }));
    setImages((current) => [...current, ...drafts]);
  };

  const removeImage = (id: string) =>
    setImages((current) => {
      const image = current.find((i) => i.id === id);
      if (image?.file) URL.revokeObjectURL(image.url);
      return current.filter((i) => i.id !== id);
    });

  const moveImage = (index: number, direction: -1 | 1) =>
    setImages((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });

  /** Reemplaza una foto del giro y libera la vista previa anterior si era local. */
  const setSpinPhoto = (side: "front" | "back", next: SpinDraft | null) => {
    const current = side === "front" ? spinFront : spinBack;
    if (current?.file) URL.revokeObjectURL(current.url);
    if (side === "front") setSpinFront(next);
    else setSpinBack(next);
  };

  /** Prepara (recorte opcional) y deja lista la foto; se sube al guardar. */
  const pickSpinPhoto = async (side: "front" | "back", file?: File) => {
    if (!file) return;
    setSpinBusy(side);
    try {
      const prepared = spinCutout ? await cutoutPhoto(file) : file;
      setSpinPhoto(side, { url: URL.createObjectURL(prepared), file: prepared });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo preparar la foto del giro."
      );
    } finally {
      setSpinBusy(null);
    }
  };

  /** Envía los avisos de reposición pendientes del producto que se está editando. */
  const notifyRestockNow = async () => {
    if (!editing) return;
    setRestockBusy(true);
    try {
      const result = await notifyRestock(editing.id);
      if (result.total === 0) {
        toast.info("No hay avisos de reposición pendientes para este producto.");
      } else if (result.sent === 0) {
        toast.error("No se pudo enviar ningún aviso. Revisa la configuración de correo.");
      } else {
        toast.success(
          `Avisos enviados: ${result.sent}${
            result.failed ? ` · fallidos: ${result.failed}` : ""
          }${result.pending ? ` · pendientes: ${result.pending}` : ""}.`
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudieron enviar los avisos."
      );
    } finally {
      setRestockBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    if (!supplierId) {
      toast.error("Selecciona o registra un proveedor para ingresar el producto.");
      return;
    }
    if (!suppliers.some((supplier) => supplier.id === supplierId)) {
      toast.error("El proveedor seleccionado ya no existe. Elige otro.");
      return;
    }
    // El botón «Publicar» fuerza la visibilidad; «Guardar» respeta el checkbox.
    // Un producto desactivado nunca puede quedar publicado.
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const wantsPublish = submitter?.value === "publish";
    const active = wantsPublish ? true : form.active;
    const publish = active && (wantsPublish || form.published);
    if (richTextToPlainText(form.description).length === 0) {
      toast.error("Escribe una descripción para el producto.");
      return;
    }
    // Producto de referencia: colores/tallas pueden completarse en el ingreso.
    if (Boolean(spinFront) !== Boolean(spinBack)) {
      toast.error("El giro de 180° necesita las dos fotos: frente y espalda.");
      return;
    }
    if (!db) {
      toast.error("Firebase no está configurado.");
      return;
    }

    const slug = slugify(name);
    setStatus("Subiendo imágenes…");

    try {
      const uploaded: { url: string; color?: string }[] = [];
      for (const image of images) {
        const url = image.file
          ? await uploadToR2(image.file, `products/${slug}`)
          : image.url;
        uploaded.push({ url, color: image.color?.trim() || undefined });
      }
      const urls = uploaded.map((image) => image.url);
      const imageColors = Object.fromEntries(
        uploaded
          .filter((image) => image.color)
          .map((image) => [image.url, image.color as string])
      );

      // Giro de 180°: solo existe con las dos fotos. Si ya estaban guardadas se
      // reutilizan sus URLs; las nuevas se suben junto con las demás imágenes.
      let spinEntry: { front: string; back: string } | null = null;
      if (spinFront && spinBack) {
        const front = spinFront.file
          ? await uploadToR2(spinFront.file, `products/${slug}`)
          : spinFront.url;
        const back = spinBack.file
          ? await uploadToR2(spinBack.file, `products/${slug}`)
          : spinBack.url;
        spinEntry = { front, back };
      }
      // El SKU se fija al crear y no cambia al editar; si un producto antiguo
      // no lo tiene, se genera en su primer guardado.
      const sku = editing?.sku?.trim() || generateSku(form.category, takenSkus);

      const payload = {
        name,
        sku,
        category: form.category,
        price: Number(form.price) || 0,
        // 0 limpia el precio comparativo; `normalizeProduct` lo trata como ausente.
        compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : 0,
        description: sanitizeRichText(form.description),
        composition: form.composition,
        care: form.care,
        shipping: form.shipping,
        sizes,
        stockByVariant: buildStockMatrix(effectiveColorNames(colors), sizes, stockByVariant, null),
        sizeGuide: sizeGuide.map((row) => ({
          size: row.size,
          bustMin: Math.max(0, Math.floor(row.bustMin || 0)),
          bustMax: Math.max(0, Math.floor(row.bustMax || 0)),
          waistMin: Math.max(0, Math.floor(row.waistMin || 0)),
          waistMax: Math.max(0, Math.floor(row.waistMax || 0)),
          hipMin: Math.max(0, Math.floor(row.hipMin || 0)),
          hipMax: Math.max(0, Math.floor(row.hipMax || 0)),
        })),
        colors: colors
          .map((c) => ({ ...c, name: c.name.trim() }))
          .filter((c) => c.name),
        images: urls,
        imageColors,
        // El giro se guarda bajo "*" (vale para todos los colores). Al quitar
        // las fotos se borra el campo para que la ficha no lo muestre.
        ...(spinEntry
          ? { spinByColor: { "*": spinEntry }, spinEnabled }
          : editing
            ? { spinByColor: deleteField(), spinEnabled: false }
            : { spinEnabled: false }),
        featured: form.featured,
        bestSeller: form.bestSeller,
        isNew: form.isNew,
        published: publish,
        active,
        isTest: form.isTest,
        updatedAt: new Date().toISOString(),
      };

      if (editing) {
        await updateDoc(doc(db, "products", editing.id), payload);
        await setProductSupplier(supplierId, editing.id);
        void logAudit({
          action: "product.update",
          entity: "product",
          entityId: editing.id,
          entityLabel: name,
          summary: `Actualizó el producto «${name}».`,
          changes: diffAuditFields(
            {
              name: editing.name,
              price: editing.price,
              compareAtPrice: editing.compareAtPrice || null,
              category: editing.category,
              featured: editing.featured,
              bestSeller: editing.bestSeller,
              isNew: editing.isNew,
              published: editing.published,
              active: editing.active,
              isTest: editing.isTest,
              sku: editing.sku ?? null,
            },
            {
              name,
              price: payload.price,
              compareAtPrice: payload.compareAtPrice || null,
              category: payload.category,
              featured: payload.featured,
              bestSeller: payload.bestSeller,
              isNew: payload.isNew,
              published: payload.published,
              active: payload.active,
              isTest: payload.isTest,
              sku: payload.sku,
            },
            [
              "name",
              "price",
              "compareAtPrice",
              "category",
              "featured",
              "bestSeller",
              "isNew",
              "published",
              "active",
              "isTest",
              "sku",
            ]
          ),
          metadata: {
            images: urls.length,
            colors: payload.colors.map((color) => color.name),
            sizes,
            spin: Boolean(spinEntry),
            supplierId,
            stockTotal: Object.values(payload.stockByVariant).reduce(
              (sum, bySize) =>
                sum + Object.values(bySize).reduce((inner, qty) => inner + qty, 0),
              0
            ),
          },
        });
        const removed = editing.images.filter((url) => !urls.includes(url));
        for (const url of removed) {
          try {
            await deleteFromR2(url);
          } catch {
            /* best effort */
          }
        }
        // Fotos del giro que se reemplazaron o se quitaron: se borran de R2.
        const keepSpin = new Set(spinEntry ? [spinEntry.front, spinEntry.back] : []);
        const oldSpin = Object.values(editing.spinByColor ?? {}).flatMap((entry) => [
          entry.front,
          entry.back,
        ]);
        for (const url of oldSpin) {
          if (keepSpin.has(url)) continue;
          try {
            await deleteFromR2(url);
          } catch {
            /* best effort */
          }
        }
        toast.success("Producto actualizado correctamente.");
        setForm((current) => ({ ...current, active, published: publish }));

        // Si alguna variante pasó de agotada a disponible, avisa a quienes la
        // esperaban. Un fallo de correo no afecta el guardado del producto.
        const restocked = Object.entries(payload.stockByVariant).flatMap(
          ([colorName, bySize]) =>
            Object.entries(bySize)
              .filter(
                ([size, qty]) => qty > 0 && variantStock(editing, size, colorName) === 0
              )
              .map(([size]) => `${colorName} · ${size}`)
        );
        if (restocked.length > 0) {
          void notifyRestock(editing.id)
            .then((result) => {
              if (result.sent > 0) {
                toast.success(
                  `Avisamos a ${result.sent} ${
                    result.sent === 1 ? "persona" : "personas"
                  } de la reposición (${restocked.join(", ")}).`
                );
              }
            })
            .catch((error) => {
              console.warn("No se pudieron enviar los avisos de reposición.", error);
            });
        }
        stockEntry?.onSaveQuantities(entryQuantities);
        onSaved?.(editing.id);
      } else {
        // El ID del documento es el slug: mantiene URLs limpias (/producto/<slug>)
        // y permite que la Function del edge resuelva la ficha sin rebuild.
        const existing = await getDoc(doc(db, "products", slug));
        if (existing.exists()) {
          setStatus("");
          toast.error(
            `Ya existe un producto con el nombre "${name}". Edítalo o usa otro nombre.`
          );
          return;
        }
        await setDoc(doc(db, "products", slug), {
          ...payload,
          createdAt: new Date().toISOString(),
        });
        await setProductSupplier(supplierId, slug);
        void logAudit({
          action: "product.create",
          entity: "product",
          entityId: slug,
          entityLabel: name,
          summary: form.isTest
            ? `Creó el producto de prueba «${name}».`
            : publish
              ? `Creó y publicó el producto «${name}».`
              : `Creó el borrador «${name}».`,
          metadata: {
            price: payload.price,
            category: payload.category,
            published: payload.published,
            active: payload.active,
            isTest: payload.isTest,
            sizes,
            colors: payload.colors.map((color) => color.name),
            images: urls.length,
            spin: Boolean(spinEntry),
            supplierId,
          },
        });
        toast.success(
          form.isTest
            ? "Producto de prueba guardado."
            : publish
              ? "Producto publicado correctamente."
              : "Borrador guardado correctamente."
        );
        stockEntry?.onSaveQuantities(entryQuantities);
        if (onSaved) {
          onSaved(slug);
        } else {
          setImages([]);
          setColors([{ name: "Negro", hex: "#000000" }]);
          setSpinPhoto("front", null);
          setSpinPhoto("back", null);
          setSpinEnabled(true);
          setSpinCutout(true);
          const resetSizes: string[] = [];
          const resetColors = [{ name: "Negro", hex: "#000000" }];
          setSizes(resetSizes);
          setColors(resetColors);
          setStockByVariant(buildStockMatrix(effectiveColorNames(resetColors), resetSizes, null, null));
          setSizeGuide(defaultSizeGuide());
          setForm({
            name: "",
            category: CATEGORIES[0].id,
            price: "",
            compareAtPrice: "",
            description: "",
            composition: "",
            care: "",
            shipping: "Despacho a todo Chile en 2 a 5 días hábiles. Retiro gratis en Chillán.",
            featured: false,
            bestSeller: false,
            isNew: false,
            published: false,
            active: true,
            isTest: false,
          });
        }
      }
      setStatus("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error desconocido";
      setStatus(`Error: ${message}`);
      toast.error(message);
    }
  };

  const pendingFiles = images.filter((i) => i.file).length;
  /** El giro solo existe con las dos fotos. */
  const spinReady = Boolean(spinFront && spinBack);

  /** Borrador tal como quedará publicado: alimenta la vista previa. */
  const draft = useMemo<Product>(() => {
    const slug = slugify(form.name);
    return {
      id: editing?.id ?? (slug || "producto"),
      sku: editing?.sku,
      name: form.name.trim(),
      category: form.category,
      price: Number(form.price) || 0,
      ...(form.compareAtPrice ? { compareAtPrice: Number(form.compareAtPrice) } : {}),
      description: form.description,
      composition: form.composition,
      care: form.care,
      shipping: form.shipping,
      sizes,
      stockByVariant: buildStockMatrix(effectiveColorNames(colors), sizes, stockByVariant, null),
      sizeGuide,
      colors: colors
        .map((color) => ({ ...color, name: color.name.trim() }))
        .filter((color) => color.name),
      images: images.map((image) => image.url),
      imageColors: Object.fromEntries(
        images
          .filter((image) => image.color?.trim())
          .map((image) => [image.url, image.color!.trim()])
      ),
      ...(spinFront && spinBack
        ? {
            spinByColor: { "*": { front: spinFront.url, back: spinBack.url } },
            spinEnabled,
          }
        : {}),
      featured: form.featured,
      bestSeller: form.bestSeller,
      isNew: form.isNew,
      published: form.active && form.published,
      active: form.active,
      isTest: form.isTest,
    };
  }, [
    editing,
    form,
    sizes,
    stockByVariant,
    sizeGuide,
    colors,
    images,
    spinFront,
    spinBack,
    spinEnabled,
  ]);

  const previewUrl = `/producto/${editing?.id ?? (slugify(form.name) || "slug-del-producto")}`;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{editing ? `Editar: ${editing.name}` : "Crear producto"}</CardTitle>
            <CardDescription>
              {editing
                ? "Actualiza la información de la prenda. Las imágenes se suben a Cloudflare R2 al guardar"
                : "Registra el producto asociado al proveedor seleccionado. Las imágenes se suben a Cloudflare R2 al guardar"}
              {pendingFiles > 0 ? ` (${pendingFiles} pendiente${pendingFiles === 1 ? "" : "s"})` : ""}.
            </CardDescription>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              {editing?.sku ? (
                <>
                  <span>
                    SKU:{" "}
                    <span className="font-mono font-medium tracking-wide text-foreground">
                      {editing.sku}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="underline underline-offset-2 transition hover:text-foreground"
                    onClick={() => {
                      void navigator.clipboard?.writeText(editing.sku ?? "");
                      toast.success("SKU copiado.");
                    }}
                  >
                    Copiar
                  </button>
                </>
              ) : (
                <span>El SKU se genera automáticamente al guardar.</span>
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPreviewOpen(true)}
            className="shrink-0"
          >
            <Eye className="h-4 w-4" />
            Vista previa
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-3 rounded-lg border bg-secondary/20 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Label>Proveedor *</Label>
                <p className="text-[11px] text-muted-foreground">
                  Todo ingreso de productos comienza con un proveedor. Si no está registrado,
                  créalo aquí y luego completa cada producto que le asociarás.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSupplierFormOpen((open) => !open)}
                className={suppliers.length === 0 ? "hidden" : undefined}
              >
                {supplierFormOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {supplierFormOpen ? "Cancelar" : "Nuevo proveedor"}
              </Button>
            </div>

            {suppliers.length > 0 ? (
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona un proveedor" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="rounded-md border border-dashed bg-card px-3 py-2 text-xs text-muted-foreground">
                No hay proveedores registrados. Crea el primero para poder ingresar productos.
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
                  aria-label="Nombre del nuevo proveedor"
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

            {supplierId && (
              <p className="text-[11px] text-muted-foreground">
                Asociado a{" "}
                <span className="font-medium text-foreground">
                  {suppliers.find((supplier) => supplier.id === supplierId)?.name ?? "proveedor"}
                </span>
                . Puedes guardar varios productos seguidos para el mismo proveedor.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label>Nombre del producto *</Label>
              <Input value={form.name} onChange={set("name")} required placeholder="Calza Flare" />
              {form.name.trim() && (
                <p className="text-[11px] text-muted-foreground">Carpeta R2: products/{slugify(form.name)}/</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Categoría</Label>
              <Select
                value={form.category}
                onValueChange={(value) => setForm({ ...form, category: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Precio (CLP) *</Label>
                <Input type="number" value={form.price} onChange={set("price")} required min={0} />
              </div>
              <div className="space-y-2">
                <Label>Precio anterior</Label>
                <Input
                  type="number"
                  value={form.compareAtPrice}
                  onChange={set("compareAtPrice")}
                  min={0}
                  placeholder="Opcional"
                />
              </div>
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="product-description">Descripción *</Label>
              <RichTextEditor
                id="product-description"
                value={form.description}
                onChange={(value) => setForm((current) => ({ ...current, description: value }))}
                placeholder="Describe la prenda, su calce, su tela y para qué ocasión la usarías…"
              />
              <p className="text-[11px] text-muted-foreground">
                Puedes usar negrita, cursiva, títulos, listas y enlaces. Se muestra en la ficha
                del producto.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Composición</Label>
              <Textarea value={form.composition} onChange={set("composition")} rows={2} />
            </div>
            <div className="space-y-2">
              <Label>Cuidado de la prenda</Label>
              <Textarea value={form.care} onChange={set("care")} rows={2} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Envíos y devoluciones</Label>
              <Textarea value={form.shipping} onChange={set("shipping")} rows={2} />
            </div>
          </div>

          {/* Colores */}
          <div>
            <div className="flex items-center justify-between">
              <Label className="text-base">Colores</Label>
              <Button type="button" variant="ghost" size="sm" onClick={addColor}>
                <Plus className="h-3.5 w-3.5" /> Agregar color
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {colors.map((color, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color.hex}
                    onChange={(e) => updateColor(index, { hex: e.target.value })}
                    className="h-10 w-12 cursor-pointer rounded-md border border-input bg-card p-1"
                    aria-label={`Color ${index + 1}`}
                  />
                  <Input
                    value={color.name}
                    onChange={(e) => updateColor(index, { name: e.target.value })}
                    placeholder="Nombre del color (Negro)"
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeColor(index)}
                    aria-label="Quitar color"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Tallas y stock */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-base">Tallas (referencia)</Label>
              <span className="text-[11px] text-muted-foreground">
                Opcional: puedes definirlas aquí o al agregarlas en un ingreso de stock
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => toggleSize(size)}
                  className={`min-w-12 rounded-md border px-3 py-2 text-xs transition ${
                    sizes.includes(size)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input hover:border-primary"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            {sizes.length > 0 && (
              <div className="mt-4 space-y-4">
                {stockEntry ? (
                  <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800">
                    Mostrando stock actual. Ingresa la cantidad a agregar en este ingreso; se sumará al stock existente al finalizar el ingreso.
                  </div>
                ) : (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800">
                    El stock no se edita manualmente. Crea el producto y luego agrégalo a un ingreso
                    de stock; las unidades se sumarán cuando el ingreso se finalice.
                  </div>
                )}
                {effectiveColorNames(colors).map((colorName) => {
                  const colorMeta = colors.find((c) => c.name.trim() === colorName);
                  const colorTotal = sizes.reduce(
                    (sum, size) => sum + (stockByVariant[colorName]?.[size] ?? 0),
                    0
                  );
                  return (
                    <div key={colorName} className="rounded-lg border p-3">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-4 w-4 rounded-full border border-primary/15"
                            style={{ backgroundColor: colorMeta?.hex || "#e5e5e5" }}
                          />
                          <p className="text-sm font-medium">{colorName}</p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Stock actual: {colorTotal} {colorTotal === 1 ? "unidad" : "unidades"}
                        </span>
                      </div>
                      <div className={stockEntry ? "space-y-2" : "flex flex-wrap gap-1.5"}>
                        {SIZE_OPTIONS.filter((size) => sizes.includes(size)).map((size) => {
                          const stock = stockByVariant[colorName]?.[size] ?? 0;
                          if (stockEntry) {
                            return (
                              <div key={`${colorName}-${size}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-xs">
                                <span className="w-10 font-medium">{size}</span>
                                <span className="text-muted-foreground">
                                  Actual: <span className="tabular-nums text-foreground">{stock}</span>
                                </span>
                                <label className="inline-flex items-center gap-1.5">
                                  <span className="text-muted-foreground">A agregar</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={9999}
                                    inputMode="numeric"
                                    value={entryQuantities[colorName]?.[size] ?? ""}
                                    onChange={(e) => setEntryQty(colorName, size, e.target.value)}
                                    placeholder="0"
                                    className="h-8 w-20 rounded-md border bg-background px-2 text-center tabular-nums outline-none focus:border-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                  />
                                </label>
                              </div>
                            );
                          }
                          return (
                            <span
                              key={`${colorName}-${size}`}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] tabular-nums ${
                                stock === 0
                                  ? "border-destructive/30 bg-destructive/5 text-muted-foreground"
                                  : "border-border bg-background"
                              }`}
                            >
                              <span>{size}</span>
                              <span className="font-medium">{stock}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                <p className="text-[11px] text-muted-foreground">
                  {stockEntry ? (
                    <>
                      A agregar en este ingreso: <span className="font-medium text-foreground">{totalEntryUnits}</span>{" "}
                      {totalEntryUnits === 1 ? "unidad" : "unidades"}. Se sumarán al stock actual al finalizar.
                    </>
                  ) : (
                    <>
                      Stock actual: <span className="font-medium text-foreground">{totalUnits}</span>{" "}
                      {totalUnits === 1 ? "unidad" : "unidades"}. Para agregar stock, usa{" "}
                      <span className="font-medium text-foreground">Ingreso de stock</span>.
                    </>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Guía de tallas */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-base">Guía de tallas</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSizeGuide(defaultSizeGuide())}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar valores
              </Button>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Medidas del cuerpo en cm. Se muestran en la ficha del producto; las tallas
              disponibles se destacan automáticamente. Si un producto no tiene valores propios,
              se usan estos por defecto.
            </p>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b text-[10px] uppercase tracking-wider2 text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Talla</th>
                    <th className="py-2 pr-3 font-medium">Busto (cm)</th>
                    <th className="py-2 pr-3 font-medium">Cintura (cm)</th>
                    <th className="py-2 font-medium">Cadera (cm)</th>
                  </tr>
                </thead>
                <tbody>
                  {sizeGuide.map((row) => (
                    <tr key={row.size} className="border-b border-primary/5 last:border-0">
                      <td className="py-1.5 pr-3 font-medium">{row.size}</td>
                      {SIZE_GUIDE_FIELDS.map((field) => (
                        <td key={field.label} className="py-1.5 pr-3 last:pr-0">
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={row[field.min]}
                              onChange={(e) =>
                                updateSizeGuide(row.size, field.min, e.target.value)
                              }
                              aria-label={`${field.label} desde, talla ${row.size}`}
                              className="h-9 w-[4.5rem] px-2 text-center"
                              placeholder="80"
                            />
                            <span className="text-muted-foreground">–</span>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={row[field.max]}
                              onChange={(e) =>
                                updateSizeGuide(row.size, field.max, e.target.value)
                              }
                              aria-label={`${field.label} hasta, talla ${row.size}`}
                              className="h-9 w-[4.5rem] px-2 text-center"
                              placeholder="84"
                            />
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Imágenes */}
          <div>
            <div className="flex items-center justify-between">
              <Label className="text-base">Imágenes</Label>
              <span className="text-[11px] text-muted-foreground">{images.length} imagen(es)</span>
            </div>

            <div className="mt-3 rounded-lg border border-dashed p-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handlePickFiles(e.target.files ? [...e.target.files] : []);
                  e.target.value = "";
                }}
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">Subir imágenes</p>
                  <p className="text-xs text-muted-foreground">
                    {isUploadConfigured()
                      ? "Se subirán a R2 al guardar el producto."
                      : "R2 no está configurado: las fotos no se podrán subir hasta configurarlo."}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" /> Seleccionar archivos
                </Button>
              </div>
            </div>

            <p className="mt-2 text-[11px] text-muted-foreground">
              Asigna cada foto a un color: en la ficha, al elegir ese color se cargan solo sus
              fotos. Las fotos sin color se usan como respaldo si un color no tiene imágenes.
            </p>
            {namedColors.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-700">
                Agrega al menos un color para poder asociar las fotos.
              </p>
            )}

            {images.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {images.map((image, index) => (
                  <div key={image.id} className="space-y-2 rounded-lg border p-2">
                    <div className="relative">
                      <img
                        src={image.url}
                        alt=""
                        className="h-28 w-full rounded-md border object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(image.id)}
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white shadow"
                        aria-label="Quitar imagen"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      {index === 0 ? (
                        <span className="absolute left-1 top-1 rounded bg-primary px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-primary-foreground">
                          Principal
                        </span>
                      ) : (
                        <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white">
                          {index + 1}
                        </span>
                      )}
                      {image.file && (
                        <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[9px] text-white">
                          nueva
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] text-muted-foreground">
                        {index === 0 ? "Foto principal" : `Posición ${index + 1}`}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => moveImage(index, -1)}
                          disabled={index === 0}
                          aria-label="Mover imagen a la izquierda"
                          title="Mover antes"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => moveImage(index, 1)}
                          disabled={index === images.length - 1}
                          aria-label="Mover imagen a la derecha"
                          title="Mover después"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                    <Select
                      value={image.color || "__none__"}
                      onValueChange={(value) =>
                        updateImageColor(image.id, value === "__none__" ? "" : value)
                      }
                      disabled={namedColors.length === 0}
                    >
                      <SelectTrigger
                        className="h-8 text-[11px]"
                        aria-label="Color asociado a la foto"
                      >
                        <SelectValue placeholder="Sin color" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Sin color</SelectItem>
                        {namedColors.map((color) => (
                          <SelectItem key={color.name} value={color.name}>
                            <span className="flex items-center gap-2">
                              <span
                                className="h-3 w-3 rounded-full border border-primary/20"
                                style={{ backgroundColor: color.hex }}
                              />
                              {color.name}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Giro de 180° */}
          <div>
            <div className="flex items-center justify-between">
              <Label className="text-base">Giro de 180°</Label>
              <span className="text-[11px] text-muted-foreground">Opcional</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Dos fotos de la misma prenda (frente y espalda) para una diapositiva
              interactiva al final del carrusel. Solo se muestra con las dos.
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                { side: "front" as const, label: "Frente", draft: spinFront, inputRef: spinFrontInputRef },
                { side: "back" as const, label: "Espalda", draft: spinBack, inputRef: spinBackInputRef },
              ].map(({ side, label, draft, inputRef }) => (
                <div key={side} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{label}</span>
                    {draft && (
                      <button
                        type="button"
                        onClick={() => setSpinPhoto(side, null)}
                        className="text-muted-foreground transition hover:text-destructive"
                        aria-label={`Quitar foto de ${label.toLowerCase()}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      void pickSpinPhoto(side, event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    style={{
                      backgroundColor: "#fff",
                      backgroundImage:
                        "linear-gradient(45deg, #f2f0ed 25%, transparent 25%, transparent 75%, #f2f0ed 75%), linear-gradient(45deg, #f2f0ed 25%, transparent 25%, transparent 75%, #f2f0ed 75%)",
                      backgroundSize: "16px 16px",
                      backgroundPosition: "0 0, 8px 8px",
                    }}
                    className="mt-2 flex h-40 w-full items-center justify-center overflow-hidden rounded-md border border-dashed"
                  >
                    {draft ? (
                      <img src={draft.url} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <span className="flex flex-col items-center gap-1 text-[11px] text-muted-foreground">
                        <ImagePlus className="h-5 w-5" />
                        {spinBusy === side ? "Preparando…" : "Elegir foto"}
                      </span>
                    )}
                  </button>
                  {draft?.file && (
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      Se sube al guardar el producto.
                    </p>
                  )}
                </div>
              ))}
            </div>

            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={spinCutout}
                onChange={(event) => setSpinCutout(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              />
              <span>
                Recortar el fondo claro al elegir la foto
                <span className="block text-[11px] text-muted-foreground">
                  Mismo criterio que <code>scripts/cutout-photos.py</code>. Sirve con fotos
                  sobre fondo blanco o gris claro; si ya tienes PNG/WebP con transparencia,
                  desmárcalo.
                </span>
              </span>
            </label>

            <label
              className={`mt-2 flex items-start gap-2 text-sm ${spinReady ? "" : "opacity-60"}`}
            >
              <input
                type="checkbox"
                checked={spinEnabled}
                disabled={!spinReady}
                onChange={(event) => setSpinEnabled(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-input accent-primary disabled:cursor-not-allowed"
              />
              <span>
                Mostrar el giro en la ficha
                <span className="block text-[11px] text-muted-foreground">
                  {spinReady
                    ? "Aparece como última diapositiva del carrusel."
                    : "Sube las dos fotos para poder activarlo."}
                </span>
              </span>
            </label>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Destacado en inicio
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.bestSeller}
                onChange={(e) => setForm({ ...form, bestSeller: e.target.checked })}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Más vendido
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isNew}
                onChange={(e) => setForm({ ...form, isNew: e.target.checked })}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              Marcar como nuevo
            </label>
          </div>

          <div className="space-y-3 rounded-lg border bg-secondary/20 p-4">
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => {
                    const active = e.target.checked;
                    setForm({
                      ...form,
                      active,
                      // Un producto desactivado no puede quedar publicado.
                      published: active ? form.published : false,
                    });
                  }}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                Activo
              </label>
              <label
                className={`flex items-center gap-2 text-sm ${
                  form.active ? "" : "opacity-60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={form.published}
                  disabled={!form.active}
                  onChange={(e) => setForm({ ...form, published: e.target.checked })}
                  className="h-4 w-4 rounded border-input accent-primary disabled:cursor-not-allowed"
                />
                Publicado (visible en la tienda)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isTest}
                  onChange={(e) => setForm({ ...form, isTest: e.target.checked })}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                Producto de prueba (no cuenta en métricas)
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {form.active
                ? "Activo es el estado normal del producto. Si además está publicado, aparece en la tienda."
                : "Producto desactivado: no se muestra en la tienda y no puede publicarse."}
            </p>
          </div>

          {editing && (
            <div className="rounded-lg border border-dashed p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Bell className="h-3.5 w-3.5" /> Avisos de reposición
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Envía un correo a quienes pidieron aviso cuando una talla estaba
                    agotada. Al subir stock de una variante agotada se envían solos.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void notifyRestockNow()}
                  disabled={restockBusy}
                >
                  {restockBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bell className="h-3.5 w-3.5" />
                  )}
                  Avisar reposición
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              name="intent"
              value="save"
              variant="outline"
              className="flex-1"
            >
              <Save className="h-4 w-4" />
              Guardar
            </Button>
            <Button
              type="submit"
              name="intent"
              value="publish"
              className="flex-1"
              title="Activa el producto si estaba desactivado y lo publica en la tienda"
            >
              <UploadCloud className="h-4 w-4" />
              Publicar
            </Button>
          </div>
          {status && <p className="text-center text-sm text-muted-foreground">{status}</p>}
        </form>
      </CardContent>

      <ProductPreview
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        product={draft}
        url={previewUrl}
      />
    </Card>
  );
}

/* ------------------------------ Menú ------------------------------ */

const MENU: { tab: Tab; label: string; icon: typeof LayoutDashboard; superOnly?: boolean }[] = [
  { tab: "dashboard", label: "Resumen", icon: LayoutDashboard },
  { tab: "ingreso", label: "Ingreso de stock", icon: PackagePlus },
  { tab: "productos", label: "Productos", icon: Package },
  { tab: "inventario", label: "Inventario", icon: Boxes },
  { tab: "proveedores", label: "Proveedores", icon: Truck },
  { tab: "clientes", label: "Clientes", icon: Users },
  { tab: "ordenes", label: "Órdenes de compra", icon: ClipboardList },
  { tab: "ventas", label: "Ventas", icon: BarChart3 },
  { tab: "cupones", label: "Cupones", icon: TicketPercent },
  { tab: "promociones", label: "Promociones", icon: BadgePercent },
  { tab: "guias", label: "Guías", icon: BookOpen },
  { tab: "comentarios", label: "Comentarios", icon: MessageSquare },
  { tab: "contenido", label: "Contenido", icon: ImagePlus },
  { tab: "visibilidad", label: "Visibilidad", icon: Eye },
  { tab: "auditoria", label: "Auditoría", icon: History },
  { tab: "administradores", label: "Administradores", icon: Shield, superOnly: true },
  { tab: "ajustes", label: "Ajustes", icon: Settings },
];

const TAB_IDS = new Set<Tab>(MENU.map((item) => item.tab));

export default function Admin() {
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authResolved, setAuthResolved] = useState(!isFirebaseConfigured || !auth);
  const [managedActiveEmails, setManagedActiveEmails] = useState<string[]>([]);
  const [managedDisabledEmails, setManagedDisabledEmails] = useState<string[]>([]);
  const [managedLoaded, setManagedLoaded] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [productSupplierId, setProductSupplierId] = useState<string | undefined>();
  const [entryEditing, setEntryEditing] = useState<{
    product: Product;
    quantities?: Record<string, Record<string, number>>;
    onSaveQuantities?: (quantities: Record<string, Record<string, number>>) => void;
  } | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [fillingSkus, setFillingSkus] = useState(false);
  const [productCategory, setProductCategory] = useState("todas");
  const [productSize, setProductSize] = useState("todas");
  const [productColor, setProductColor] = useState("todos");

  useSeo({
    title: "Administración | LUNÉ Activewear",
    description: "Panel privado de administración de LUNÉ Activewear.",
    path: "/admin",
    noindex: true,
  });

  useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      setManagedLoaded(true);
      return;
    }
    return subscribeAdminAccess((access) => {
      setManagedActiveEmails(access.emails);
      setManagedDisabledEmails(access.disabledEmails);
      setManagedLoaded(true);
    });
  }, []);

  useEffect(() => {
    const currentAuth = auth;
    if (!currentAuth) {
      setAuthResolved(true);
      return;
    }
    return onAuthStateChanged(currentAuth, (user) => {
      setAuthEmail(normalizeEmail(user?.email) || null);
      setAuthResolved(true);
    });
  }, []);

  const isSuperAdmin = isSuperAdminEmail(authEmail);
  const adminCheckReady = authResolved && (isSuperAdmin || managedLoaded || !authEmail);
  const isAdmin = adminCheckReady
    ? isAdminEmail(
        authEmail,
        managedLoaded
          ? { active: managedActiveEmails, disabled: managedDisabledEmails }
          : LEGACY_ADMIN_EMAILS
      )
    : null;

  const visibleMenu = useMemo(
    () =>
      MENU.filter((item) => !item.superOnly || isSuperAdmin).sort((a, b) =>
        a.label.localeCompare(b.label, "es", { sensitivity: "base" })
      ),
    [isSuperAdmin]
  );
  const rawTab = searchParams.get("tab");
  const tab: Tab =
    rawTab && TAB_IDS.has(rawTab as Tab) && visibleMenu.some((item) => item.tab === rawTab)
      ? (rawTab as Tab)
      : "dashboard";
  const setTab = (next: Tab) => setSearchParams({ tab: next }, { replace: true });

  useEffect(() => {
    if (!auth || !authResolved) return;
    if (!authEmail) return;
    if (!adminCheckReady) return;
    if (!isAdmin) {
      void signOut(auth);
    }
  }, [adminCheckReady, authEmail, authResolved, isAdmin]);

  useEffect(() => {
    if (!rawTab) return;
    if (!TAB_IDS.has(rawTab as Tab)) return;
    if (!isSuperAdmin && rawTab === "administradores") {
      setSearchParams({ tab: "dashboard" }, { replace: true });
    }
  }, [isSuperAdmin, rawTab, setSearchParams]);

  useEffect(() => {
    if (!isAdmin || !db) return;
    return onSnapshot(collection(db, "products"), (snap) => {
      setProducts(
        snap.docs
          .map((d) => normalizeProduct(d.id, d.data()))
          .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      );
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    return subscribeSuppliers(setSuppliers);
  }, [isAdmin]);

  /**
   * Migración única: los productos creados antes del SKU reciben uno al abrir el
   * panel admin. El ref evita reintentos si alguna escritura falla.
   */
  const skuBackfillStarted = useRef(false);
  useEffect(() => {
    if (!isAdmin || !db || skuBackfillStarted.current) return;
    const missing = products.filter((product) => !product.sku);
    if (missing.length === 0) return;
    skuBackfillStarted.current = true;
    const taken = new Set(
      products.map((product) => product.sku).filter((sku): sku is string => Boolean(sku))
    );
    void (async () => {
      const generated: Product[] = [];
      for (const product of missing) {
        try {
          const sku = generateSku(product.category, taken);
          taken.add(sku);
          await updateDoc(doc(db, "products", product.id), { sku });
          generated.push(product);
        } catch {
          /* best effort: se puede reintentar con el botón del dashboard */
        }
      }
      if (generated.length > 0) {
        void logAudit({
          action: "product.sku",
          entity: "product",
          entityLabel:
            generated.length === 1 ? generated[0].name : `${generated.length} productos`,
          summary:
            generated.length === 1
              ? `Generó automáticamente el SKU de «${generated[0].name}».`
              : `Generó automáticamente SKUs para ${generated.length} productos.`,
          metadata: {
            count: generated.length,
            automatic: true,
            products: generated.map((product) => ({ id: product.id, name: product.name })),
          },
        });
        toast.success(
          generated.length === 1
            ? "SKU generado para 1 producto."
            : `SKUs generados para ${generated.length} productos.`
        );
      }
    })();
  }, [isAdmin, products]);

  /** Productos reales: los de prueba quedan fuera de métricas e inventario. */
  const catalogProducts = useMemo(
    () => products.filter((product) => !product.isTest),
    [products]
  );

  const stats = useMemo(() => {
    // Los productos de prueba no cuentan en las métricas del catálogo.
    const counted = catalogProducts;
    const stock = counted.reduce((sum, product) => sum + totalStock(product), 0);
    // Valor del inventario: precio de cada prenda × unidades registradas.
    const value = counted.reduce(
      (sum, product) => sum + (product.price || 0) * totalStock(product),
      0
    );
    return {
      count: counted.length,
      featured: counted.filter((p) => p.featured).length,
      bestSeller: counted.filter((p) => p.bestSeller).length,
      stock,
      value,
    };
  }, [catalogProducts]);

  const takenSkus = useMemo(
    () => products.map((p) => p.sku).filter((sku): sku is string => Boolean(sku)),
    [products]
  );
  const missingSkus = products.filter((p) => !p.sku).length;

  const productColorOptions = useMemo(() => {
    const names = new Set<string>();
    products.forEach((product) => {
      product.colors.forEach((color) => {
        if (color.name) names.add(color.name);
      });
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, "es"));
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const hasStockEntry =
        Object.values(product.stockByVariant ?? {}).some((s) => Object.keys(s).length > 0) ||
        Object.keys(product.stockBySize ?? {}).length > 0;
      if (!hasStockEntry) return false;
      if (productCategory !== "todas" && product.category !== productCategory) return false;
      if (productSize !== "todas" && !product.sizes.includes(productSize)) return false;
      if (
        productColor !== "todos" &&
        !product.colors.some((color) => color.name === productColor)
      )
        return false;
      return true;
    });
  }, [products, productCategory, productSize, productColor]);

  const productPagination = usePagination(filteredProducts, {
    pageSize: 12,
    resetKey: `${productCategory}|${productSize}|${productColor}`,
  });

  if (!isFirebaseConfigured || !auth) return <SetupNotice />;

  if (isAdmin === null) {
    return <p className="py-20 text-center text-sm text-muted-foreground">Cargando…</p>;
  }

  if (!isAdmin) return <LoginForm firebaseAuth={auth} />;

  const firebaseAuth = auth;

  const handleSignOut = async () => {
    await logAudit({
      action: "auth.logout",
      entity: "session",
      entityLabel: "Panel de administración",
      summary: "Cerró sesión en el panel de administración.",
    });
    await signOut(firebaseAuth);
  };

  const toggleFeatured = async (product: Product) => {
    if (!db) return;
    const next = !product.featured;
    await updateDoc(doc(db, "products", product.id), { featured: next });
    void logAudit({
      action: "product.featured",
      entity: "product",
      entityId: product.id,
      entityLabel: product.name,
      summary: next
        ? `Marcó «${product.name}» como destacado.`
        : `Quitó «${product.name}» de los destacados.`,
      changes: { featured: { before: product.featured, after: next } },
    });
    toast.success(product.featured ? "Quitado de destacados." : "Marcado como destacado.");
  };

  const toggleBestSeller = async (product: Product) => {
    if (!db) return;
    const next = !product.bestSeller;
    await updateDoc(doc(db, "products", product.id), { bestSeller: next });
    void logAudit({
      action: "product.bestSeller",
      entity: "product",
      entityId: product.id,
      entityLabel: product.name,
      summary: next
        ? `Marcó «${product.name}» como más vendido.`
        : `Quitó «${product.name}» de los más vendidos.`,
      changes: { bestSeller: { before: product.bestSeller, after: next } },
    });
    toast.success(product.bestSeller ? "Quitado de más vendidos." : "Marcado como más vendido.");
  };

  const toggleNew = async (product: Product) => {
    if (!db) return;
    const next = !product.isNew;
    await updateDoc(doc(db, "products", product.id), { isNew: next });
    void logAudit({
      action: "product.new",
      entity: "product",
      entityId: product.id,
      entityLabel: product.name,
      summary: next
        ? `Marcó «${product.name}» como nuevo.`
        : `Quitó «${product.name}» de las novedades.`,
      changes: { isNew: { before: product.isNew ?? false, after: next } },
    });
    toast.success(next ? "Marcado como nuevo." : "Quitado de novedades.");
  };

  /** Genera y guarda el SKU de los productos creados antes de esta función. */
  const fillMissingSkus = async () => {
    if (!db) return;
    const missing = products.filter((product) => !product.sku);
    if (missing.length === 0) return;
    setFillingSkus(true);
    try {
      const taken = new Set(takenSkus);
      for (const product of missing) {
        const sku = generateSku(product.category, taken);
        taken.add(sku);
        await updateDoc(doc(db, "products", product.id), { sku });
      }
      void logAudit({
        action: "product.sku",
        entity: "product",
        entityLabel: missing.length === 1 ? missing[0].name : `${missing.length} productos`,
        summary:
          missing.length === 1
            ? `Generó el SKU de «${missing[0].name}».`
            : `Generó SKUs para ${missing.length} productos.`,
        metadata: {
          count: missing.length,
          products: missing.map((product) => ({ id: product.id, name: product.name })),
        },
      });
      toast.success(
        missing.length === 1 ? "SKU generado." : `${missing.length} SKUs generados.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error desconocido";
      toast.error(message);
    } finally {
      setFillingSkus(false);
    }
  };

  const remove = async (product: Product) => {    if (!db) return;
    const result = await Swal.fire({
      title: "¿Eliminar producto?",
      text: `Se eliminará "${product.name}" junto con sus imágenes de R2. Esta acción no se puede deshacer.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#8f3f38",
    });
    if (!result.isConfirmed) return;

    try {
      await deleteDoc(doc(db, "products", product.id));
      void logAudit({
        action: "product.delete",
        entity: "product",
        entityId: product.id,
        entityLabel: product.name,
        summary: `Eliminó el producto «${product.name}».`,
        metadata: {
          category: product.category,
          price: product.price,
          published: product.published,
          images: product.images.length,
          stockTotal: totalStock(product),
        },
      });
      for (const url of product.images) {
        try {
          await deleteFromR2(url);
        } catch {
          /* best effort */
        }
      }
      toast.success("Producto eliminado.");
    } catch {
      toast.error("No se pudo eliminar el producto.");
    }
  };

  const importDemo = async () => {
    if (!db) return;
    const result = await Swal.fire({
      title: "¿Importar catálogo de ejemplo?",
      text: "Se crearán los productos de demostración en Firestore para que puedas editarlos, cambiarles las fotos y ajustar precios.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, importar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#49372D",
    });
    if (!result.isConfirmed) return;

    setSeeding(true);
    try {
      const total = await seedDemoProducts();
      toast.success(`${total} productos importados al catálogo.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo importar el catálogo.");
    } finally {
      setSeeding(false);
    }
  };

  const activeItem = visibleMenu.find((item) => item.tab === tab) ?? MENU.find((item) => item.tab === tab);

  return (
    <div className="container flex min-h-[80vh] flex-col gap-6 py-8 md:flex-row md:py-10">
      <aside className="md:w-60 md:shrink-0">
        <div className="rounded-xl border bg-card p-3 md:sticky md:top-24">
          <div className="flex items-center justify-between gap-2 px-2 md:mb-2">
            {/* En móvil el menú se colapsa; en escritorio se ve siempre. */}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="admin-menu"
              className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left md:hidden"
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span className="truncate text-[10px] uppercase tracking-brand text-muted-foreground">
                {activeItem?.label ?? "Panel"}
              </span>
              <ChevronDown
                className={cn(
                  "ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                  menuOpen && "rotate-180"
                )}
              />
            </button>
            <span className="hidden text-[10px] uppercase tracking-brand text-muted-foreground md:inline">
              Panel
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 normal-case tracking-normal text-muted-foreground hover:text-foreground"
              onClick={() => void handleSignOut()}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden text-xs sm:inline">Cerrar sesión</span>
            </Button>
          </div>
          <div
            id="admin-menu"
            className={cn("flex-col gap-1 md:flex", menuOpen ? "mt-2 flex" : "hidden")}
          >
            {visibleMenu.map((item) => (
              <Button
                key={item.tab}
                variant={tab === item.tab ? "secondary" : "ghost"}
                className="justify-start normal-case tracking-normal"
                onClick={() => {
                  setTab(item.tab);
                  setMenuOpen(false);
                  setEditing(null);
                  setCreatingProduct(false);
                  setProductSupplierId(undefined);
                }}
              >
                <item.icon className="mr-2 h-4 w-4 shrink-0" />
                {item.label}
                {item.tab === "productos" && catalogProducts.length > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {catalogProducts.length}
                  </span>
                )}
              </Button>
            ))}
            <Link
              to="/"
              className="mt-2 flex items-center gap-2 rounded-md px-3 py-2 text-xs text-muted-foreground transition hover:bg-secondary"
            >
              <Eye className="h-4 w-4" /> Ver tienda
            </Link>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-medium tracking-tight">
              {tab === "contenido"
                ? "Contenido del sitio"
                : tab === "visibilidad"
                  ? "Visibilidad"
                  : tab === "comentarios"
                    ? "Comentarios"
                    : tab === "inventario"
                      ? "Inventario"
                      : tab === "proveedores"
                        ? "Proveedores"
                        : tab === "clientes"
                          ? "Clientes"
                          : tab === "ordenes"
                            ? "Órdenes de compra"
                            : tab === "ventas"
                              ? "Ventas"
                              : tab === "cupones"
                                ? "Cupones"
                                : tab === "promociones"
                                  ? "Promociones"
                                  : tab === "guias"
                                    ? "Guías"
                                    : tab === "auditoria"
                                      ? "Auditoría"
                                      : tab === "administradores"
                                        ? "Administradores"
                                        : tab === "ajustes"
                                          ? "Ajustes"
                                          : "Catálogo"}
            </h1>
          </div>
          {firebaseAuth.currentUser?.email && (
            <p className="text-xs text-muted-foreground">{firebaseAuth.currentUser.email}</p>
          )}
        </div>

        {tab === "dashboard" && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-3xl">{stats.count}</CardTitle>
                  <CardDescription>Productos en catálogo</CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-3xl">{stats.stock}</CardTitle>
                  <CardDescription>Unidades en stock</CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-3xl">{stats.featured}</CardTitle>
                  <CardDescription>Destacados en inicio</CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-3xl">{stats.bestSeller}</CardTitle>
                  <CardDescription>Más vendidos en inicio</CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-2xl">{formatCLP(stats.value)}</CardTitle>
                  <CardDescription>Valor del inventario (precio × unidades)</CardDescription>
                </CardHeader>
              </Card>
            </div>

            {products.length > catalogProducts.length && (
              <p className="text-xs text-muted-foreground">
                {products.length - catalogProducts.length} producto
                {products.length - catalogProducts.length === 1 ? "" : "s"} de prueba no se
                cuenta{products.length - catalogProducts.length === 1 ? "" : "n"} en las métricas.
              </p>
            )}

            {products.length === 0 && (
              <Card className="border-primary/25 bg-secondary/40">
                <CardHeader>
                  <CardTitle className="text-lg">Tu catálogo está vacío</CardTitle>
                  <CardDescription>
                    Importa el catálogo de ejemplo para tener una base editable, o crea tu primer
                    producto desde cero.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-3">
                  <Button onClick={importDemo} disabled={seeding}>
                    <UploadCloud className="h-4 w-4" />
                    {seeding ? "Importando…" : "Importar catálogo de ejemplo"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditing(null);
                      setCreatingProduct(true);
                      setTab("productos");
                    }}
                  >
                    <Plus className="h-4 w-4" /> Crear producto
                  </Button>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Acciones rápidas</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button onClick={() => setTab("ingreso")}>
                  <PackagePlus className="h-4 w-4" /> Ingreso de stock
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditing(null);
                    setCreatingProduct(true);
                    setTab("productos");
                  }}
                >
                  <Plus className="h-4 w-4" /> Crear producto
                </Button>
                <Button variant="outline" onClick={() => setTab("productos")}>
                  <Package className="h-4 w-4" /> Gestionar catálogo
                </Button>
                <Button variant="outline" onClick={() => setTab("inventario")}>
                  <Boxes className="h-4 w-4" /> Ver inventario
                </Button>
                <Button variant="outline" onClick={() => setTab("proveedores")}>
                  <Truck className="h-4 w-4" /> Proveedores
                </Button>
                <Button variant="outline" onClick={() => setTab("ordenes")}>
                  <ClipboardList className="h-4 w-4" /> Órdenes de compra
                </Button>
                {missingSkus > 0 && (
                  <Button variant="outline" onClick={fillMissingSkus} disabled={fillingSkus}>
                    <Hash className="h-4 w-4" />
                    {fillingSkus
                      ? "Generando SKUs…"
                      : `Generar SKUs faltantes (${missingSkus})`}
                  </Button>
                )}
              </CardContent>
            </Card>
          </>
        )}

        {tab === "ingreso" && (
          <StockEntryPanel
            products={products}
            suppliers={suppliers}
            onCreateProduct={(supplierId) => {
              setEditing(null);
              setCreatingProduct(true);
              setProductSupplierId(supplierId);
              setTab("productos");
            }}
            onEditProduct={(product, quantities, onSaveQuantities) =>
              setEntryEditing({ product, quantities, onSaveQuantities })
            }
          />
        )}

        {tab === "inventario" && (
          <InventoryPanel
            products={catalogProducts}
            onEdit={(product) => {
              setEditing(product);
              setCreatingProduct(false);
              setTab("productos");
            }}
            onToggleFlag={(product, flag) => {
              if (flag === "isNew") void toggleNew(product);
              else if (flag === "featured") void toggleFeatured(product);
              else void toggleBestSeller(product);
            }}
          />
        )}

        {tab === "proveedores" && <SuppliersManager products={products} />}
        {tab === "clientes" && <CustomersManager />}
        {tab === "ordenes" && <OrdersManager products={products} />}
        {tab === "ventas" && <SalesManager />}
        {tab === "cupones" && <CouponsManager />}
        {tab === "guias" && <GuidesManager />}

        {tab === "productos" && (
          <>
            {editing || creatingProduct ? (
              <div className="space-y-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditing(null);
                    setCreatingProduct(false);
                    setProductSupplierId(undefined);
                  }}
                >
                  ← Volver a la lista
                </Button>
                <ProductForm
                  key={editing?.id ?? "nuevo"}
                  editing={editing}
                  takenSkus={takenSkus}
                  suppliers={suppliers}
                  initialSupplierId={editing ? undefined : productSupplierId}
                />
              </div>
            ) : products.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
                  <p>Aún no hay productos publicados.</p>
                  <Button
                    onClick={() => {
                      setEditing(null);
                      setCreatingProduct(true);
                    }}
                  >
                    <Plus className="h-4 w-4" /> Crear el primero
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    {catalogProducts.length}{" "}
                    {catalogProducts.length === 1 ? "producto" : "productos"} en el catálogo.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider2 text-muted-foreground">
                        Por página
                      </span>
                      <Select
                        value={String(productPagination.pageSize)}
                        onValueChange={(value) => productPagination.setPageSize(Number(value))}
                      >
                        <SelectTrigger
                          className="h-8 w-[4.5rem] text-xs"
                          aria-label="Productos por página"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PRODUCT_PAGE_SIZES.map((size) => (
                            <SelectItem key={size} value={String(size)}>
                              {size}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      onClick={() => {
                        setEditing(null);
                        setCreatingProduct(true);
                      }}
                    >
                      <Plus className="h-4 w-4" /> Crear producto
                    </Button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <Select value={productCategory} onValueChange={setProductCategory}>
                    <SelectTrigger aria-label="Filtrar por categoría">
                      <SelectValue placeholder="Categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todas">Todas las categorías</SelectItem>
                      {CATEGORIES.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={productSize} onValueChange={setProductSize}>
                    <SelectTrigger aria-label="Filtrar por talla">
                      <SelectValue placeholder="Talla" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todas">Todas las tallas</SelectItem>
                      {SIZE_OPTIONS.map((size) => (
                        <SelectItem key={size} value={size}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={productColor} onValueChange={setProductColor}>
                    <SelectTrigger aria-label="Filtrar por color">
                      <SelectValue placeholder="Color" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos los colores</SelectItem>
                      {productColorOptions.map((color) => (
                        <SelectItem key={color} value={color}>
                          {color}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 shrink-0"
                    title="Limpiar filtros"
                    aria-label="Limpiar filtros"
                    onClick={() => {
                      setProductCategory("todas");
                      setProductSize("todas");
                      setProductColor("todos");
                    }}
                    disabled={productCategory === "todas" && productSize === "todas" && productColor === "todos"}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {filteredProducts.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No hay productos que coincidan con los filtros.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {productPagination.pageItems.map((product) => {
                    const units = totalStock(product);
                    const stockLabel =
                      product.sizes.length === 0
                        ? "Sin tallas"
                        : product.sizes
                            .map((size) => {
                              const colors = stockColors(product);
                              const values = colors
                                .map((c) => variantStock(product, size, c))
                                .filter((v): v is number => v !== null);
                              const v = values.length > 0 ? values.reduce((a, b) => a + b, 0) : null;
                              return `${size} ${v ?? "—"}`;
                            })
                            .join(" · ");
                    return (
                      <Card
                        key={product.id}
                        className={`cursor-pointer overflow-hidden transition hover:shadow-md ${
                          product.active === false || product.published === false ? "opacity-70" : ""
                        }`}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setCreatingProduct(false);
                          setEditing(product);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setCreatingProduct(false);
                            setEditing(product);
                          }
                        }}
                      >
                        <div className="aspect-[4/5] w-full overflow-hidden border-b bg-secondary">
                          {product.images[0] ? (
                            <img
                              src={product.images[0]}
                              alt={product.name}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                              Sin imagen
                            </div>
                          )}
                        </div>
                        <CardContent className="flex flex-col gap-2 p-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-start gap-1.5">
                              <p className="min-w-0 flex-1 truncate font-display font-medium" title={product.name}>
                                {product.name}
                              </p>
                              {product.featured && (
                                <span title="Destacado" className="shrink-0">
                                  <Star className="h-3.5 w-3.5 fill-primary text-primary" />
                                </span>
                              )}
                              {product.bestSeller && (
                                <span title="Más vendido" className="shrink-0">
                                  <TrendingUp className="h-3.5 w-3.5 text-primary" />
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {product.sku ? (
                                <Badge variant="outline" className="font-mono text-[10px] tracking-wide">
                                  {product.sku}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                  Sin SKU
                                </Badge>
                              )}
                              {product.active === false && (
                                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                  <PowerOff className="mr-1 h-3 w-3" /> Inactivo
                                </Badge>
                              )}
                              {product.published === false && (
                                <Badge variant="outline" className="text-[10px]">
                                  <EyeOff className="mr-1 h-3 w-3" /> Borrador
                                </Badge>
                              )}
                              {product.isTest && (
                                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                  Prueba
                                </Badge>
                              )}
                              {product.isNew && <Badge variant="accent" className="text-[10px]">Nuevo</Badge>}
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {categoryLabel(product.category)} · {formatCLP(product.price)}
                          </p>
                          <p className="line-clamp-2 text-[10px] text-muted-foreground" title={stockLabel}>
                            <span className="font-medium text-foreground/80">Stock:</span> {stockLabel}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {units} uds · {product.images.length} {product.images.length === 1 ? "imagen" : "imágenes"}
                          </p>
                          <div
                            className="mt-1 flex items-center justify-end gap-1 border-t pt-2"
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title={product.featured ? "Quitar destacado" : "Destacar"}
                              onClick={() => toggleFeatured(product)}
                            >
                              <Star
                                className={
                                  product.featured ? "h-4 w-4 fill-primary text-primary" : "h-4 w-4"
                                }
                              />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title={product.bestSeller ? "Quitar de más vendidos" : "Marcar como más vendido"}
                              onClick={() => toggleBestSeller(product)}
                            >
                              <TrendingUp
                                className={
                                  product.bestSeller ? "h-4 w-4 text-primary" : "h-4 w-4"
                                }
                              />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Editar"
                              onClick={() => {
                                setCreatingProduct(false);
                                setEditing(product);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Eliminar"
                              onClick={() => remove(product)}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                    </div>
                    <Pagination
                      page={productPagination.page}
                      pageSize={productPagination.pageSize}
                      total={productPagination.total}
                      totalPages={productPagination.totalPages}
                      onPageChange={productPagination.setPage}
                      onPageSizeChange={productPagination.setPageSize}
                      pageSizeOptions={PRODUCT_PAGE_SIZES}
                      itemLabel="productos"
                      className="pt-1"
                    />
                  </>
                )}
              </div>
            )}
          </>
        )}

        {tab === "comentarios" && <ReviewsModeration />}
        {tab === "contenido" && <ContentManager />}
        {tab === "visibilidad" && <NavbarVisibility />}
        {tab === "auditoria" && <AuditLogPanel />}
        {tab === "administradores" && isSuperAdmin && (
          <AdminsManager actorEmail={authEmail ?? ""} />
        )}
        {tab === "promociones" && <PromotionsManager />}
        {tab === "ajustes" && <AuthSettings />}
      </main>

      {entryEditing && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Editar ${entryEditing.product.name}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setEntryEditing(null);
          }}
        >
          <div className="relative my-4 w-full max-w-4xl">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute -top-3 -right-3 z-10 h-8 w-8 rounded-full shadow"
              onClick={() => setEntryEditing(null)}
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </Button>
            <ProductForm
              key={entryEditing.product.id}
              editing={entryEditing.product}
              takenSkus={takenSkus}
              suppliers={suppliers}
              onSaved={() => setEntryEditing(null)}
              stockEntry={entryEditing.onSaveQuantities ? { quantities: entryEditing.quantities, onSaveQuantities: entryEditing.onSaveQuantities } : undefined}
            />
          </div>
        </div>
      )}
    </div>
  );
}
