import React from 'react';
import {
  ArrowRight,
  Clock,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Sparkles,
  Store,
} from 'lucide-react';
import type { Product } from '../App';
import { evaluateShopOpenStatus } from '../utils/shopTiming';

interface ShopAccent {
  badge: string;
  gradient: string;
  borderHover: string;
  pillText: string;
  tagline: string;
}

const getShopAccent = (shop: any): ShopAccent => {
  const key = `${shop?.name || ''} ${shop?.shopCategory || ''} ${shop?.id || ''}`.toLowerCase();
  if (key.includes('fancy')) {
    return {
      badge: 'Luxury Fancy & Gifts',
      gradient: 'from-rose-950 via-slate-900 to-amber-950',
      borderHover: 'hover:border-rose-300/70',
      pillText: 'bg-rose-50 text-rose-700 border-rose-200/70',
      tagline: 'Curated accessories, gifts & lifestyle pieces',
    };
  }
  if (key.includes('station')) {
    return {
      badge: 'Academic & Office Desk',
      gradient: 'from-slate-950 via-blue-950 to-indigo-950',
      borderHover: 'hover:border-blue-300/70',
      pillText: 'bg-blue-50 text-blue-700 border-blue-200/70',
      tagline: 'Premium pens, art supplies & workspace essentials',
    };
  }
  if (key.includes('toy')) {
    return {
      badge: 'Play & Imagination',
      gradient: 'from-slate-950 via-amber-950 to-orange-950',
      borderHover: 'hover:border-amber-300/70',
      pillText: 'bg-amber-50 text-amber-800 border-amber-200/70',
      tagline: 'Creative games, plushies & kids favorites',
    };
  }
  if (key.includes('snack')) {
    return {
      badge: 'Artisanal Treats & Bites',
      gradient: 'from-slate-950 via-emerald-950 to-teal-950',
      borderHover: 'hover:border-emerald-300/70',
      pillText: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      tagline: 'Fresh snacks, chocolates & quick refreshments',
    };
  }
  return {
    badge: shop?.shopCategory || 'Signature Storefront',
    gradient: 'from-primary via-primary-light to-slate-900',
    borderHover: 'hover:border-gold-500/50',
    pillText: 'bg-gold-100 text-gold-900 border-gold-200',
    tagline: 'Signature curated collection from Rappani Store',
  };
};

interface ShopCardsSectionProps {
  shops: any[];
  products: Product[];
  isLoading?: boolean;
  now?: number;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  onSelectShop: (shopId: string) => void;
  title?: string;
  subtitle?: string;
  onViewAllShops?: () => void;
}

export const ShopCardsSection: React.FC<ShopCardsSectionProps> = ({
  shops,
  products,
  isLoading = false,
  now,
  getOptimizedImageUrl,
  onSelectShop,
  title = 'Our Signature Boutiques',
  subtitle = 'Explore specialized storefronts inside Rappani Store — click any shop to browse its dedicated catalog.',
  onViewAllShops,
}) => {
  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-600 mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            Multi-Store Experience
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-primary tracking-tight">
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 mt-0.5 max-w-2xl">
            {subtitle}
          </p>
        </div>
        {onViewAllShops && shops.length > 0 && (
          <button
            type="button"
            onClick={onViewAllShops}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-gold-600 bg-white px-4 py-2 rounded-full border border-slate-200 shadow-sm transition-colors cursor-pointer shrink-0"
          >
            All Shops ({shops.length})
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isLoading && shops.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white rounded-3xl border border-slate-900/[0.06] overflow-hidden p-3 space-y-3">
              <div className="h-36 rounded-2xl skeleton-shimmer" />
              <div className="h-4 w-2/3 rounded-full skeleton-shimmer" />
              <div className="h-3 w-full rounded-full skeleton-shimmer" />
              <div className="h-9 w-full rounded-xl skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : shops.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/70 p-8 text-center text-neutral-500 text-sm">
          No shops available at the moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {shops.map((shop, idx) => {
            const accent = getShopAccent(shop);
            const productCount = products.filter((p) => p.shopId === shop.id).length;
            const shopOpenInfo = evaluateShopOpenStatus(shop, now ? new Date(now) : new Date());
            const isClosed = !shopOpenInfo.isOpen;
            const summary = shop.about || shop.shortDescription || shop.description || accent.tagline;

            return (
              <div
                key={shop.id || idx}
                role="button"
                tabIndex={0}
                onClick={() => onSelectShop(shop.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectShop(shop.id);
                  }
                }}
                className={`group bg-white rounded-3xl border border-slate-900/[0.07] shadow-[0_2px_18px_rgba(11,17,32,0.03)] hover:shadow-[0_20px_44px_rgba(11,17,32,0.09)] ${accent.borderHover} hover:-translate-y-1 transition-all duration-300 overflow-hidden flex flex-col cursor-pointer`}
              >
                {/* Visual Cover Banner */}
                <div className={`h-36 sm:h-40 w-full relative overflow-hidden bg-gradient-to-br ${accent.gradient}`}>
                  {shop.banner ? (
                    <img
                      src={getOptimizedImageUrl(shop.banner, 700)}
                      alt={shop.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out opacity-90"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center opacity-20">
                      <Store className="w-16 h-16 text-white" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                  {/* Open/Closed Pill */}
                  <div className="absolute top-3 right-3">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full backdrop-blur-md border ${
                        isClosed
                          ? 'bg-rose-950/75 text-rose-200 border-rose-400/30'
                          : 'bg-emerald-950/75 text-emerald-200 border-emerald-400/30'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isClosed ? 'bg-rose-400' : 'bg-emerald-400'}`} />
                      {isClosed ? 'Closed Now' : 'Open Now'}
                    </span>
                  </div>

                  {/* Logo + Shop Title */}
                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-white p-1.5 shadow-lg shrink-0 flex items-center justify-center overflow-hidden">
                      {shop.logo ? (
                        <img
                          src={getOptimizedImageUrl(shop.logo, 200)}
                          alt={shop.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Store className="w-6 h-6 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block text-[9px] font-bold uppercase tracking-wider text-gold-300">
                        {accent.badge}
                      </span>
                      <h3 className="font-extrabold text-white text-base sm:text-lg leading-tight truncate drop-shadow-sm">
                        {shop.name}
                      </h3>
                    </div>
                  </div>
                </div>

                {/* Shop Metadata Body */}
                <div className="p-4 flex-1 flex flex-col">
                  <p className="text-xs text-neutral-500 leading-relaxed line-clamp-2 min-h-[2.25rem]">
                    {summary}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${accent.pillText}`}>
                      <Package className="w-3 h-3" />
                      {productCount} {productCount === 1 ? 'Product' : 'Products'}
                    </span>
                    {shopOpenInfo.openingTime && shopOpenInfo.closingTime && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-600">
                        <Clock className="w-3 h-3 text-gold-600" />
                        {shopOpenInfo.openingTime} – {shopOpenInfo.closingTime}
                      </span>
                    )}
                  </div>

                  <div className="mt-auto pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-[11px] text-neutral-500 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="truncate">{shop.location || shop.address || 'Melapalayam'}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-primary group-hover:text-gold-600 transition-colors shrink-0">
                      Enter Shop
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

interface ShopHeroBannerProps {
  shop: any;
  productCount: number;
  categoryCount: number;
  now?: number;
  getOptimizedImageUrl: (url: string, width?: number) => string;
  getInstagramUrl: (handleOrUrl: string) => string;
}

export const ShopHeroBanner: React.FC<ShopHeroBannerProps> = ({
  shop,
  productCount,
  categoryCount,
  now,
  getOptimizedImageUrl,
  getInstagramUrl,
}) => {
  const accent = getShopAccent(shop);
  const shopOpenInfo = evaluateShopOpenStatus(shop, now ? new Date(now) : new Date());
  const isClosed = !shopOpenInfo.isOpen;

  return (
    <section className="bg-white rounded-3xl shadow-[0_8px_32px_rgba(11,17,32,0.05)] border border-slate-900/[0.06] overflow-hidden">
      <div className={`h-44 sm:h-60 w-full relative bg-gradient-to-r ${accent.gradient}`}>
        {shop?.banner ? (
          <img
            src={getOptimizedImageUrl(shop.banner, 1400)}
            alt={shop?.name}
            className="w-full h-full object-cover opacity-90"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-20">
            <Store className="w-20 h-20 text-white" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

        <div className="absolute top-4 right-4 flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full backdrop-blur-md border ${
              isClosed
                ? 'bg-rose-950/75 text-rose-200 border-rose-400/30'
                : 'bg-emerald-950/75 text-emerald-200 border-emerald-400/30'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isClosed ? 'bg-rose-400' : 'bg-emerald-400'}`} />
            {isClosed ? 'Closed Now' : 'Open Now'}
          </span>
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 flex items-end justify-between gap-4 flex-wrap">
          <div className="flex items-end gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-2xl p-1.5 shadow-xl shrink-0 flex items-center justify-center overflow-hidden">
              {shop?.logo ? (
                <img
                  src={getOptimizedImageUrl(shop.logo, 240)}
                  alt={shop?.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Store className="w-8 h-8 text-primary" />
              )}
            </div>
            <div className="pb-0.5 min-w-0">
              <span className="inline-block text-[10px] font-bold uppercase tracking-[0.2em] text-gold-300">
                {accent.badge}
              </span>
              <h2 className="font-black text-2xl sm:text-3xl text-white drop-shadow-md truncate">
                {shop?.name}
              </h2>
              <p className="text-neutral-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 mt-1 flex-wrap">
                <MapPin className="w-3.5 h-3.5 text-gold-400 shrink-0" />
                <span>{shop?.location || shop?.address || 'Melapalayam, Tirunelveli'}</span>
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-2 text-center text-white">
              <div className="text-base font-black tabular-nums">{productCount}</div>
              <div className="text-[10px] uppercase tracking-wider text-neutral-300">Products</div>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-2 text-center text-white">
              <div className="text-base font-black tabular-nums">{categoryCount}</div>
              <div className="text-[10px] uppercase tracking-wider text-neutral-300">Categories</div>
            </div>
          </div>
        </div>
      </div>

      {/* About & Quick Contact Actions */}
      <div className="p-4 sm:p-6 bg-white space-y-4">
        {isClosed && (
          <div className="flex items-center gap-2.5 bg-rose-50 border border-rose-200 text-rose-800 px-4 py-2.5 rounded-2xl text-xs font-semibold">
            <Clock className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{shopOpenInfo.reason}</span>
          </div>
        )}
        {(shop?.about || shop?.address) && (
          <div className="space-y-1.5">
            {shop?.about && (
              <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-wrap">
                {shop.about}
              </p>
            )}
            {shop?.address && (
              <p className="text-xs text-neutral-500 flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-gold-600 shrink-0 mt-0.5" />
                <span>{shop.address}</span>
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          {shop?.phone && (
            <a
              href={`tel:${shop.phone}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-neutral-100 hover:bg-neutral-200 px-3.5 py-2 rounded-full transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-secondary" />
              Call Store
            </a>
          )}
          {shop?.whatsapp && (
            <a
              href={`https://wa.me/${String(shop.whatsapp).replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/70 px-3.5 py-2 rounded-full transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
              WhatsApp
            </a>
          )}
          {shop?.email && (
            <a
              href={`mailto:${shop.email}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-full transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-rose-500" />
              Email
            </a>
          )}
          {shop?.instagram && (
            <a
              href={getInstagramUrl(shop.instagram)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200/70 px-3.5 py-2 rounded-full transition-colors"
            >
              <Instagram className="w-3.5 h-3.5 text-pink-500" />
              Instagram
            </a>
          )}
          {shop?.latitude && shop?.longitude && (
            <a
              href={`https://maps.google.com/?q=${shop.latitude},${shop.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200/70 px-3.5 py-2 rounded-full transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-600" />
              Directions
            </a>
          )}
          {shop?.openingTime && shop?.closingTime && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 bg-neutral-100 px-3.5 py-2 rounded-full ml-auto">
              <Clock className="w-3.5 h-3.5 text-gold-600" />
              {shop.openingTime} – {shop.closingTime}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
