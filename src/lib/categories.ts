export interface CategoryInfo {
  id: string;
  label: string;
  blurb: string;
  tint: string;
}

export const CATEGORIES: CategoryInfo[] = [
  {
    id: "calzas",
    label: "Calzas",
    blurb: "Tiro alto, compresión suave y silueta que acompaña.",
    tint: "bg-accent",
  },
  {
    id: "petos",
    label: "Petos",
    blurb: "Sujeción y comodidad para entrenar sin distracciones.",
    tint: "bg-secondary",
  },
  {
    id: "shorts",
    label: "Shorts",
    blurb: "Libertad de movimiento para tus días más activos.",
    tint: "bg-secondary",
  },
  {
    id: "poleras",
    label: "Poleras",
    blurb: "Capas ligeras para antes y después del gym.",
    tint: "bg-accent",
  },
  {
    id: "chaquetas",
    label: "Chaquetas",
    blurb: "Abrigo ligero y versátil para completar tu outfit.",
    tint: "bg-secondary",
  },
  {
    id: "conjunto",
    label: "Conjunto",
    blurb: "Sets coordinados para un look completo sin esfuerzo.",
    tint: "bg-accent",
  },
  {
    id: "pilates-yoga-barre",
    label: "Pilates, Yoga y Barré",
    blurb: "Prendas suaves y versátiles para el movimiento consciente.",
    tint: "bg-secondary",
  },
];

export function categoryLabel(id: string) {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export function categoryInfo(id: string) {
  return CATEGORIES.find((c) => c.id === id);
}
