import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowUpRight, Heart } from "lucide-react";
import type { MouseEvent } from "react";
import type { Product } from "@/types/product";
import { isLowStock, isSoldOut } from "@/lib/stock";
import { discountPercent, formatCLP } from "@/lib/utils";
import { applyPromotionPrice, isPromotionActive } from "@/lib/promotions";
import { usePromotion } from "@/lib/use-promotion";
import { useWishlist } from "@/context/WishlistContext";
import { Badge } from "@/components/ui/badge";
import { ImageWithFallback } from "@/components/shop/ImageWithFallback";

export function ProductCard({
  product,
  color,
  showColors = false,
}: {
  product: Product;
  /** Color activo en los filtros: la tarjeta muestra su foto si existe. */
  color?: string;
  /** Muestra los colores disponibles bajo el nombre. */
  showColors?: boolean;
}) {
  const promo = usePromotion();
  const activePromo = isPromotionActive(promo) ? promo : null;
  const effectivePrice = activePromo ? applyPromotionPrice(product.price, promo) : product.price;
  const promoDiscount = activePromo ? Math.max(0, product.price - effectivePrice) : 0;
  const baseDiscount = discountPercent(product.price, product.compareAtPrice);
  const discount = baseDiscount;
  const soldOut = isSoldOut(product);
  const lowStock = !soldOut && isLowStock(product);
  const { has, toggle } = useWishlist();
  const favorite = has(product.id);
  const referencePrice =
    product.compareAtPrice && product.compareAtPrice > effectivePrice
      ? product.compareAtPrice
      : promoDiscount > 0
        ? product.price
        : undefined;

  // Foto de la variante del color seleccionado; si no tiene, usa la principal.
  const variantImage = color
    ? product.images.find(
        (url) => product.imageColors?.[url]?.trim() === color.trim()
      )
    : undefined;
  const image = variantImage ?? product.images[0];

  const toggleFavorite = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    toggle(product.id);
    toast.success(favorite ? "Quitado de favoritos." : "Guardado en favoritos.");
  };

  return (
    <div className="group relative">
      <Link to={`/producto/${product.id}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-secondary">
          <ImageWithFallback
            src={image}
            alt={product.name}
            className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-105"
          />

          <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
            {product.isNew && <Badge variant="accent">Nuevo</Badge>}
            {discount > 0 && <Badge>-{discount}%</Badge>}
            {activePromo && promoDiscount > 0 && (
              <Badge variant="destructive">-{activePromo.percent}% {activePromo.label}</Badge>
            )}
            {soldOut && <Badge variant="secondary">Agotado</Badge>}
            {lowStock && <Badge variant="outline">Últimas unidades</Badge>}
          </div>

          <span className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-background/90 text-primary opacity-0 shadow-sm backdrop-blur transition group-hover:opacity-100">
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>

        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="truncate font-display text-base font-medium">{product.name}</h3>
            <p className="shrink-0 text-sm font-medium">{formatCLP(effectivePrice)}</p>
          </div>
          {showColors && product.colors.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1">
              {product.colors.slice(0, 5).map((item) => (
                <span
                  key={item.name}
                  title={item.name}
                  className="h-3.5 w-3.5 rounded-full border border-primary/20 ring-1 ring-background"
                  style={{ backgroundColor: item.hex }}
                />
              ))}
            </div>
          )}
          {referencePrice ? (
            <p className="mt-0.5 text-xs text-muted-foreground line-through">
              {formatCLP(referencePrice)}
            </p>
          ) : null}
          {activePromo && promoDiscount > 0 && (
            <p className="mt-0.5 text-[11px] font-medium text-primary">
              Descuento adicional por {activePromo.label}
            </p>
          )}
        </div>
      </Link>

      <button
        type="button"
        onClick={toggleFavorite}
        aria-pressed={favorite}
        aria-label={favorite ? "Quitar de favoritos" : "Guardar en favoritos"}
        className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-background/90 text-primary shadow-sm backdrop-blur transition hover:bg-background"
      >
        <Heart className={`h-4 w-4 ${favorite ? "fill-primary" : ""}`} />
      </button>
    </div>
  );
}
