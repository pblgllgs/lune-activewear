import { useEffect, useState } from "react";
import { BadgePercent, Loader2, Save, Tag } from "lucide-react";
import { toast } from "sonner";
import { getPromotion, savePromotion } from "@/lib/promotions";
import { formatCLP } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type FormState = {
  active: boolean;
  percent: string;
  label: string;
  startsAt: string;
  endsAt: string;
};

const EMPTY: FormState = {
  active: false,
  percent: "",
  label: "",
  startsAt: "",
  endsAt: "",
};

export function PromotionsManager() {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getPromotion()
      .then((promo) => {
        if (!active) return;
        setForm({
          active: promo.active,
          percent: promo.percent > 0 ? String(promo.percent) : "",
          label: promo.label,
          startsAt: promo.startsAt ?? "",
          endsAt: promo.endsAt ?? "",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const set = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));

  const percent = Math.max(0, Math.min(100, Math.round(Number(form.percent) || 0)));
  const previewBase = 19990;
  const previewFinal = Math.max(0, Math.round(previewBase * (1 - percent / 100)));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await savePromotion({
        active: form.active,
        percent,
        label: form.label,
        startsAt: form.startsAt || undefined,
        endsAt: form.endsAt || undefined,
      });
      setForm({
        active: saved.active,
        percent: saved.percent > 0 ? String(saved.percent) : "",
        label: saved.label,
        startsAt: saved.startsAt ?? "",
        endsAt: saved.endsAt ?? "",
      });
      toast.success(
        saved.active
          ? `Promoción «${saved.label}» activada.`
          : "Promoción global desactivada."
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar la promoción.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BadgePercent className="h-4 w-4" /> Promoción global
        </CardTitle>
        <CardDescription>
          Crea un descuento automático para todos los productos. Se muestra como descuento adicional
          con el motivo o evento (ej. Black Friday).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando promoción…</p>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div>
                <p className="text-sm font-medium">Promoción activa</p>
                <p className="text-xs text-muted-foreground">
                  Al activarla, el descuento se aplica automáticamente en la tienda.
                </p>
              </div>
              <Switch checked={form.active} onCheckedChange={(active) => set({ active })} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="promo-percent">Descuento (%) *</Label>
                <Input
                  id="promo-percent"
                  type="number"
                  min={1}
                  max={100}
                  value={form.percent}
                  onChange={(e) => set({ percent: e.target.value })}
                  placeholder="Ej: 10"
                  className="mt-1 h-10"
                />
              </div>
              <div>
                <Label htmlFor="promo-label">Motivo / evento *</Label>
                <Input
                  id="promo-label"
                  value={form.label}
                  onChange={(e) => set({ label: e.target.value })}
                  placeholder="Ej: Black Friday"
                  className="mt-1 h-10"
                  maxLength={80}
                />
              </div>
              <div>
                <Label htmlFor="promo-start">Inicio (opcional)</Label>
                <Input
                  id="promo-start"
                  type="date"
                  value={form.startsAt}
                  onChange={(e) => set({ startsAt: e.target.value })}
                  className="mt-1 h-10"
                />
              </div>
              <div>
                <Label htmlFor="promo-end">Término (opcional)</Label>
                <Input
                  id="promo-end"
                  type="date"
                  value={form.endsAt}
                  onChange={(e) => set({ endsAt: e.target.value })}
                  className="mt-1 h-10"
                />
              </div>
            </div>

            <div className="rounded-lg border bg-secondary/30 p-4">
              <p className="flex items-center gap-2 text-[10px] uppercase tracking-wider2 text-muted-foreground">
                <Tag className="h-3.5 w-3.5" /> Vista previa
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <span className="font-display text-xl">{formatCLP(percent > 0 ? previewFinal : previewBase)}</span>
                {percent > 0 && form.label.trim() ? (
                  <>
                    <span className="text-muted-foreground line-through">{formatCLP(previewBase)}</span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider2 text-primary">
                      -{percent}% {form.label.trim()}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Ingresa porcentaje y motivo para ver el ejemplo.</span>
                )}
              </div>
              {percent > 0 && form.label.trim() && (
                <p className="mt-1 text-xs text-primary">
                  Descuento adicional por {form.label.trim()}
                </p>
              )}
            </div>

            <Button onClick={save} disabled={saving} className="w-full sm:w-auto">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? "Guardando…" : "Guardar promoción"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
