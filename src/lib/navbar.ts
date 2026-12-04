export interface NavbarSection {
  id: string;
  label: string;
  to: string;
}

/**
 * Enlaces del navbar, en orden. El `id` es la clave con la que el admin
 * controla la visibilidad pública de cada sección (`settings/site.navbarVisibility`).
 * El id de una categoría coincide con su `CATEGORIES[].id` para poder ocultarla
 * también en el menú móvil.
 */
export const NAVBAR_SECTIONS: NavbarSection[] = [
  { id: "inicio", label: "Inicio", to: "/" },
  { id: "tienda", label: "Tienda", to: "/tienda" },
  { id: "pilates-yoga-barre", label: "Pilates, Yoga y Barré", to: "/categoria/pilates-yoga-barre" },
  { id: "guias", label: "Guías", to: "/guias" },
  { id: "nosotros", label: "Nosotros", to: "/nosotros" },
  { id: "contacto", label: "Contacto", to: "/#contacto" },
];

export type NavbarVisibility = Record<string, boolean>;

/** Todas las secciones visibles por defecto (compatibilidad con el sitio actual). */
export const DEFAULT_NAVBAR_VISIBILITY: NavbarVisibility = Object.fromEntries(
  NAVBAR_SECTIONS.map((section) => [section.id, true])
);

/** Una sección sin valor guardado se considera visible. */
export function isNavbarSectionVisible(visibility: NavbarVisibility, id: string) {
  return visibility[id] !== false;
}
