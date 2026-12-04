import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, ArrowUpRight, RefreshCw, ShieldCheck, Sparkles, Tag, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/shop/ProductCard";
import { SectionHeading } from "@/components/shop/SectionHeading";
import { HeroCarousel } from "@/components/shop/HeroCarousel";
import { ContactSection } from "@/components/contact/ContactSection";
import { FaqSection, FAQS } from "@/components/shop/FaqSection";
import { CATEGORIES } from "@/lib/categories";
import { getProducts } from "@/lib/catalog";
import { DEFAULT_SITE_CONTENT, getSiteContent } from "@/lib/site-content";
import { faqJsonLd, useSeo } from "@/lib/seo";
import { isPromotionActive } from "@/lib/promotions";
import { usePromotion } from "@/lib/use-promotion";
import type { Product } from "@/types/product";

const benefits = [
  {
    icon: Truck,
    title: "Envíos a todo Chile",
    text: "Despacho en 2 a 5 días hábiles y retiro gratis en Chillán.",
  },
  {
    icon: RefreshCw,
    title: "Cambios fáciles",
    text: "Si la talla no es la correcta, la cambiamos sin complicaciones.",
  },
  {
    icon: ShieldCheck,
    title: "Compra segura",
    text: "Coordinamos tu pago y envío de forma directa y personalizada.",
  },
  {
    icon: Sparkles,
    title: "Diseñado en Chile",
    text: "Prendas pensadas para el movimiento y el día a día.",
  },
];

export default function Home() {
  const { hash } = useLocation();
  const [products, setProducts] = useState<Product[]>([]);
  const [content, setContent] = useState(DEFAULT_SITE_CONTENT);
  const promo = usePromotion();
  const [promoDismissed, setPromoDismissed] = useState(false);
  const promoNoticeText =
    promo.floatingNoticeText?.trim() || `- ${promo.percent}% ${promo.label.toUpperCase()}`;
  const showPromoNotice = !promoDismissed && isPromotionActive(promo) && promo.floatingNoticeEnabled === true;

  useSeo({
    title: "LUNÉ Activewear — Ropa deportiva femenina en Chile | Chillán",
    description:
      "Calzas, petos, shorts, poleras, chaquetas, conjuntos y prendas para pilates, yoga y barré diseñados en Chillán, Chile. Ropa deportiva femenina con comodidad y estilo. Compra online y coordina tu pedido por WhatsApp.",
    path: "/",
    jsonLd: faqJsonLd(FAQS),
  });

  useEffect(() => {
    getProducts().then(setProducts);
    getSiteContent().then(setContent);
  }, []);

  useEffect(() => {
    if (hash) {
      document.getElementById(hash.replace("#", ""))?.scrollIntoView({ behavior: "smooth" });
    }
  }, [hash]);

  const featured = useMemo(() => {
    const marked = products.filter((p) => p.featured);
    const rest = products.filter((p) => !p.featured);
    return [...marked, ...rest].slice(0, 4);
  }, [products]);

  const bestSellers = useMemo(() => {
    const marked = products.filter((p) => p.bestSeller);
    if (marked.length > 0) return marked.slice(0, 4);

    const featuredIds = new Set(featured.map((p) => p.id));
    return [...products]
      .filter((p) => !featuredIds.has(p.id))
      .sort((a, b) => (b.ratingCount ?? 0) - (a.ratingCount ?? 0) || (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0))
      .slice(0, 4);
  }, [products, featured]);

  const newArrivals = useMemo(() => {
    return products.filter((p) => p.isNew).slice(0, 4);
  }, [products]);

  return (
    <div>
      {/* Hero */}
      <section className="container py-6 md:py-10">
        <div className="grid overflow-hidden rounded-2xl bg-secondary md:grid-cols-2">
          <div className="order-2 flex flex-col justify-center px-7 py-12 md:order-1 md:px-12 md:py-16 lg:px-16">
            <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight md:text-5xl lg:text-6xl">
              Muévete con
              <br />
              Luné.
            </h1>
            <p className="mt-4 text-[11px] uppercase tracking-brand text-primary/70">
              Sporty · Feminine · Modern
            </p>
            <p className="mt-6 max-w-sm text-sm leading-relaxed text-muted-foreground md:text-base">
              
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" variant="celeste">
                <Link to="/tienda">
                  Explorar colección <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="relative order-1 min-h-[340px] md:order-2 md:min-h-[560px]">
            <HeroCarousel
              slides={content.heroSlides}
              alt="Modelo con ropa deportiva LUNÉ"
              className="absolute inset-0"
            />
            <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-background/85 px-3 py-1.5 text-[10px] uppercase tracking-wider2 backdrop-blur">
              Nueva colección
            </span>
            <span className="pointer-events-none absolute right-4 top-4 rounded-full bg-background/85 px-3 py-1.5 text-[10px] uppercase tracking-brand backdrop-blur">
              LUNÉ · Chillán, Chile
            </span>
          </div>
        </div>
      </section>

      {/* Categorías */}
      <section className="py-16 md:py-24">
        <div className="container">
          <SectionHeading
            title="Pensado para moverte"
            description="Los esenciales para armar tu outfit deportivo, solos o combinados."
          />

          <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 md:mt-10 md:grid-cols-4 md:gap-3 xl:grid-cols-7">
            {CATEGORIES.map((cat) => (
              <Link
                key={cat.id}
                to={`/categoria/${cat.id}`}
                className={`group relative flex h-28 flex-col justify-between overflow-hidden rounded-lg p-3 transition md:h-32 md:p-4 ${cat.tint}`}
              >
                <div>
                  <h3 className="font-display text-[11px] font-medium uppercase leading-tight tracking-[0.1em] md:text-xs">
                    {cat.label}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-primary/60 md:text-[11px]">
                    {cat.blurb}
                  </p>
                </div>
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-primary/20 transition group-hover:bg-primary group-hover:text-primary-foreground">
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Productos destacados */}
      <section className="pb-16 md:pb-24">
        <div className="container">
          <SectionHeading
            align="left"
            title="Favoritos de la temporada"
            action={
              <Link
                to="/tienda"
                className="group inline-flex items-center gap-1 text-[11px] uppercase tracking-wider2 underline-offset-4 hover:underline"
              >
                Ver todo
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            }
          />

          <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:mt-12 md:grid-cols-4">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} showColors />
            ))}
          </div>
        </div>
      </section>

      {/* Más vendidos */}
      {bestSellers.length > 0 && (
        <section className="pb-16 md:pb-24">
          <div className="container">
            <SectionHeading
              align="left"
              title="Productos más vendidos"
              action={
                <Link
                  to="/tienda"
                  className="group inline-flex items-center gap-1 text-[11px] uppercase tracking-wider2 underline-offset-4 hover:underline"
                >
                  Ver todo
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              }
            />

            <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:mt-12 md:grid-cols-4">
              {bestSellers.map((product) => (
                <ProductCard key={product.id} product={product} showColors />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Novedades */}
      {newArrivals.length > 0 && (
        <section className="pb-16 md:pb-24">
          <div className="container">
            <SectionHeading
              align="left"
              title="Novedades"
              action={
                <Link
                  to="/tienda"
                  className="group inline-flex items-center gap-1 text-[11px] uppercase tracking-wider2 underline-offset-4 hover:underline"
                >
                  Ver todo
                  <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              }
            />

            <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:mt-12 md:grid-cols-4">
              {newArrivals.map((product) => (
                <ProductCard key={product.id} product={product} showColors />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Beneficios */}
      <section className="py-16 md:py-24">
        <div className="container">
          <div className="grid gap-8 border-y py-10 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map((benefit) => (
              <div key={benefit.title} className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary">
                  <benefit.icon className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-medium uppercase tracking-wider2">
                    {benefit.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{benefit.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <FaqSection />

      <ContactSection />

      {showPromoNotice && (
        <div className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-5.5rem)] animate-in fade-in slide-in-from-bottom-2 duration-300 sm:bottom-5 sm:left-5 sm:max-w-[calc(100vw-6.5rem)]">
          <div className="flex items-center gap-2 rounded-full border border-primary/20 bg-background/95 px-3 py-2 shadow-lg backdrop-blur sm:gap-3 sm:px-4 sm:py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary sm:h-8 sm:w-8">
              <Tag className="h-3 w-3 sm:h-4 sm:w-4" />
            </span>
            <p className="text-xs font-semibold leading-tight tracking-wide sm:text-sm">
              <span className="text-primary">{promoNoticeText}</span>
            </p>
            <button
              type="button"
              onClick={() => setPromoDismissed(true)}
              className="shrink-0 rounded-full p-0.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground sm:p-1"
              aria-label="Cerrar aviso de promoción"
            >
              <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
