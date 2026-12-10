import React from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Gift,
  LayoutGrid,
  MessageCircle,
  Package,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  TrendingUp,
  Truck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Product } from '../App';

interface StorefrontHeroProps {
  t: any;
  slideProducts: Product[];
  currentSlide: number;
  setCurrentSlide: React.Dispatch<React.SetStateAction<number>>;
  setIsSliderPaused: (paused: boolean) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onOpenProductDetails: (product: Product) => void;
  onExploreProducts: () => void;
  onExploreShops: () => void;
  onOpenCategories: () => void;
  onOpenOffers: () => void;
  whatsappPhone: string;
  shopsCount: number;
  productsCount: number;
  categoriesCount: number;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  isLoading?: boolean;
  storeStatus?: {
    isOpen: boolean;
    openingTime: string;
    closingTime: string;
  };
}

export const StorefrontHero: React.FC<StorefrontHeroProps> = ({
  t,
  slideProducts,
  currentSlide,
  setCurrentSlide,
  setIsSliderPaused,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onOpenProductDetails,
  onExploreProducts,
  onExploreShops,
  onOpenCategories,
  onOpenOffers,
  whatsappPhone,
  shopsCount,
  productsCount,
  categoriesCount,
  getOptimizedImageUrl,
  isLoading = false,
  storeStatus,
}) => {
  const safeSlideIndex = slideProducts.length > 0 ? currentSlide % slideProducts.length : 0;
  const cleanPhone = (whatsappPhone || '918189940301').replace(/\D/g, '');

  return (
    <section className="space-y-4">
      <div className="relative rounded-[2rem] overflow-hidden bg-gradient-to-br from-[#0B1120] via-[#131D36] to-[#1A2744] text-white shadow-[0_24px_60px_rgba(11,17,32,0.16)] border border-white/10">
        {/* Subtle Architectural Glows */}
        <div className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-gold-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-blue-500/15 blur-3xl" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 p-5 sm:p-8 lg:p-10 items-center">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/15 backdrop-blur-md text-[11px] font-semibold tracking-wide text-gold-200">
                <Sparkles className="w-3.5 h-3.5 text-gold-400 shrink-0" />
                <span>Rappani Store • Melapalayam Flagship Marketplace</span>
              </div>
              {storeStatus && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md text-[11px] font-bold border ${
                    storeStatus.isOpen
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                      : 'bg-rose-500/25 text-rose-100 border-rose-400/40'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${storeStatus.isOpen ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                  <span>
                    {storeStatus.isOpen ? 'Open Now' : 'Closed Now'} • {storeStatus.openingTime} – {storeStatus.closingTime}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white leading-[1.08] tracking-tight">
                {t.heroTitle1}{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-gold-200 via-gold-400 to-amber-300">
                  {t.heroTitle2}
                </span>{' '}
                {t.heroTitle3}{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-gold-200 via-gold-400 to-amber-300">
                  {t.heroTitle4}
                </span>{' '}
                {t.heroTitle5}
              </h2>
              <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
                {t.heroDesc}
              </p>
            </div>

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onExploreProducts}
                className="bg-gradient-to-r from-gold-400 via-gold-500 to-amber-500 hover:brightness-105 text-primary font-extrabold text-sm px-6 py-3.5 rounded-full shadow-[0_12px_30px_rgba(201,162,39,0.35)] transition-all active:scale-95 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{t.shopNow}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onExploreShops}
                className="bg-white/10 hover:bg-white/15 text-white border border-white/20 backdrop-blur-md font-semibold text-sm px-5 py-3.5 rounded-full transition-all active:scale-95 inline-flex items-center gap-2 cursor-pointer"
              >
                <Store className="w-4 h-4 text-gold-400" />
                <span>Explore Shops</span>
              </button>

              <a
                href={`https://wa.me/${cleanPhone}`}
                target="_blank"
                rel="noreferrer"
                className="bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/25 font-semibold text-sm px-5 py-3.5 rounded-full transition-all inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                <span>WhatsApp</span>
              </a>
            </div>

            {/* Verified Live Store Metrics */}
            <div className="grid grid-cols-3 gap-3 pt-2 max-w-md border-t border-white/10">
              <div>
                <div className="text-lg sm:text-xl font-black text-white tabular-nums">
                  {shopsCount || 4}
                </div>
                <div className="text-[11px] text-slate-400 font-medium">Signature Shops</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-white tabular-nums">
                  {categoriesCount}
                </div>
                <div className="text-[11px] text-slate-400 font-medium">Categories</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-gold-300 tabular-nums">
                  {productsCount}+
                </div>
                <div className="text-[11px] text-slate-400 font-medium">Live Products</div>
              </div>
            </div>
          </div>

          {/* Right Spotlight Carousel Column */}
          <div className="lg:col-span-5">
            {isLoading && slideProducts.length === 0 ? (
              <div className="bg-white/10 border border-white/15 rounded-3xl p-5 h-72 flex flex-col justify-between">
                <div className="h-44 rounded-2xl bg-white/10 animate-pulse" />
                <div className="h-4 w-2/3 rounded-full bg-white/10 animate-pulse" />
                <div className="h-6 w-1/3 rounded-full bg-white/10 animate-pulse" />
              </div>
            ) : slideProducts.length > 0 ? (
              <div
                className="relative bg-white rounded-3xl p-4 sm:p-5 text-primary shadow-2xl border border-white/20 overflow-hidden"
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                onMouseEnter={() => setIsSliderPaused(true)}
                onMouseLeave={() => setIsSliderPaused(false)}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest bg-gold-100 text-gold-900 px-2.5 py-1 rounded-full">
                    <Sparkles className="w-3 h-3 text-gold-600" />
                    Spotlight Pick
                  </span>
                  {slideProducts.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Previous spotlight item"
                        onClick={() =>
                          setCurrentSlide((prev) =>
                            prev === 0 ? slideProducts.length - 1 : prev - 1
                          )
                        }
                        className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-primary transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next spotlight item"
                        onClick={() =>
                          setCurrentSlide((prev) => (prev + 1) % slideProducts.length)
                        }
                        className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-primary transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-hidden">
                  <div
                    className="flex transition-transform duration-500 ease-out"
                    style={{ transform: `translateX(-${safeSlideIndex * 100}%)` }}
                  >
                    {slideProducts.map((product, idx) => {
                      const hasDiscount = Boolean(
                        product.originalPrice && product.originalPrice > product.price
                      );
                      const offPct =
                        hasDiscount && product.originalPrice
                          ? Math.round(
                              ((product.originalPrice - product.price) / product.originalPrice) * 100
                            )
                          : 0;
                      return (
                        <div
                          key={product.id || idx}
                          onClick={() => onOpenProductDetails(product)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenProductDetails(product);
                            }
                          }}
                          className="w-full shrink-0 cursor-pointer group"
                        >
                          <div className="h-44 sm:h-52 w-full bg-[#F7F7F5] rounded-2xl p-4 flex items-center justify-center relative overflow-hidden mb-3">
                            {offPct > 0 && (
                              <span className="absolute top-2.5 left-2.5 bg-primary text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                                {offPct}% OFF
                              </span>
                            )}
                            <img
                              src={
                                getOptimizedImageUrl(product.image, 700) ||
                                'https://placehold.co/500x500?text=Rappani'
                              }
                              alt={product.name}
                              fetchPriority={idx === 0 ? 'high' : 'auto'}
                              className="w-full h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-500"
                            />
                          </div>
                          <div className="flex items-end justify-between gap-3">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                                {product.category}
                              </span>
                              <h3 className="font-bold text-sm sm:text-base text-primary line-clamp-1 group-hover:text-gold-600 transition-colors">
                                {product.name}
                              </h3>
                              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                                <span className="text-lg font-black text-primary">
                                  ₹{product.price}
                                </span>
                                {hasDiscount && product.originalPrice && (
                                  <span className="text-xs text-neutral-400 line-through">
                                    ₹{product.originalPrice}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 bg-primary text-white text-xs font-bold px-3.5 py-2 rounded-full shrink-0 group-hover:bg-gold-500 group-hover:text-primary transition-colors">
                              View
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {slideProducts.length > 1 && (
                  <div className="flex items-center justify-center gap-1.5 mt-3 pt-2 border-t border-slate-100">
                    {slideProducts.map((_, idx) => (
                      <button
                        type="button"
                        key={idx}
                        aria-label={`Spotlight slide ${idx + 1}`}
                        onClick={() => setCurrentSlide(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          safeSlideIndex === idx ? 'w-6 bg-primary' : 'w-2 bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Store Value Guarantees & Promotional Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={onOpenCategories}
          className="bg-white hover:border-gold-500/40 border border-slate-900/[0.06] rounded-2xl p-3.5 flex items-center gap-3 text-left shadow-sm transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-gold-600 flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-primary truncate">Smart Categories</div>
            <div className="text-[11px] text-neutral-500 truncate">Browse {categoriesCount} aisles</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenOffers}
          className="bg-white hover:border-gold-500/40 border border-slate-900/[0.06] rounded-2xl p-3.5 flex items-center gap-3 text-left shadow-sm transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-primary truncate">Limited Deals</div>
            <div className="text-[11px] text-neutral-500 truncate">Promo coupons & offers</div>
          </div>
        </button>

        <div className="bg-white border border-slate-900/[0.06] rounded-2xl p-3.5 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-secondary flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-primary truncate">Tirunelveli Delivery</div>
            <div className="text-[11px] text-neutral-500 truncate">Orders delivered across Tirunelveli</div>
          </div>
        </div>

        <div className="bg-white border border-slate-900/[0.06] rounded-2xl p-3.5 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-primary truncate">Trusted Quality</div>
            <div className="text-[11px] text-neutral-500 truncate">Razorpay & Shop Pickup</div>
          </div>
        </div>
      </div>
    </section>
  );
};

interface CategoryStripProps {
  categories: any[];
  products: Product[];
  getCategoryName: (name: string) => string;
  productMatchesCategory: (product: Product, cat: any) => boolean;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onSelectCategory: (catName: string) => void;
  onOpenAllCategories: () => void;
}

export const CategoryStrip: React.FC<CategoryStripProps> = ({
  categories,
  products,
  getCategoryName,
  productMatchesCategory,
  getOptimizedImageUrl,
  onSelectCategory,
  onOpenAllCategories,
}) => {
  if (categories.length === 0) return null;

  return (
    <section aria-label="Categories Navigation" className="space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold-600 block">
            Curated Aisles
          </span>
          <h2 className="text-lg sm:text-2xl font-extrabold text-primary tracking-tight">
            Shop by Category
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenAllCategories}
          className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-gold-600 bg-white px-4 py-2 rounded-full border border-slate-200 shadow-sm transition-colors cursor-pointer shrink-0"
        >
          All Categories
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 -mx-1 px-1 snap-x">
        {categories.map((cat, idx) => {
          const count = products.filter((p) => productMatchesCategory(p, cat)).length;
          return (
            <button
              type="button"
              key={cat.id || cat.name || idx}
              onClick={() => onSelectCategory(cat.name)}
              className="snap-start shrink-0 w-28 sm:w-32 bg-white hover:border-gold-500/50 border border-slate-900/[0.07] rounded-2xl p-3 flex flex-col items-center text-center shadow-[0_2px_12px_rgba(11,17,32,0.03)] hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer group"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#F7F7F5] border border-slate-100 flex items-center justify-center overflow-hidden mb-2.5 group-hover:scale-105 transition-transform">
                {cat.image ? (
                  <img
                    src={getOptimizedImageUrl(cat.image, 240)}
                    alt={getCategoryName(cat.name)}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : cat.icon ? (
                  <span className="text-2xl leading-none select-none">{cat.icon}</span>
                ) : (
                  <Tag className="w-6 h-6 text-gold-600" />
                )}
              </div>
              <span className="text-xs font-bold text-primary line-clamp-2 min-h-[2rem] flex items-center justify-center leading-tight group-hover:text-gold-600 transition-colors">
                {getCategoryName(cat.name)}
              </span>
              <span className="mt-1 text-[10px] font-semibold text-neutral-400">
                {count} {count === 1 ? 'item' : 'items'}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

interface LimitedTimeShowcaseProps {
  activeOffers: any[];
  getPromoCountdown: (expiryTime?: string | Date | null) => string;
  onUsePromoCoupon: (coupon: any) => void;
  onOpenAllOffers: () => void;
  whatsappPhone: string;
}

export const LimitedTimeShowcase: React.FC<LimitedTimeShowcaseProps> = ({
  activeOffers,
  getPromoCountdown,
  onUsePromoCoupon,
  onOpenAllOffers,
  whatsappPhone,
}) => {
  const cleanPhone = (whatsappPhone || '918189940301').replace(/\D/g, '');
  const primaryOffer = activeOffers[0];

  if (!primaryOffer) {
    return (
      <section className="rounded-3xl bg-gradient-to-r from-[#0B1120] via-[#131D36] to-[#0B1120] text-white p-5 sm:p-7 border border-white/10 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest bg-gold-500/15 border border-gold-400/30 text-gold-300 px-3 py-1 rounded-full">
            <Gift className="w-3.5 h-3.5" />
            Rappani Deals & Concierge
          </div>
          <h3 className="text-xl sm:text-2xl font-extrabold text-white">
            Need Bulk Stationery, Gift Hampers, or Custom Orders?
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Check upcoming limited-time flash coupons or message Rappani Store directly on WhatsApp for instant availability and local delivery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenAllOffers}
            className="bg-white text-primary hover:bg-gold-100 font-bold text-xs sm:text-sm px-5 py-3 rounded-full transition-colors cursor-pointer inline-flex items-center gap-2"
          >
            <Tag className="w-4 h-4 text-gold-600" />
            View Offers
          </button>
          <a
            href={`https://wa.me/${cleanPhone}`}
            target="_blank"
            rel="noreferrer"
            className="bg-emerald-500 hover:bg-emerald-400 text-primary font-extrabold text-xs sm:text-sm px-5 py-3 rounded-full transition-colors inline-flex items-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            Chat on WhatsApp
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="relative rounded-3xl bg-gradient-to-br from-[#0B1120] via-[#17213E] to-[#23190B] text-white p-5 sm:p-8 border border-gold-500/30 shadow-2xl overflow-hidden">
      <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-gold-500/20 blur-3xl" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest bg-rose-500 text-white px-3 py-1 rounded-full shadow-sm">
              <Flame className="w-3.5 h-3.5" />
              Limited-Time Offer
            </span>
            {primaryOffer.discountPercent && (
              <span className="inline-flex items-center text-[11px] font-bold bg-gold-500/20 text-gold-300 border border-gold-400/30 px-3 py-1 rounded-full">
                Flat {primaryOffer.discountPercent}% OFF
              </span>
            )}
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-white leading-tight">
            {primaryOffer.offerTitle || 'Exclusive Savings Across Rappani Store'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {primaryOffer.offerDescription ||
              'Apply this code during checkout for instant savings on stationary, fancy items, toys & snacks.'}
          </p>
        </div>

        <div className="bg-white/[0.07] backdrop-blur-xl border border-white/15 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-4 shrink-0">
          <div className="space-y-1 text-left">
            <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">
              Promo Code
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(primaryOffer.code);
                  toast.success(`Coupon ${primaryOffer.code} copied!`);
                } catch {}
              }}
              className="font-mono text-xl font-black text-gold-300 tracking-wider hover:text-gold-200 cursor-pointer"
              title="Tap to copy code"
            >
              {primaryOffer.code}
            </button>
            <div className="flex items-center gap-1.5 text-xs text-amber-200 font-mono tabular-nums pt-0.5">
              <Clock className="w-3.5 h-3.5 text-gold-400 shrink-0" />
              <span>Ends in {getPromoCountdown(primaryOffer.expiryTime)}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onUsePromoCoupon(primaryOffer)}
              className="bg-gradient-to-r from-gold-400 to-gold-500 hover:brightness-105 text-primary font-extrabold text-xs sm:text-sm px-6 py-3 rounded-full shadow-lg transition-all active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Claim & Apply Code
            </button>
            {activeOffers.length > 1 && (
              <button
                type="button"
                onClick={onOpenAllOffers}
                className="text-[11px] font-semibold text-gold-300 hover:text-white underline underline-offset-4 cursor-pointer"
              >
                See all {activeOffers.length} active offers
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

interface CuratedProductStripProps {
  title: string;
  eyebrow: string;
  products: Product[];
  renderCard: (product: Product) => React.ReactNode;
  icon?: 'trending' | 'sparkles' | 'package';
  onViewAll?: () => void;
}

export const CuratedProductStrip: React.FC<CuratedProductStripProps> = ({
  title,
  eyebrow,
  products,
  renderCard,
  icon = 'sparkles',
  onViewAll,
}) => {
  if (products.length === 0) return null;

  const IconComp = icon === 'trending' ? TrendingUp : icon === 'package' ? Package : Sparkles;

  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-gold-600 mb-0.5">
            <IconComp className="w-3.5 h-3.5" />
            {eyebrow}
          </span>
          <h2 className="text-lg sm:text-2xl font-extrabold text-primary tracking-tight">
            {title}
          </h2>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-gold-600 bg-white px-4 py-2 rounded-full border border-slate-200 shadow-sm transition-colors cursor-pointer shrink-0"
          >
            View All
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {products.map(renderCard)}
      </div>
    </section>
  );
};
