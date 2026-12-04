import { doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { logAudit } from "@/lib/audit";
import { DEFAULT_WHATSAPP_NUMBER, normalizeWhatsAppNumber, setWhatsAppNumber } from "@/lib/contact";
import {
  DEFAULT_NAVBAR_VISIBILITY,
  NAVBAR_SECTIONS,
  type NavbarVisibility,
} from "@/lib/navbar";

export type HeroSlideFit = "cover" | "contain";
export type HeroSlidePosition = "center" | "top" | "bottom";

export interface HeroSlide {
  url: string;
  /** `contain` muestra la foto completa; `cover` rellena el panel y puede recortar. */
  fit: HeroSlideFit;
  /** Punto de la foto que se mantiene visible cuando `fit` es `cover`. */
  position: HeroSlidePosition;
}

export interface SiteContent {
  /** Primera imagen del hero. Se mantiene por compatibilidad con el contenido antiguo. */
  heroImage: string;
  /** URLs de las slides, en orden. Derivado de `heroSlides`. */
  heroImages: string[];
  /** Slides del carrusel con su ajuste de visualización. */
  heroSlides: HeroSlide[];
  aboutImageOne: string;
  aboutImageTwo: string;
  /** Muestra u oculta el enlace "Guías" en el navbar público. */
  guidesEnabled: boolean;
  /**
   * Visibilidad pública de cada sección del navbar, por id de `NAVBAR_SECTIONS`.
   * El admin siempre ve todas las secciones.
   */
  navbarVisibility: NavbarVisibility;
  /** Número de WhatsApp (solo dígitos, para wa.me). */
  whatsappNumber: string;
  /**
   * Si está activo, la web pública queda bloqueada con un mensaje de
   * mantenimiento. Solo el panel de administración sigue disponible.
   */
  maintenanceMode: boolean;
  updatedAt?: string;
}

const WORKER_URL = import.meta.env.VITE_R2_WORKER_URL as string | undefined;

const r2OrFallback = (key: string, fallback: string) =>
  WORKER_URL ? `${WORKER_URL}/file/${key}` : fallback;

/**
 * Imágenes por defecto del sitio. Apuntan a R2 (subidas como muestra) y, si R2
 * no está configurado, a las fotos de Pexels originales.
 */
const HERO_FALLBACKS = [
  "https://images.pexels.com/photos/3823086/pexels-photo-3823086.jpeg?auto=compress&cs=tinysrgb&w=1400",
  "https://images.pexels.com/photos/4498606/pexels-photo-4498606.jpeg?auto=compress&cs=tinysrgb&w=1400",
  "https://images.pexels.com/photos/6456303/pexels-photo-6456303.jpeg?auto=compress&cs=tinysrgb&w=1400",
  "https://images.pexels.com/photos/3822906/pexels-photo-3822906.jpeg?auto=compress&cs=tinysrgb&w=1400",
  "https://images.pexels.com/photos/4498157/pexels-photo-4498157.jpeg?auto=compress&cs=tinysrgb&w=1400",
];

export const DEFAULT_HERO_IMAGES: string[] = HERO_FALLBACKS.map((fallback, index) =>
  r2OrFallback(`site/hero-${index + 1}.jpg`, fallback)
);

/** Las fotos de la colección llenan el mismo marco del hero. */
export const DEFAULT_HERO_SLIDES: HeroSlide[] = DEFAULT_HERO_IMAGES.map((url) => ({
  url,
  fit: "cover",
  position: "center",
}));

export const DEFAULT_SITE_CONTENT: SiteContent = {
  heroImage: DEFAULT_HERO_IMAGES[0],
  heroImages: DEFAULT_HERO_IMAGES,
  heroSlides: DEFAULT_HERO_SLIDES,
  aboutImageOne: r2OrFallback(
    "site/about-1.jpg",
    "https://images.pexels.com/photos/3822906/pexels-photo-3822906.jpeg?auto=compress&cs=tinysrgb&w=1000"
  ),
  aboutImageTwo: r2OrFallback(
    "site/about-2.jpg",
    "https://images.pexels.com/photos/4498157/pexels-photo-4498157.jpeg?auto=compress&cs=tinysrgb&w=1000"
  ),
  guidesEnabled: true,
  navbarVisibility: DEFAULT_NAVBAR_VISIBILITY,
  whatsappNumber: DEFAULT_WHATSAPP_NUMBER,
  maintenanceMode: false,
};

const text = (value: unknown, fallback: string) =>
  typeof value === "string" && value.trim() ? value : fallback;

const imageList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item): item is string => Boolean(item));
};

const isFit = (value: unknown): value is HeroSlideFit => value === "cover" || value === "contain";
const isPosition = (value: unknown): value is HeroSlidePosition =>
  value === "center" || value === "top" || value === "bottom";

/**
 * Normaliza la visibilidad del navbar: las secciones conocidas sin valor
 * guardado quedan visibles y los ids desconocidos se descartan.
 */
const navbarVisibility = (value: unknown): NavbarVisibility => {
  const result: NavbarVisibility = { ...DEFAULT_NAVBAR_VISIBILITY };
  if (!value || typeof value !== "object") return result;
  const record = value as Record<string, unknown>;
  for (const section of NAVBAR_SECTIONS) {
    const stored = record[section.id];
    if (typeof stored === "boolean") result[section.id] = stored;
  }
  return result;
};

const slideList = (value: unknown): HeroSlide[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const url = typeof record.url === "string" ? record.url.trim() : "";
    if (!url) return [];
    return [
      {
        url,
        fit: isFit(record.fit) ? record.fit : "cover",
        position: isPosition(record.position) ? record.position : "center",
      },
    ];
  });
};

export async function getSiteContent(): Promise<SiteContent> {
  if (!db) {
    setWhatsAppNumber(DEFAULT_SITE_CONTENT.whatsappNumber);
    return DEFAULT_SITE_CONTENT;
  }
  try {
    const snap = await getDoc(doc(db, "settings", "site"));
    if (!snap.exists()) {
      setWhatsAppNumber(DEFAULT_SITE_CONTENT.whatsappNumber);
      return DEFAULT_SITE_CONTENT;
    }
    const data = snap.data();

    // `heroSlides` manda. Los documentos antiguos guardaban `heroImages`
    // (solo URLs) o `heroImage` (una sola foto): en ambos casos se usa el
    // carrusel nuevo por defecto.
    const storedSlides = slideList(data.heroSlides);
    const storedImages = imageList(data.heroImages);
    const heroSlides = storedSlides.length
      ? storedSlides
      : storedImages.length
        ? storedImages.map((url) => ({ url, fit: "cover" as const, position: "center" as const }))
        : DEFAULT_HERO_SLIDES;

    const whatsappNumber =
      normalizeWhatsAppNumber(text(data.whatsappNumber, "")) || DEFAULT_WHATSAPP_NUMBER;
    setWhatsAppNumber(whatsappNumber);

    return {
      heroImage: heroSlides[0].url,
      heroImages: heroSlides.map((slide) => slide.url),
      heroSlides,
      aboutImageOne: text(data.aboutImageOne, DEFAULT_SITE_CONTENT.aboutImageOne),
      aboutImageTwo: text(data.aboutImageTwo, DEFAULT_SITE_CONTENT.aboutImageTwo),
      guidesEnabled: typeof data.guidesEnabled === "boolean" ? data.guidesEnabled : true,
      navbarVisibility: navbarVisibility(data.navbarVisibility),
      whatsappNumber,
      maintenanceMode: data.maintenanceMode === true,
      updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
    };
  } catch (error) {
    console.warn("No se pudo leer el contenido del sitio; se usan las imágenes por defecto.", error);
    setWhatsAppNumber(DEFAULT_SITE_CONTENT.whatsappNumber);
    return DEFAULT_SITE_CONTENT;
  }
}

function siteDoc() {
  if (!db) throw new Error("Firebase no está configurado.");
  return doc(db, "settings", "site");
}

/** Activa o desactiva el modo mantenimiento de la web pública. */
export async function saveMaintenanceMode(enabled: boolean): Promise<void> {
  await setDoc(
    siteDoc(),
    { maintenanceMode: enabled, updatedAt: new Date().toISOString() },
    { merge: true }
  );
  void logAudit({
    action: "settings.maintenance",
    entity: "settings",
    entityId: "site",
    entityLabel: "Modo mantenimiento",
    summary: enabled
      ? "Activó el modo mantenimiento de la web."
      : "Desactivó el modo mantenimiento de la web.",
    changes: { maintenanceMode: { after: enabled } },
  });
}

/** Guarda qué secciones del navbar son visibles para el público. */
export async function saveNavbarVisibility(visibility: NavbarVisibility): Promise<void> {
  const normalized = navbarVisibility(visibility);
  await setDoc(
    siteDoc(),
    { navbarVisibility: normalized, updatedAt: new Date().toISOString() },
    { merge: true }
  );
  const hidden = NAVBAR_SECTIONS.filter((section) => !normalized[section.id]).map(
    (section) => section.label
  );
  void logAudit({
    action: "settings.navbar",
    entity: "settings",
    entityId: "site",
    entityLabel: "Secciones del navbar",
    summary: hidden.length
      ? `Ocultó secciones del navbar: ${hidden.join(", ")}.`
      : "Mostró todas las secciones del navbar.",
    changes: { navbarVisibility: { after: normalized } },
  });
}

/**
 * Escucha la visibilidad del navbar en tiempo real para que los cambios del
 * admin se reflejen sin recargar. Si falla, se muestran todas las secciones.
 */
export function subscribeNavbarVisibility(
  onChange: (visibility: NavbarVisibility) => void
): () => void {
  if (!db) {
    onChange(DEFAULT_NAVBAR_VISIBILITY);
    return () => {};
  }
  return onSnapshot(
    siteDoc(),
    (snap) => onChange(navbarVisibility(snap.data()?.navbarVisibility)),
    (error) => {
      console.warn("No se pudo leer la visibilidad del navbar; se muestran todas.", error);
      onChange(DEFAULT_NAVBAR_VISIBILITY);
    }
  );
}

/**
 * Escucha el modo mantenimiento en tiempo real para que el cambio del admin se
 * refleje sin recargar. Si la lectura falla se asume inactivo: es preferible
 * mantener la tienda arriba antes que bloquearla por un error de red.
 */
export function subscribeMaintenanceMode(onChange: (enabled: boolean) => void): () => void {
  if (!db) {
    onChange(false);
    return () => {};
  }
  return onSnapshot(
    siteDoc(),
    (snap) => onChange(snap.data()?.maintenanceMode === true),
    (error) => {
      console.warn("No se pudo leer el modo mantenimiento; se mantiene la tienda activa.", error);
      onChange(false);
    }
  );
}
