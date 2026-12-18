import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem } from '../../App';

interface BagDrawer3DProps {
  open: boolean;
  cart: CartItem[];
  subtotal: number;
  deliveryFee: number;
  freeDeliveryMinOrder: number;
  configuredDeliveryCharge: number;
  totalAmount: number;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onClose: () => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onProceedToCheckout: () => void;
}

export const BagDrawer3D: React.FC<BagDrawer3DProps> = ({
  open,
  cart,
  subtotal,
  deliveryFee,
  freeDeliveryMinOrder,
  configuredDeliveryCharge,
  totalAmount,
  getOptimizedImageUrl,
  onClose,
  onUpdateQuantity,
  onProceedToCheckout,
}) => {
  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const qualifiesFree = freeDeliveryMinOrder > 0 && subtotal >= freeDeliveryMinOrder;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[145] flex justify-end bg-black/50 backdrop-blur-sm" onClick={onClose}>
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            aria-label="Your Shopping Bag"
            className="w-full max-w-md h-full bg-[#FFFBF2] text-[#2E1E16] shadow-2xl border-l border-[#D4AF37]/30 flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-[#2E1E16] text-[#FFFBF2] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 text-[#F5C451] flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-base">Your Shopping Bag</h2>
                  <p className="text-[11px] text-[#E6D6BC]">
                    {totalCount} {totalCount === 1 ? 'item' : 'items'} • Synced with Checkout
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close bag"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Cart Items List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <div className="w-16 h-16 rounded-full bg-[#F3E9D8] text-[#D4AF37] flex items-center justify-center">
                    <ShoppingBag className="w-8 h-8" />
                  </div>
                  <h3 className="font-extrabold text-base text-[#2E1E16]">Your Bag is Empty</h3>
                  <p className="text-xs text-[#6D4C3D] max-w-xs">
                    Tap any glowing shelf product inside the 3D showroom to inspect it and add to your bag.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 rounded-full bg-[#2E1E16] text-[#F5C451] text-xs font-bold cursor-pointer"
                  >
                    Continue Exploring 3D
                  </button>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.product.id}
                    className="bg-white rounded-2xl p-3 border border-[#D4AF37]/25 shadow-sm flex items-center gap-3"
                  >
                    <div className="w-16 h-16 rounded-xl bg-[#F7F1E5] p-1.5 flex items-center justify-center shrink-0">
                      <img
                        src={
                          getOptimizedImageUrl(item.product.image, 160) ||
                          'https://placehold.co/120x120?text=Item'
                        }
                        alt={item.product.name}
                        className="w-full h-full object-contain mix-blend-multiply"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-xs sm:text-sm text-[#2E1E16] truncate">
                        {item.product.name}
                      </h4>
                      <p className="text-[11px] text-[#6D4C3D] font-semibold mt-0.5 tabular-nums">
                        ₹{item.product.price} × {item.quantity} ={' '}
                        <span className="text-[#2E1E16] font-extrabold">
                          ₹{Math.round(item.product.price * item.quantity)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex items-center bg-[#F3E9D8] rounded-xl px-1 h-8">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.product.id, item.quantity - 1)}
                          aria-label="Decrease"
                          className="w-6 h-full flex items-center justify-center text-[#2E1E16] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-1.5 text-xs font-black tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                          aria-label="Increase"
                          className="w-6 h-full flex items-center justify-center text-[#2E1E16] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.product.id, 0)}
                        aria-label="Remove item"
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Totals & Checkout */}
            {cart.length > 0 && (
              <div className="p-5 bg-white border-t border-[#D4AF37]/25 space-y-3">
                {configuredDeliveryCharge > 0 && freeDeliveryMinOrder > 0 && (
                  <div
                    className={`text-xs font-semibold px-3 py-2 rounded-xl ${
                      qualifiesFree
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {qualifiesFree
                      ? `🎉 Free Delivery applied on orders ₹${freeDeliveryMinOrder}+`
                      : `Add ₹${freeDeliveryMinOrder - subtotal} more for FREE Delivery`}
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#6D4C3D]">
                    <span>Subtotal</span>
                    <span className="font-bold text-[#2E1E16] tabular-nums">₹{subtotal}</span>
                  </div>
                  <div className="flex justify-between text-[#6D4C3D]">
                    <span>Est. Home Delivery</span>
                    <span className="font-bold text-[#2E1E16] tabular-nums">
                      {deliveryFee === 0 ? 'Free' : `₹${deliveryFee}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-black text-[#2E1E16] pt-2 border-t border-[#F3E9D8]">
                    <span>Total Amount</span>
                    <span className="tabular-nums">₹{totalAmount}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="py-3 rounded-2xl border border-[#2E1E16]/20 text-[#2E1E16] text-xs font-bold hover:bg-[#F7F1E5] cursor-pointer"
                  >
                    Continue Shopping
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onProceedToCheckout();
                    }}
                    className="py-3 rounded-2xl bg-[#2E1E16] hover:bg-[#3f291e] text-[#F5C451] text-xs font-black flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                  >
                    <span>Checkout</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
