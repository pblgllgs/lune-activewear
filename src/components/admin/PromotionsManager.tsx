import { useEffect, useMemo, useState } from "react";
import { BadgePercent, Pencil, Plus, Power, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  createPromotion,
  deletePromotion,
  isPromotionActive,
  setPromotionActive,
  subscribePromotions,
  updatePromotion,
} from "@/lib/promotions";
import { formatCLP } from "@/lib/utils";
import { usePagination } from "@/lib/use-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Switch } from "@/components/ui/switch";
import type { GlobalPromotion, PromotionInput } from "@/types/promotion";

type FormState = {
  active: boolean;
  percent: string;
  label: string;
  startsAt: string;
  endsAt: string;
  floatingNoticeEnabled: boolean;
  floatingNoticeText: string;
};

const EMPTY: FormState = {
  active: true,
  percent: "",
  label: "",
  startsAt: "",
  endsAt: "",
  floatingNoticeEnabled: false,
  floatingNoticeText: "",
};

function toForm(p: GlobalPromotion): FormState {
  return {
    active: p.active,
    percent: p.percent > 0 ? String(p.percent) : "",
    label: p.label,
    startsAt: p.startsAt ?? "",
    endsAt: p.endsAt ?? "",
    floatingNoticeEnabled: p.floatingNoticeEnabled === true,
    floatingNoticeText: p.floatingNoticeText ?? "",
  };
}

function formatDate(value?: string) {
  if (!value) return "—";
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("es-CL");
}

export function PromotionsManager() {
  const [promotions, setPromotions] = useState<GlobalPromotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribePromotions((next) => {
      setPromotions(next);
      setLoading(false);
    });
    return unsub;
  }, []);

  const pagination = usePagination(promotions, { pageSize: 10 });
  const selected = useMemo(
    () => promotions.find((p) => p.id === selectedId) ?? null,
    [promotions, selectedId]
  );

  const openCreate = () => {
    setCreating(true);
    setEditingId(null);
    setSelectedId(null);
    setForm(EMPTY);
  };

  const openEdit = (promo: GlobalPromotion) => {
    setCreating(false);
    setEditingId(promo.id);
    setSelectedId(promo.id);
    setForm(toForm(promo));
  };

  const closeForm = () => {
    setCreating(false);
    setEditingId(null);
    setForm(EMPTY);
  };

  const set = (patch: Partial<FormState>) => setForm((c) => ({ ...c, ...patch }));
  const percent = Math.max(0, Math.min(100, Math.round(Number(form.percent) || 0)));

  const save = async () => {
    const input: PromotionInput = {
      active: form.active,
      percent,
      label: form.label,
      startsAt: form.startsAt || undefined,
      endsAt: form.endsAt || undefined,
      floatingNoticeEnabled: form.floatingNoticeEnabled,
      floatingNoticeText: form.floatingNoticeText.trim() || undefined,
    };
    setSaving(true);
    try {
      if (editingId) {
        await updatePromotion(editingId, input);
        toast.success("Promoción actualizada.");
      } else {
        const created = await createPromotion(input);
        setSelectedId(created.id);
        toast.success("Promoción creada.");
      }
      closeForm();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar la promoción.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (promo: GlobalPromotion) => {
    setBusyId(promo.id);
    try {
      await setPromotionActive(promo.id, !promo.active);
      toast.success(!promo.active ? "Promoción activada." : "Promoción desactivada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cambiar el estado.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (promo: GlobalPromotion) => {
    const result = await Swal.fire({
      title: "Eliminar promoción",
      text: `Se eliminará «${promo.label || "Promoción"}». Esta acción no se puede deshacer.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#b91c1c",
    });
    if (!result.isConfirmed) return;
    setBusyId(promo.id);
    try {
      await deletePromotion(promo.id, promo.label);
      if (selectedId === promo.id) setSelectedId(null);
      if (editingId === promo.id) closeForm();
      toast.success("Promoción eliminada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar.");
    } finally {
      setBusyId(null);
    }
  };

  const previewBase = 19990;
  const previewFinal = Math.max(0, Math.round(previewBase * (1 - percent / 100)));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BadgePercent className="h-4 w-4" /> Promociones globales
            </CardTitle>
            <CardDescription>
              Descuentos automáticos para todos los productos. Se muestran como descuento adicional por
              motivo o evento.
            </CardDescription>
          </div>
          <Button onClick={openCreate} size="sm">
            <Plus className="h-4 w-4" /> Nueva promoción
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {(creating || editingId) && (
            <div className="rounded-lg border bg-secondary/20 p-4">
              <div className="mb-4 flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{editingId ? "Editar promoción" : "Nueva promoción"}</p>
                <Button variant="ghost" size="sm" onClick={closeForm}><X className="h-4 w-4" /></Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <Label htmlFor="promo-label">Motivo / evento *</Label>
                  <Input id="promo-label" value={form.label} onChange={(e) => set({ label: e.target.value })} className="mt-1 h-10" maxLength={80} placeholder="Ej: Black Friday" />
                </div>
                <div>
                  <Label htmlFor="promo-percent">Descuento (%) *</Label>
                  <Input id="promo-percent" type="number" min={1} max={100} value={form.percent} onChange={(e) => set({ percent: e.target.value })} className="mt-1 h-10" placeholder="10" />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2 sm:mt-6">
                  <Label htmlFor="promo-active" className="text-sm">Activa</Label>
                  <Switch id="promo-active" checked={form.active} onCheckedChange={(active) => set({ active })} />
                </div>
                <div>
                  <Label htmlFor="promo-start">Inicio (opcional)</Label>
                  <Input id="promo-start" type="date" value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} className="mt-1 h-10" />
                </div>
                <div>
                  <Label htmlFor="promo-end">Término (opcional)</Label>
                  <Input id="promo-end" type="date" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className="mt-1 h-10" />
                </div>
                <div className="rounded-md border bg-background p-3 text-sm">
                  <p className="text-[10px] uppercase tracking-wider2 text-muted-foreground">Vista previa</p>
                  <p className="mt-1 font-display text-lg">{formatCLP(percent > 0 ? previewFinal : previewBase)}</p>
                  {percent > 0 && form.label.trim() && (
                    <p className="text-xs text-primary">-{percent}% {form.label.trim()}</p>
                  )}
                </div>
                <div className="rounded-md border p-3 sm:col-span-2 lg:col-span-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label htmlFor="promo-float-enabled" className="text-sm">Aviso flotante en inicio</Label>
                      <p className="text-xs text-muted-foreground">Muestra un aviso flotante en la página de inicio mientras la promoción esté vigente.</p>
                    </div>
                    <Switch
                      id="promo-float-enabled"
                      checked={form.floatingNoticeEnabled}
                      onCheckedChange={(floatingNoticeEnabled) => set({ floatingNoticeEnabled })}
                    />
                  </div>
                  {form.floatingNoticeEnabled && (
                    <div className="mt-3">
                      <Label htmlFor="promo-float-text">Texto del aviso</Label>
                      <Input
                        id="promo-float-text"
                        value={form.floatingNoticeText}
                        onChange={(e) => set({ floatingNoticeText: e.target.value })}
                        className="mt-1 h-10"
                        maxLength={120}
                        placeholder={form.percent && form.label ? `- ${form.percent}% ${form.label.toUpperCase()}` : "- 10% BLACK FRIDAY"}
                      />
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Si lo dejas vacío, se usará “- {percent || 0}% {form.label.toUpperCase() || "PROMOCIÓN"}”.
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Button onClick={() => void save()} disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Guardando…" : "Guardar"}
                </Button>
                <Button variant="ghost" onClick={closeForm}>Cancelar</Button>
              </div>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-muted-foreground">Cargando promociones…</p>
          ) : promotions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay promociones. Crea una para aplicarla a todos los productos.</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-[11px] uppercase tracking-wider2 text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Motivo / evento</th>
                      <th className="py-2 pr-3 font-medium">Descuento</th>
                      <th className="py-2 pr-3 font-medium">Vigencia</th>
                      <th className="py-2 pr-3 font-medium">Estado</th>
                      <th className="py-2 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pagination.pageItems.map((promo) => {
                      const activeNow = isPromotionActive(promo);
                      const selectedRow = selectedId === promo.id;
                      return (
                        <tr
                          key={promo.id}
                          className={`cursor-pointer transition hover:bg-secondary/30 ${selectedRow ? "bg-secondary/40" : ""}`}
                          onClick={() => setSelectedId(promo.id)}
                        >
                          <td className="py-3 pr-3">
                            <p className="font-medium">{promo.label || "Sin nombre"}</p>
                            <p className="text-[11px] text-muted-foreground">ID: {promo.id.slice(0, 8)}</p>
                          </td>
                          <td className="py-3 pr-3 tabular-nums">{promo.percent}%</td>
                          <td className="py-3 pr-3 text-xs text-muted-foreground">
                            {promo.startsAt || promo.endsAt
                              ? `${formatDate(promo.startsAt)} – ${formatDate(promo.endsAt)}`
                              : "Sin fechas"}
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex flex-wrap gap-1.5">
                              <Badge variant={promo.active ? "default" : "secondary"}>
                                {promo.active ? "Activa" : "Inactiva"}
                              </Badge>
                              {promo.active && !activeNow && <Badge variant="outline">Fuera de vigencia</Badge>}
                              {activeNow && <Badge variant="accent">Aplicando</Badge>}
                            </div>
                          </td>
                          <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={promo.active ? "Desactivar" : "Activar"} disabled={busyId === promo.id} onClick={() => void toggleActive(promo)}>
                                <Power className={`h-4 w-4 ${promo.active ? "text-primary" : ""}`} />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Editar" onClick={() => openEdit(promo)}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Eliminar" disabled={busyId === promo.id} onClick={() => void remove(promo)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={pagination.page}
                pageSize={pagination.pageSize}
                total={pagination.total}
                totalPages={pagination.totalPages}
                onPageChange={pagination.setPage}
                onPageSizeChange={pagination.setPageSize}
                itemLabel="promociones"
              />
              {selected && !editingId && !creating && (
                <div className="rounded-lg border bg-secondary/20 p-4 text-sm">
                  <p className="font-medium">Promoción seleccionada: {selected.label}</p>
                  <p className="mt-1 text-muted-foreground">
                    {selected.percent}% de descuento · {selected.active ? "Activa" : "Inactiva"} ·{" "}
                    {selected.startsAt || selected.endsAt ? `${formatDate(selected.startsAt)} – ${formatDate(selected.endsAt)}` : "Sin vigencia definida"}.
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Aviso flotante: {selected.floatingNoticeEnabled ? `Activo (${selected.floatingNoticeText?.trim() || `- ${selected.percent}% ${selected.label.toUpperCase()}`})` : "Oculto"}.
                  </p>
                  <div className="mt-3">
                    <Button size="sm" variant="outline" onClick={() => openEdit(selected)}>
                      <Pencil className="h-4 w-4" /> Editar seleccionada
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
