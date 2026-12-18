import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Clock, Heart, Minus, Plus, ShoppingBag, Store, Tag, X } from 'lucide-react';
import type { Product } from '../../App';

interface ProductModal3DProps {
  product: Product | null;
  shopName?: string;
  closedReason?: string;
  cartQuantity: number;
  isFavorite?: boolean;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onClose: () => void;
  onToggleFavorite?: (productId: string) => void;
  onAddQuantityToCart: (product: Product, qty: number) => boolean;
  onOpenFullDetails: (product: Product) => void;
}

export const ProductModal3D: React.FC<ProductModal3DProps> = ({
  product,
  shopName,
  closedReason,
  cartQuantity,
  isFavorite = false,
  getOptimizedImageUrl,
  onClose,
  onToggleFavorite,
  onAddQuantityToCart,
  onOpenFullDetails,
}) => {
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const hasDiscount = Boolean(product.originalPrice && product.originalPrice > product.price);
  const discountPct =
    hasDiscount && product.originalPrice
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;
  const maxStock = product.stock !== undefined ? Math.max(0, product.stock) : 99;
  const remainingAddable = Math.max(0, maxStock - cartQuantity);
  const isOutOfStock = product.stock !== undefined && product.stock <= 0;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[140] bg-black/55 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
      >
        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#FFFBF2] border border-[#D4AF37]/35 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-[#2E1E16]"
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-[#2E1E16] text-[#FFFBF2] flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-[#F5C451]">
              <Store className="w-3.5 h-3.5" />
              <span>{shopName || 'Rappani Store'}</span>
              <span>•</span>
              <span>{product.category || 'Collection'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(product.id)}
                  aria-label={isFavorite ? 'Remove from Wishlist' : 'Save to Wishlist'}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isFavorite ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-white' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product card"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
            <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
              <div className="relative w-40 h-40 sm:w-36 sm:h-36 bg-[#F3E9D8] rounded-2xl border border-[#D4AF37]/30 p-3 flex items-center justify-center shrink-0">
                {discountPct > 0 && (
                  <span className="absolute top-2 left-2 bg-[#2E1E16] text-[#F5C451] text-[10px] font-black px-2 py-0.5 rounded-full">
                    -{discountPct}% OFF
                  </span>
                )}
                <img
                  src={
                    getOptimizedImageUrl(product.image, 450) ||
                    'https://placehold.co/300x300?text=No+Image'
                  }
                  alt={product.name}
                  className="w-full h-full object-contain mix-blend-multiply"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                <h3 className="text-lg sm:text-xl font-black leading-snug text-[#2E1E16]">
                  {product.name}
                </h3>

                {/* Price & Discount Display */}
                <div className="flex items-baseline justify-center sm:justify-start gap-2.5 flex-wrap tabular-nums">
                  <span className="text-2xl font-black text-[#2E1E16]">₹{product.price}</span>
                  {hasDiscount && product.originalPrice && (
                    <span className="text-sm text-[#6D4C3D]/70 line-through font-semibold">
                      ₹{product.originalPrice}
                    </span>
                  )}
                  {discountPct > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                      <Tag className="w-3 h-3" />
                      Save {discountPct}%
                    </span>
                  )}
                </div>

                {/* Stock Status */}
                <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-bold">
                  {isOutOfStock ? (
                    <span className="text-rose-700 bg-rose-100 px-2.5 py-0.5 rounded-full">
                      Out of Stock
                    </span>
                  ) : (
                    <span className="text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {product.stock !== undefined ? `${product.stock} in Stock` : 'In Stock'}
                    </span>
                  )}
                  {cartQuantity > 0 && (
                    <span className="text-[#6D4C3D] bg-[#F3E9D8] px-2.5 py-0.5 rounded-full">
                      {cartQuantity} in Bag
                    </span>
                  )}
                </div>
              </div>
            </div>

            {product.description && (
              <p className="text-xs sm:text-sm text-[#6D4C3D] leading-relaxed bg-white/80 p-3.5 rounded-2xl border border-[#D4AF37]/20">
                {product.description}
              </p>
            )}

            {closedReason && (
              <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-2xl text-xs font-semibold">
                <Clock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{closedReason}</span>
              </div>
            )}

            {/* Quantity & Add to Cart */}
            <div className="flex items-center gap-3 pt-1">
              <div className="flex items-center bg-[#F3E9D8] border border-[#D4AF37]/40 rounded-2xl h-12 px-1.5">
                <button
                  type="button"
                  disabled={isOutOfStock || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-8 h-8 rounded-xl bg-white text-[#2E1E16] flex items-center justify-center shadow-sm disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-9 text-center font-black text-sm tabular-nums">{quantity}</span>
                <button
                  type="button"
                  disabled={isOutOfStock || quantity >= Math.max(1, remainingAddable)}
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, remainingAddable), q + 1))}
                  aria-label="Increase quantity"
                  className="w-8 h-8 rounded-xl bg-white text-[#2E1E16] flex items-center justify-center shadow-sm disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={isOutOfStock || Boolean(closedReason) || remainingAddable <= 0}
                onClick={() => {
                  const ok = onAddQuantityToCart(product, quantity);
                  if (ok) onClose();
                }}
                className="flex-1 h-12 rounded-2xl font-extrabold text-sm bg-[#2E1E16] hover:bg-[#3f291e] text-[#F5C451] disabled:bg-neutral-200 disabled:text-neutral-500 flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {isOutOfStock
                    ? 'Out of Stock'
                    : closedReason
                    ? 'Closed Now'
                    : `Add to Bag • ₹${Math.round(product.price * quantity)}`}
                </span>
              </button>
            </div>

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullDetails(product);
                }}
                className="text-xs font-bold text-[#6D4C3D] hover:text-[#2E1E16] underline underline-offset-4 cursor-pointer"
              >
                View Full Product Details &amp; Reviews
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
