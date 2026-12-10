import React from 'react';
import { Clock, Eye, Heart, Minus, Plus, ShoppingBag, Star, Store } from 'lucide-react';
import type { Product } from '../App';

interface ProductCardProps {
  product: Product;
  cartQuantity: number;
  isFavorite: boolean;
  shopName?: string;
  closedReason?: string;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onOpenDetails: (product: Product) => void;
  onQuickView: (product: Product) => void;
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  outOfStockLabel?: string;
  addToCartLabel?: string;
}

export const ProductCardSkeleton: React.FC = () => (
  <div className="bg-white rounded-3xl p-3 border border-slate-900/[0.06] shadow-[0_2px_14px_rgba(11,17,32,0.03)] flex flex-col">
    <div className="w-full aspect-square rounded-2xl skeleton-shimmer mb-3" />
    <div className="h-3 w-1/2 rounded-full skeleton-shimmer mb-2" />
    <div className="h-4 w-5/6 rounded-full skeleton-shimmer mb-1.5" />
    <div className="h-4 w-2/3 rounded-full skeleton-shimmer mb-3" />
    <div className="mt-auto flex items-center justify-between pt-2">
      <div className="h-5 w-16 rounded-full skeleton-shimmer" />
      <div className="h-9 w-20 rounded-xl skeleton-shimmer" />
    </div>
  </div>
);

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  cartQuantity,
  isFavorite,
  shopName,
  closedReason,
  getOptimizedImageUrl,
  onOpenDetails,
  onQuickView,
  onToggleFavorite,
  onAddToCart,
  onUpdateQuantity,
  outOfStockLabel = 'Out of Stock',
  addToCartLabel = 'Add',
}) => {
  const hasDiscount = Boolean(product.originalPrice && product.originalPrice > product.price);
  const discountPercent = hasDiscount && product.originalPrice
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;
  const isOutOfStock = product.stock !== undefined && product.stock <= 0;
  const isLowStock = product.stock !== undefined && product.stock > 0 && product.stock <= 5;
  const reviewCount = product.reviews?.length || 0;
  const avgRating = reviewCount > 0
    ? (product.reviews!.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(1)
    : null;

  return (
    <article className="group bg-white rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 border border-slate-900/[0.07] shadow-[0_2px_14px_rgba(11,17,32,0.025)] hover:shadow-[0_18px_38px_rgba(11,17,32,0.08)] hover:border-gold-500/35 hover:-translate-y-0.5 transition-all duration-300 flex flex-col relative">
      {/* Top Floating Actions: Discount Pill + Wishlist / Quick Preview */}
      <div className="relative w-full aspect-square bg-[#F7F7F5] rounded-xl sm:rounded-2xl overflow-hidden mb-3">
        <div
          onClick={() => onOpenDetails(product)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDetails(product);
            }
          }}
          className="w-full h-full flex items-center justify-center p-3 sm:p-4 cursor-pointer"
        >
          <img
            src={getOptimizedImageUrl(product.image, 560) || 'https://placehold.co/400x400?text=No+Image'}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-contain mix-blend-multiply transition-transform duration-500 ease-out group-hover:scale-[1.06] ${
              isOutOfStock ? 'opacity-50 grayscale-[35%]' : ''
            }`}
          />
        </div>

        {/* Left Badges */}
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1 z-10 pointer-events-none">
          {discountPercent > 0 && (
            <span className="bg-primary text-white text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full shadow-sm">
              -{discountPercent}%
            </span>
          )}
          {isOutOfStock ? (
            <span className="bg-rose-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              Sold Out
            </span>
          ) : closedReason ? (
            <span className="bg-slate-900/90 text-rose-300 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm inline-flex items-center gap-1">
              <Clock className="w-2.5 h-2.5" />
              Closed Now
            </span>
          ) : isLowStock ? (
            <span className="bg-amber-500/95 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              Only {product.stock} left
            </span>
          ) : null}
        </div>

        {/* Right Quick Action Icons */}
        <div className="absolute top-2 right-2 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product.id);
            }}
            aria-label={isFavorite ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            className={`w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md border transition-all duration-200 cursor-pointer active:scale-90 ${
              isFavorite
                ? 'bg-rose-500/10 border-rose-200 text-rose-500 shadow-sm'
                : 'bg-white/90 border-slate-200/80 text-slate-400 hover:text-rose-500 hover:bg-white shadow-sm'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickView(product);
            }}
            aria-label={`Quick preview ${product.name}`}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-white/90 hover:bg-primary hover:text-white text-slate-600 border border-slate-200/80 shadow-sm backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-90 md:opacity-0 md:group-hover:opacity-100 md:translate-y-1 md:group-hover:translate-y-0"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Category & Shop Metadata */}
      <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 truncate">
          {product.category || 'Collection'}
        </span>
        {avgRating && (
          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200/60 px-1.5 py-0.5 rounded-full shrink-0">
            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
            {avgRating}
          </span>
        )}
      </div>

      {/* Product Title */}
      <button
        type="button"
        onClick={() => onOpenDetails(product)}
        className="text-left cursor-pointer group/title"
      >
        <h4 className="font-semibold text-primary text-xs sm:text-sm leading-snug line-clamp-2 min-h-[2.25rem] sm:min-h-[2.5rem] group-hover/title:text-gold-600 transition-colors">
          {product.name}
        </h4>
      </button>

      {/* Shop Attribution */}
      {(shopName || (product.availableFrom && product.availableTo)) && (
        <div className="mt-1 mb-2 flex items-center justify-between gap-1 text-[10px] font-medium text-neutral-500 min-w-0">
          {shopName ? (
            <span className="flex items-center gap-1 min-w-0">
              <Store className="w-3 h-3 text-gold-600 shrink-0" />
              <span className="truncate">{shopName}</span>
            </span>
          ) : <span />}
          {product.availableFrom && product.availableTo && (
            <span className="text-[9px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded shrink-0">
              {product.availableFrom}–{product.availableTo}
            </span>
          )}
        </div>
      )}

      {/* Price & Add to Cart Row */}
      <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
            <span className="font-extrabold text-primary text-sm sm:text-base tracking-tight">
              ₹{product.price}
            </span>
            {hasDiscount && product.originalPrice && (
              <span className="text-[11px] text-neutral-400 line-through">
                ₹{product.originalPrice}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {isOutOfStock ? (
            <span className="inline-flex items-center px-2.5 py-1.5 rounded-xl bg-neutral-100 text-neutral-400 text-[10px] font-bold">
              {outOfStockLabel}
            </span>
          ) : closedReason ? (
            <button
              type="button"
              onClick={() => onAddToCart(product)}
              title={closedReason}
              className="inline-flex items-center gap-1 bg-rose-50 text-rose-700 text-[10px] font-bold px-2.5 h-8 sm:h-9 rounded-xl border border-rose-200 cursor-not-allowed"
            >
              <Clock className="w-3 h-3 text-rose-600" />
              <span>Closed Now</span>
            </button>
          ) : cartQuantity > 0 ? (
            <div className="flex items-center bg-primary text-white rounded-xl h-8 sm:h-9 px-1 shadow-sm">
              <button
                type="button"
                onClick={() => onUpdateQuantity(product.id, cartQuantity - 1)}
                aria-label="Decrease quantity"
                className="w-6 sm:w-7 h-full flex items-center justify-center hover:text-gold-400 transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-bold px-1.5 tabular-nums min-w-[1.25rem] text-center">
                {cartQuantity}
              </span>
              <button
                type="button"
                onClick={() => onUpdateQuantity(product.id, cartQuantity + 1)}
                aria-label="Increase quantity"
                className="w-6 sm:w-7 h-full flex items-center justify-center hover:text-gold-400 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAddToCart(product)}
              className="inline-flex items-center gap-1 bg-primary hover:bg-gold-500 hover:text-primary text-white text-[11px] sm:text-xs font-bold px-3 sm:px-3.5 h-8 sm:h-9 rounded-xl transition-all duration-200 shadow-sm active:scale-95 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{addToCartLabel}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
