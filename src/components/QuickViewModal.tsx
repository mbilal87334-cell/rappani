import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import type { Product } from '../App';

interface QuickViewModalProps {
  product: Product | null;
  cartQuantity: number;
  isFavorite: boolean;
  shopName?: string;
  closedReason?: string;
  whatsappNumber?: string;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onClose: () => void;
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onBuyNow: (product: Product) => void;
  onViewFullDetails: (product: Product) => void;
}

export const QuickViewModal: React.FC<QuickViewModalProps> = ({
  product,
  cartQuantity,
  isFavorite,
  shopName,
  closedReason,
  whatsappNumber,
  getOptimizedImageUrl,
  onClose,
  onToggleFavorite,
  onAddToCart,
  onUpdateQuantity,
  onBuyNow,
  onViewFullDetails,
}) => {
  const [activeImage, setActiveImage] = useState<string>('');

  useEffect(() => {
    if (product) {
      setActiveImage(product.image || '');
    }
  }, [product?.id, product?.image]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const gallery = Array.from(
    new Set([product.image, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean))
  );
  const currentImg = activeImage || gallery[0] || 'https://placehold.co/600x600?text=No+Image';
  const hasDiscount = Boolean(product.originalPrice && product.originalPrice > product.price);
  const discountPercent = hasDiscount && product.originalPrice
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;
  const isOutOfStock = product.stock !== undefined && product.stock <= 0;
  const reviewCount = product.reviews?.length || 0;
  const avgRating = reviewCount > 0
    ? (product.reviews!.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(1)
    : null;
  const features: string[] = Array.isArray((product as any).features) ? (product as any).features : [];
  const cleanPhone = (whatsappNumber || '918189940301').replace(/\D/g, '');
  const shareText = encodeURIComponent(
    `Hi Rappani Store! I'm interested in *${product.name}* (₹${product.price}). Is it available?`
  );

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center bg-primary/60 backdrop-blur-md p-0 sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={`Quick view ${product.name}`}
      >
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.98 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/70 overflow-hidden max-h-[90vh] flex flex-col"
        >
          {/* Top Bar */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white/90 backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gold-600">
              <Sparkles className="w-3.5 h-3.5" />
              Quick Preview
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleFavorite(product.id)}
                aria-label="Toggle wishlist"
                className="w-9 h-9 rounded-full border border-slate-200 flex items-center justify-center hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : 'text-slate-500'}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick preview"
                className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="overflow-y-auto p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Gallery Column */}
            <div className="space-y-3">
              <div className="w-full aspect-square bg-[#F7F7F5] rounded-2xl border border-slate-100 flex items-center justify-center p-6 relative overflow-hidden">
                {discountPercent > 0 && (
                  <span className="absolute top-3 left-3 bg-primary text-white text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm">
                    {discountPercent}% OFF
                  </span>
                )}
                <img
                  src={getOptimizedImageUrl(currentImg, 900)}
                  alt={product.name}
                  className="w-full h-full object-contain mix-blend-multiply"
                />
              </div>

              {gallery.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {gallery.map((imgUrl, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setActiveImage(imgUrl)}
                      className={`w-14 h-14 rounded-xl bg-[#F7F7F5] p-1 border-2 shrink-0 overflow-hidden cursor-pointer transition-all ${
                        currentImg === imgUrl
                          ? 'border-gold-500 shadow-sm'
                          : 'border-transparent hover:border-slate-300'
                      }`}
                    >
                      <img
                        src={getOptimizedImageUrl(imgUrl, 160)}
                        alt=""
                        className="w-full h-full object-contain mix-blend-multiply"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Info Column */}
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {product.category && (
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-gold-100 text-gold-900">
                    {product.category}
                  </span>
                )}
                {shopName && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-primary">
                    <Store className="w-3 h-3 text-gold-600" />
                    {shopName}
                  </span>
                )}
              </div>

              <h3 className="text-xl sm:text-2xl font-extrabold text-primary leading-snug">
                {product.name}
              </h3>

              {/* Rating & Stock */}
              <div className="flex items-center gap-3 mt-2.5 flex-wrap">
                {avgRating && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-0.5 rounded-full">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {avgRating} ({reviewCount})
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    isOutOfStock ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isOutOfStock
                    ? 'Currently Out of Stock'
                    : product.stock !== undefined
                      ? `In Stock (${product.stock} available)`
                      : 'In Stock'}
                </span>
              </div>

              {/* Pricing */}
              <div className="mt-4 pb-4 border-b border-slate-100 flex items-baseline gap-2.5 flex-wrap tabular-nums">
                <span className="text-3xl font-black text-primary">₹{product.price}</span>
                {hasDiscount && product.originalPrice && (
                  <>
                    <span className="text-base text-neutral-400 line-through">
                      ₹{product.originalPrice}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Save ₹{product.originalPrice - product.price}
                    </span>
                  </>
                )}
              </div>

              {/* Description / Specs */}
              {product.description && (
                <p className="mt-3 text-sm text-neutral-600 leading-relaxed line-clamp-4">
                  {product.description}
                </p>
              )}

              {(product.brand || product.sku || (product as any).size || (product as any).color || (product as any).weight) && (
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  {product.brand && (
                    <div className="bg-neutral-100/80 rounded-xl px-3 py-2">
                      <span className="text-neutral-400 block text-[10px] uppercase font-bold">Brand</span>
                      <span className="font-semibold text-primary">{product.brand}</span>
                    </div>
                  )}
                  {(product as any).size && (
                    <div className="bg-neutral-100/80 rounded-xl px-3 py-2">
                      <span className="text-neutral-400 block text-[10px] uppercase font-bold">Size</span>
                      <span className="font-semibold text-primary">{(product as any).size}</span>
                    </div>
                  )}
                  {(product as any).color && (
                    <div className="bg-neutral-100/80 rounded-xl px-3 py-2">
                      <span className="text-neutral-400 block text-[10px] uppercase font-bold">Color</span>
                      <span className="font-semibold text-primary">{(product as any).color}</span>
                    </div>
                  )}
                  {(product as any).weight && (
                    <div className="bg-neutral-100/80 rounded-xl px-3 py-2">
                      <span className="text-neutral-400 block text-[10px] uppercase font-bold">Weight</span>
                      <span className="font-semibold text-primary">{(product as any).weight}</span>
                    </div>
                  )}
                </div>
              )}

              {features.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-neutral-600">
                  {features.slice(0, 4).map((feat, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-gold-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Action Controls */}
              <div className="mt-auto pt-5 space-y-2.5">
                {closedReason && (
                  <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{closedReason}</span>
                  </div>
                )}
                <div className="flex gap-2.5">
                  {isOutOfStock ? (
                    <button
                      type="button"
                      disabled
                      className="flex-1 py-3.5 rounded-2xl bg-neutral-100 text-neutral-400 font-bold text-sm cursor-not-allowed"
                    >
                      Out of Stock
                    </button>
                  ) : closedReason ? (
                    <button
                      type="button"
                      disabled
                      className="flex-1 py-3.5 rounded-2xl bg-neutral-100 text-neutral-500 font-bold text-sm cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <Clock className="w-4 h-4 text-amber-600" />
                      Ordering Closed Right Now
                    </button>
                  ) : (
                    <>
                      {cartQuantity > 0 ? (
                        <div className="flex items-center justify-between bg-neutral-100 border border-slate-200 rounded-2xl px-2 h-12 min-w-[120px]">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, cartQuantity - 1)}
                            className="w-8 h-8 rounded-xl bg-white shadow-sm flex items-center justify-center text-primary cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="font-black text-sm text-primary tabular-nums">{cartQuantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, cartQuantity + 1)}
                            className="w-8 h-8 rounded-xl bg-white shadow-sm flex items-center justify-center text-primary cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddToCart(product)}
                          className="flex-1 premium-button-outline h-12 rounded-2xl text-sm font-bold gap-2"
                        >
                          <ShoppingBag className="w-4 h-4" />
                          Add to Cart
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onBuyNow(product)}
                        className="flex-1 premium-button-gold h-12 rounded-2xl text-sm font-bold text-primary shadow-md"
                      >
                        Buy Now
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onViewFullDetails(product)}
                    className="text-xs font-bold text-primary hover:text-gold-600 underline underline-offset-4 cursor-pointer"
                  >
                    View Full Details & Reviews ({reviewCount})
                  </button>
                  <a
                    href={`https://wa.me/${cleanPhone}?text=${shareText}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Ask on WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
