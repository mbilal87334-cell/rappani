import React from 'react';
import {
  Globe,
  Heart,
  Instagram,
  LayoutGrid,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface StorefrontFooterProps {
  t: any;
  lang: 'en' | 'ta';
  onToggleLanguage: () => void;
  shops: any[];
  categories: any[];
  getCategoryName: (name: string) => string;
  onSelectShop: (shopId: string) => void;
  onSelectCategory: (catName: string) => void;
  onOpenTab: (tab: 'home' | 'shops' | 'products' | 'cart' | 'favorites' | 'account') => void;
  onOpenModal: (modal: 'orders' | 'offers' | 'address') => void;
  whatsappPhone: string;
  adminEmail: string;
  getInstagramUrl: (handleOrUrl: string) => string;
}

export const StorefrontFooter: React.FC<StorefrontFooterProps> = ({
  t,
  lang,
  onToggleLanguage,
  shops,
  categories,
  getCategoryName,
  onSelectShop,
  onSelectCategory,
  onOpenTab,
  onOpenModal,
  whatsappPhone,
  adminEmail,
  getInstagramUrl,
}) => {
  const cleanPhone = (whatsappPhone || '918189940301').replace(/\D/g, '');
  const instagramHandle = 'mr_rappani';

  return (
    <footer className="mt-12 bg-[#0B1120] text-slate-300 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 text-primary font-black text-2xl italic flex items-center justify-center shadow-lg">
                R
              </div>
              <div>
                <div className="font-black text-xl tracking-wide text-white uppercase">
                  {t.storeName}
                </div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-gold-400 font-semibold flex items-center gap-1">
                  {t.tagline} <Sparkles className="w-3 h-3" />
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm">
              {t.contactDesc}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={`https://wa.me/${cleanPhone}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 px-3.5 py-2 rounded-full transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <a
                href={`tel:+${cleanPhone}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/10 text-white hover:bg-white/15 border border-white/15 px-3.5 py-2 rounded-full transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-gold-400" />
                {t.callUs}
              </a>
              <a
                href={getInstagramUrl(instagramHandle)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-pink-500/15 text-pink-300 hover:bg-pink-500/25 border border-pink-500/30 px-3.5 py-2 rounded-full transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
                @mr_rappani
              </a>
            </div>
          </div>

          {/* Shops Column */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.18em] text-white flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-gold-400" />
              Our Shops
            </h4>
            <ul className="space-y-2 text-xs">
              {shops.slice(0, 6).map((shop) => (
                <li key={shop.id}>
                  <button
                    type="button"
                    onClick={() => onSelectShop(shop.id)}
                    className="text-slate-400 hover:text-gold-300 transition-colors text-left cursor-pointer"
                  >
                    {shop.name}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => onOpenTab('shops')}
                  className="text-gold-400 hover:text-gold-300 font-semibold transition-colors cursor-pointer"
                >
                  All Shops →
                </button>
              </li>
            </ul>
          </div>

          {/* Categories Column */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.18em] text-white flex items-center gap-1.5">
              <LayoutGrid className="w-3.5 h-3.5 text-gold-400" />
              Top Categories
            </h4>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              {categories.slice(0, 8).map((cat) => (
                <button
                  type="button"
                  key={cat.id || cat.name}
                  onClick={() => onSelectCategory(cat.name)}
                  className="text-slate-400 hover:text-gold-300 transition-colors text-left truncate cursor-pointer"
                >
                  {getCategoryName(cat.name)}
                </button>
              ))}
            </div>
          </div>

          {/* Customer & Store Info Column */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.18em] text-white">
              Customer Access
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => onOpenModal('orders')}
                className="flex items-center gap-1.5 text-slate-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" />
                Track Orders
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('favorites')}
                className="flex items-center gap-1.5 text-slate-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                Wishlist
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('cart')}
                className="flex items-center gap-1.5 text-slate-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Your Cart
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('account')}
                className="flex items-center gap-1.5 text-slate-400 hover:text-gold-300 transition-colors cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                Account
              </button>
              <button
                type="button"
                onClick={onToggleLanguage}
                className="flex items-center gap-1.5 text-gold-300 hover:text-gold-200 font-semibold transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                {lang === 'en' ? 'தமிழ்' : 'English'}
              </button>
              <Link
                to="/admin"
                className="flex items-center gap-1.5 text-slate-400 hover:text-gold-300 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin
              </Link>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-1.5 text-xs text-slate-400">
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-gold-400 shrink-0 mt-0.5" />
                <span className="whitespace-pre-line">{t.addressDesc}</span>
              </div>
              {adminEmail && (
                <a
                  href={`mailto:${adminEmail}`}
                  className="flex items-center gap-2 hover:text-gold-300 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-gold-400 shrink-0" />
                  <span>{adminEmail}</span>
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-500">
          <p>© {new Date().getFullYear()} {t.rights}</p>
          <p className="text-slate-400">
            Melapalayam • Tirunelveli • Fast Local Pickup & Delivery
          </p>
        </div>
      </div>
    </footer>
  );
};
