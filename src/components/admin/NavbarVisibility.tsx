import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/firebase";
import {
  DEFAULT_NAVBAR_VISIBILITY,
  NAVBAR_SECTIONS,
  isNavbarSectionVisible,
  type NavbarVisibility,
} from "@/lib/navbar";
import { getSiteContent, saveNavbarVisibility } from "@/lib/site-content";

/**
 * Control de visibilidad pública de cada sección del navbar.
 * El admin siempre ve todas las secciones en el menú; el ojo indica si la
 * sección es visible (abierto) u oculta (cerrado) para el público.
 */
export function NavbarVisibility() {
  const [visibility, setVisibility] = useState<NavbarVisibility>(DEFAULT_NAVBAR_VISIBILITY);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getSiteContent()
      .then((content) => {
        if (active) setVisibility(content.navbarVisibility);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggle = async (id: string) => {
    if (!db) {
      toast.error("Firebase no está configurado.");
      return;
    }
    const previous = visibility;
    const next = { ...visibility, [id]: !isNavbarSectionVisible(visibility, id) };
    setVisibility(next);
    setSavingId(id);
    try {
      await saveNavbarVisibility(next);
      toast.success(
        next[id] ? "Sección visible para el público." : "Sección oculta para el público."
      );
    } catch (error) {
      setVisibility(previous);
      toast.error(
        error instanceof Error ? error.message : "No se pudo actualizar la visibilidad."
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Eye className="h-4 w-4" /> Secciones del navbar
        </CardTitle>
        <CardDescription>
          Elige qué secciones ve el público en el menú. Como administrador siempre ves todas.
          El ojo abierto indica que la sección es visible para el público; el ojo cerrado, que
          está oculta.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando secciones…</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {NAVBAR_SECTIONS.map((section) => {
              const visible = isNavbarSectionVisible(visibility, section.id);
              return (
                <li
                  key={section.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{section.label}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{section.to}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`text-[10px] uppercase tracking-wider2 ${
                        visible ? "text-emerald-700" : "text-muted-foreground"
                      }`}
                    >
                      {visible ? "Visible" : "Oculta"}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="h-8 w-8"
                      disabled={savingId !== null}
                      aria-pressed={visible}
                      aria-label={
                        visible
                          ? `Ocultar ${section.label} para el público`
                          : `Mostrar ${section.label} para el público`
                      }
                      title={
                        visible
                          ? "Visible para el público — clic para ocultar"
                          : "Oculta para el público — clic para mostrar"
                      }
                      onClick={() => void toggle(section.id)}
                    >
                      {savingId === section.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : visible ? (
                        <Eye className="h-4 w-4" />
                      ) : (
                        <EyeOff className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-[11px] text-muted-foreground">
          El enlace “Guías” también depende de su interruptor en la pestaña Guías.
        </p>
      </CardContent>
    </Card>
  );
}
