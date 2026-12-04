import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, Menu, Heart, Search, ShoppingBag, UserRound, X, Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { isAdminEmail } from "@/lib/admin";
import { subscribeAdminAccess } from "@/lib/admin-access";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { CATEGORIES } from "@/lib/categories";
import {
  DEFAULT_NAVBAR_VISIBILITY,
  NAVBAR_SECTIONS,
  isNavbarSectionVisible,
  type NavbarVisibility,
} from "@/lib/navbar";
import { getSiteContent, subscribeNavbarVisibility } from "@/lib/site-content";
import { SearchDialog } from "@/components/shop/SearchDialog";

const baseLinks = NAVBAR_SECTIONS;

/** Ojo de visibilidad: solo se renderiza para administradores. */
function SectionVisibilityIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <Eye className="h-3 w-3 text-emerald-600" aria-hidden="true" />
  ) : (
    <EyeOff className="h-3 w-3 text-muted-foreground/60" aria-hidden="true" />
  );
}

function Wordmark() {
  return (
    <Link to="/" className="flex flex-col items-center leading-none" aria-label="LUNÉ Activewear — Inicio">
      <span className="pl-[0.35em] font-display text-2xl font-semibold tracking-[0.35em] text-primary md:text-[26px]">
        LUNÉ
      </span>
      <span className="mt-1 pl-[0.45em] text-[8px] uppercase tracking-[0.45em] text-muted-foreground md:text-[9px]">
        Activewear
      </span>
    </Link>
  );
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [guidesEnabled, setGuidesEnabled] = useState(false);
  const [navbarVisibility, setNavbarVisibility] =
    useState<NavbarVisibility>(DEFAULT_NAVBAR_VISIBILITY);
  const [managedAdmin, setManagedAdmin] = useState(false);
  const { user, displayName, signOutUser } = useAuth();
  const { count, openCart } = useCart();
  const { count: wishlistCount } = useWishlist();
  const location = useLocation();
  const nameLabel = displayName.trim().split(/\s+/)[0] ?? "";
  const accountLabel = nameLabel || user?.email?.trim() || "";
  const isAdmin = isAdminEmail(user?.email) || managedAdmin;
  /** El admin siempre ve todas las secciones; el público solo las visibles. */
  const sectionVisible = (id: string) =>
    isAdmin || isNavbarSectionVisible(navbarVisibility, id);
  const links = baseLinks.filter((link) =>
    link.id === "guias"
      ? isAdmin || (guidesEnabled && sectionVisible(link.id))
      : sectionVisible(link.id)
  );
  const visibleCategories = CATEGORIES.filter((cat) => sectionVisible(cat.id));
  /** Visibilidad real para el público (incluye el interruptor propio de Guías). */
  const isSectionPubliclyVisible = (id: string) =>
    id === "guias"
      ? guidesEnabled && isNavbarSectionVisible(navbarVisibility, id)
      : isNavbarSectionVisible(navbarVisibility, id);

  useEffect(() => {
    setOpen(false);
    setSearchOpen(false);
    setAccountMenuOpen(false);
  }, [location.pathname, location.hash]);

  // Un admin gestionado (no solo el super admin) también ve todas las secciones.
  useEffect(() => {
    const email = user?.email;
    if (!email) {
      setManagedAdmin(false);
      return;
    }
    let active = true;
    const unsubscribe = subscribeAdminAccess((access) => {
      if (!active) return;
      setManagedAdmin(
        isAdminEmail(email, { active: access.emails, disabled: access.disabledEmails })
      );
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.email]);

  useEffect(() => {
    let active = true;
    getSiteContent()
      .then((content) => {
        if (!active) return;
        setGuidesEnabled(content.guidesEnabled === true);
        setNavbarVisibility(content.navbarVisibility);
      })
      .catch(() => {});
    const unsubscribe = subscribeNavbarVisibility((visibility) => {
      if (active) setNavbarVisibility(visibility);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container relative flex h-20 items-center justify-between">
        {/* Escritorio: logo a la izquierda y navegación a continuación */}
        <div className="hidden items-center gap-8 lg:flex">
          <Wordmark />
          <nav className="flex items-center gap-5 xl:gap-7" aria-label="Navegación principal">
            {links.map((link) => {
              const publiclyVisible = isSectionPubliclyVisible(link.id);
              return (
                <Link
                  key={link.label}
                  to={link.to}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] uppercase tracking-wider2 text-foreground/80 transition hover:text-primary"
                  aria-label={
                    isAdmin
                      ? `${link.label} — ${publiclyVisible ? "visible" : "oculta"} para el público`
                      : undefined
                  }
                  title={
                    isAdmin
                      ? publiclyVisible
                        ? "Visible para el público"
                        : "Oculta para el público"
                      : undefined
                  }
                >
                  {link.label}
                  {isAdmin && <SectionVisibilityIcon visible={publiclyVisible} />}
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex h-10 w-10 items-center justify-center justify-self-start rounded-md transition hover:bg-secondary lg:hidden"
          aria-label={open ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        {/* Móvil/tablet: logo centrado */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 lg:hidden">
          <Wordmark />
        </div>

        <div className="flex items-center justify-end gap-1">
          <div
            className="relative hidden lg:block"
            onMouseEnter={() => setAccountMenuOpen(true)}
            onMouseLeave={() => setAccountMenuOpen(false)}
            onFocus={() => setAccountMenuOpen(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setAccountMenuOpen(false);
              }
            }}
          >
            <Link
              to={isAdmin ? "/admin" : "/cuenta"}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md px-2 transition hover:bg-secondary"
              aria-label={
                user
                  ? isAdmin
                    ? accountLabel
                      ? `Panel de administración — Hola ${accountLabel}`
                      : "Panel de administración"
                    : accountLabel
                      ? `Mi cuenta — Hola ${accountLabel}`
                      : "Mi cuenta"
                  : "Mi cuenta"
              }
            >
              <UserRound className="h-5 w-5 shrink-0" />
              {accountLabel && (
                <span className="hidden whitespace-nowrap text-[11px] uppercase tracking-wider2 lg:inline">
                  Hola {accountLabel}
                </span>
              )}
            </Link>
            <div
              className={`absolute right-0 top-full z-50 pt-1 transition ${
                accountMenuOpen ? "visible opacity-100" : "invisible opacity-0"
              }`}
            >
              <div className="min-w-[11rem] rounded-md border border-border bg-background p-1 shadow-md">
                {user ? (
                  <>
                    <Link
                      to={isAdmin ? "/admin" : "/cuenta"}
                      onClick={() => setAccountMenuOpen(false)}
                      className="block rounded-sm px-3 py-2 text-[11px] uppercase tracking-wider2 text-foreground/80 transition hover:bg-secondary hover:text-foreground"
                    >
                      {isAdmin ? "Panel de administración" : "Mi cuenta"}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signOutUser();
                      }}
                      className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[11px] uppercase tracking-wider2 text-foreground/80 transition hover:bg-secondary hover:text-foreground"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
                    </button>
                  </>
                ) : (
                  <Link
                    to="/cuenta"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block rounded-sm px-3 py-2 text-[11px] uppercase tracking-wider2 text-foreground/80 transition hover:bg-secondary hover:text-foreground"
                  >
                    Iniciar sesión
                  </Link>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md transition hover:bg-secondary"
            aria-label="Buscar productos"
            aria-haspopup="dialog"
          >
            <Search className="h-5 w-5" />
          </button>
          <Link
            to="/favoritos"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-md transition hover:bg-secondary"
            aria-label={`Ver favoritos (${wishlistCount})`}
          >
            <Heart className="h-5 w-5" />
            {wishlistCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold text-accent-foreground">
                {wishlistCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={openCart}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-md transition hover:bg-secondary"
            aria-label={`Abrir carrito (${count} productos)`}
          >
            <ShoppingBag className="h-5 w-5" />
            {count > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                {count}
              </span>
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-border bg-background lg:hidden">
          <div className="container flex flex-col gap-1 py-5">
            {links.map((link) => {
              const publiclyVisible = isSectionPubliclyVisible(link.id);
              return (
                <Link
                  key={link.label}
                  to={link.to}
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-2 rounded-md px-2 py-2.5 font-display text-lg tracking-wide transition hover:bg-secondary"
                  aria-label={
                    isAdmin
                      ? `${link.label} — ${publiclyVisible ? "visible" : "oculta"} para el público`
                      : undefined
                  }
                  title={
                    isAdmin
                      ? publiclyVisible
                        ? "Visible para el público"
                        : "Oculta para el público"
                      : undefined
                  }
                >
                  {link.label}
                  {isAdmin && <SectionVisibilityIcon visible={publiclyVisible} />}
                </Link>
              );
            })}

            <p className="mt-4 px-2 text-[10px] uppercase tracking-brand text-muted-foreground">
              Categorías
            </p>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {visibleCategories.map((cat) => {
                const publiclyVisible = isSectionPubliclyVisible(cat.id);
                return (
                  <Link
                    key={cat.id}
                    to={`/categoria/${cat.id}`}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center justify-between gap-1.5 rounded-md bg-secondary px-3 py-2 text-xs uppercase tracking-wider2"
                    aria-label={
                      isAdmin
                        ? `${cat.label} — ${publiclyVisible ? "visible" : "oculta"} para el público`
                        : undefined
                    }
                    title={
                      isAdmin
                        ? publiclyVisible
                          ? "Visible para el público"
                          : "Oculta para el público"
                        : undefined
                    }
                  >
                    {cat.label}
                    {isAdmin && <SectionVisibilityIcon visible={publiclyVisible} />}
                  </Link>
                );
              })}
            </div>

            <Link
              to={isAdmin ? "/admin" : "/cuenta"}
              onClick={() => setOpen(false)}
              className="mt-4 flex items-center gap-2 px-2 py-2 text-[11px] uppercase tracking-wider2 text-muted-foreground"
            >
              <UserRound className="h-4 w-4" />
              {user
                ? accountLabel
                  ? `Hola ${accountLabel}`
                  : isAdmin
                    ? "Panel de administración"
                    : "Mi cuenta"
                : "Mi cuenta"}
            </Link>

            {user ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void signOutUser();
                }}
                className="mt-1 flex items-center gap-2 px-2 py-2 text-left text-[11px] uppercase tracking-wider2 text-muted-foreground"
              >
                <LogOut className="h-4 w-4" /> Cerrar sesión
              </button>
            ) : (
              <Link
                to="/admin"
                onClick={() => setOpen(false)}
                className="mt-1 px-2 py-2 text-[11px] uppercase tracking-wider2 text-muted-foreground"
              >
                Administración
              </Link>
            )}
          </div>
        </div>
      )}
      </header>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
