import React, {  useState, useEffect, useRef, lazy, Suspense  } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { BrowserRouter, Routes, Route, Link, useNavigate, Navigate, useParams, useLocation } from 'react-router-dom';
import { Phone, ArrowLeft, Mail, Instagram, MessageCircle, MapPin, Map, Lock, LogOut, Plus, Edit, Trash2, Store, ShoppingBag, Menu, X, Camera, Aperture, Globe, Database, Search, ArrowUp, Package, LayoutGrid, ShoppingCart, Minus, Image, ShieldCheck, Gift, Sparkles, Sticker, Rocket, Coffee, Eye, Star, TrendingUp, CheckCircle2, Info , Home, Heart, User, ChevronRight, CreditCard, Briefcase, Ticket, Navigation, Smartphone, Clock, Tag } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
const AdminApp = lazy(() => import('./admin/AdminApp'));
import LocationMap from './LocationMap';
import AddressManager from './AddressManager';
import QRCode from 'react-qr-code';
import Fuse from 'fuse.js';


interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', color: 'red', background: '#ffe6e6', height: '100vh', width: '100vw' }}>
          <h2>React App Crashed!</h2>
          <pre>{this.state.error?.toString()}</pre>
          <pre>{this.state.error?.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}


// --- Types ---
export interface Product {
  id: string;
  _id?: string;
  name: string;
  category: string;
  brand?: string;
  sku?: string;
  description?: string;
  specifications?: any;
  variants?: any[];
  price: number;
  originalPrice?: number;
  deliveryCharge?: number;
  stock?: number;
  image: string;
  images?: string[];
  videoUrl?: string;
  isFeatured?: boolean;
  isVisible?: boolean;
  reviews?: Review[];
  shopId?: string;
}

interface Review {
  rating: number;
  review: string;
  customerName: string;
  createdAt: string;
}

interface CartItem {
  product: Product;
  quantity: number;
}

interface Setting {
  key: string;
  value: string;
}

export interface ShippingAddress {
  fullName?: string;
  houseNo?: string;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
  addressText?: string;
  lat?: number;
  lng?: number;
  mapsLink?: string;
  [key: string]: any;
}

export interface Order {
  id: string;
  _id?: string;
  customerName: string;
  customerPhone: string;
  items: CartItem[];
  totalAmount: number;
  paymentMethod: string;
  deliveryMethod?: 'home' | 'pickup' | string;
  utrNumber?: string;
  trackingStatus?: string;
  status: string;
  createdAt: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  paymentStatus?: string;
  shippingAddress?: string | ShippingAddress | any;
}

declare global {
  interface Window {
    Razorpay: any;
  }
}

// --- API Service ---
export const API_BASE = '/api';

export const getInstagramUrl = (handleOrUrl: string) => {
  if (!handleOrUrl) return '';
  if (handleOrUrl.startsWith('http://') || handleOrUrl.startsWith('https://')) return handleOrUrl;
  return `https://instagram.com/${handleOrUrl.replace('@', '')}`;
};

export const getInstagramDisplay = (handleOrUrl: string) => {
  if (!handleOrUrl) return '';
  if (handleOrUrl.startsWith('http://') || handleOrUrl.startsWith('https://')) {
    try {
      const url = new URL(handleOrUrl);
      const path = url.pathname.split('/').filter(Boolean)[0];
      return path ? `@${path}` : handleOrUrl;
    } catch {
      return handleOrUrl;
    }
  }
  return handleOrUrl.startsWith('@') ? handleOrUrl : `@${handleOrUrl}`;
};


const getPremiumImageUrl = (url: string) => {
  if (!url) return url;
  if (url.includes('res.cloudinary.com')) {
    let transformedUrl = url;
    // Add quality auto, format auto, and subtle sharpening for that 'premium' look
    if (!url.includes('q_auto')) {
      transformedUrl = transformedUrl.replace('/image/upload/', '/image/upload/q_auto,f_auto,e_sharpen:50/');
    }
    return transformedUrl;
  }
  return url;
};

async function fetchSettings() {
  const res = await fetch(`${API_BASE}/settings`);
  if (!res.ok) throw new Error("Failed to fetch settings");
  return res.json();
}

export async function fetchWithAuth(url: string, options: RequestInit = {}) {
  const token = localStorage.getItem('adminToken');
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 || res.status === 403) {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('rappani_admin_auth');
    if (window.location.pathname.startsWith('/admin') && window.location.pathname !== '/admin/login') {
      window.location.href = '/admin/login';
    }
  }
  return res;
}

export async function updateSetting(key: string, value: string) {
  const res = await fetchWithAuth(`${API_BASE}/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, value }),
  });
  if (!res.ok) throw new Error("Failed to update setting");
  return res.json();
}

async function fetchProducts(page = 1, limit = 50) {
  const res = await fetch(`${API_BASE}/products?page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error("Failed to fetch products");
  return res.json();
}

async function fetchAllAdminProducts() {
  const token = localStorage.getItem('adminToken');
  const res = await fetch(`${API_BASE}/products/all`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (res.status === 401 || res.status === 403) {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('rappani_admin_auth');
    if (window.location.pathname.startsWith('/admin') && window.location.pathname !== '/admin/login') {
      window.location.href = '/admin/login';
    }
    throw new Error("Auth failed");
  }
  if (!res.ok) throw new Error("Failed to fetch all admin products");
  return res.json();
}

export async function saveProduct(product: Product, isEditing: boolean) {
  const method = isEditing ? 'PUT' : 'POST';
  const url = isEditing ? `${API_BASE}/products/${product.id}` : `${API_BASE}/products`;
  const res = await fetchWithAuth(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(product),
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || "Failed to save product");
  }
  return res.json();
}

export async function fetchPublicShopsApi() {
  const res = await fetch(`${API_BASE}/public/shops`);
  if (!res.ok) throw new Error("Failed to fetch public shops");
  return res.json();
}

export async function fetchCategoriesApi() {
  const res = await fetch(`${API_BASE}/categories`);
  if (!res.ok) throw new Error("Failed to fetch categories");
  return res.json();
}

export async function saveCategoryApi(category: any, isEditing: boolean) {
  const method = isEditing ? 'PUT' : 'POST';
  const url = isEditing ? `${API_BASE}/categories/${category.id}` : `${API_BASE}/categories`;
  const res = await fetchWithAuth(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(category),
  });
  if (!res.ok) throw new Error("Failed to save category");
  return res.json();
}

export async function deleteCategoryApi(id: string) {
  const res = await fetchWithAuth(`${API_BASE}/categories/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error("Failed to delete category");
  return res.json();
}

async function checkoutCart(payload: { customerName: string; customerPhone: string; paymentMethod: string; totalAmount: number; items: CartItem[]; utrNumber?: string; couponCode?: string; discountAmount?: number; }) {
  const res = await fetch(`${API_BASE}/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to checkout");
  return res.json();
}

async function fetchOrders() {
  const res = await fetchWithAuth(`${API_BASE}/orders`);
  if (!res.ok) throw new Error("Failed to fetch orders");
  return res.json();
}

export async function deleteProduct(id: string) {
  const res = await fetchWithAuth(`${API_BASE}/products/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || "Failed to delete product");
  }
  return res.json();
}

// --- Translations (தமிழ் & English) ---
const translations = {
  en: {
    storeName: "Rappani",
    tagline: "Stationary & Fancy Store",
    home: "Home",
    products: "Products",
    contact: "Contact",
    adminLogin: "Admin Login",
    welcome: "Welcome to Rappani Premium Store v3.0",
    heroTitle1: "Your One-Stop Shop for",
    heroTitle2: "Stationary",
    heroTitle3: "&",
    heroTitle4: "Fancy",
    heroTitle5: "Items",
    heroDesc: "Discover a wide range of premium stationary, beautiful gifts, and fancy items for all your needs. Quality products at the best prices.",
    shopNow: "Shop Now",
    contactUs: "Contact Us",
    featuredProducts: "Our Featured Products",
    featuredDesc: "Explore our handpicked collection of stationary and fancy items.",
    buyWhatsapp: "Buy via WhatsApp",
    getInTouch: "Get in Touch",
    contactDesc: "Visit our store or contact us online for orders and inquiries. We're always happy to help!",
    callUs: "Call Us",
    emailUs: "Email Us",
    addressTitle: "Rappani Store",
    addressDesc: "21,B Kottikulam Road Rappani Bazar\nMelapalayam, Tirunelveli-627005",
    rights: "Rappani Stationary and Fancy Store. All rights reserved.",
    all: "All",
    stationary: "Stationary",
    fancy: "Fancy",
    searchPlaceholder: "Search products...",
    noProducts: "No products found",
    storageStatus: "Memory Status: Local Database Active",
    toys: "Toys",
    sports: "Sports Items",
    snacks: "Snacks",
    cart: "Cart",
    addToCart: "Add to Cart",
    checkoutWhatsapp: "Checkout on WhatsApp",
    emptyCart: "Your cart is empty",
    total: "Total",
    offer: "Offer",
    offers: "Special Offers",
    originalPrice: "Original Price (Optional)",
    paymentInfo: "Pay via GPay to 8940324030 and collect your items at the shop.",
    payGpay: "Pay Now with GPay / UPI",
    outOfStock: "Out of Stock",
    enterDetails: "Please enter your details",
    invalidPhone: "Please enter a valid 10-digit mobile number",
    nameLabel: "Your Name",
    phoneLabel: "Phone Number",
    sendOtp: "Send OTP (Simulated)",
    verifyOtp: "Verify OTP",
    enterOtp: "Enter 4-digit OTP",
    phoneVerified: "✔ Phone Verified",
    unverifiedPhoneError: "Please verify your phone number using OTP.",
    productDetails: "Product Details",
    clickToSee: "Click to see more details",
    stockAvailable: "Stock Available",
    shareProduct: "Share on WhatsApp",
    viewProduct: "View",
    deliveryFee: "Delivery Fee",
    freeDelivery: "Free Delivery",
    distanceToStore: "Distance to Store",
    tooFarError: "We deliver only within 5KM. You are too far.",
    calculatingLocation: "Checking location...",
    locationBlocked: "Allow location access for delivery.",
    refreshLocation: "Refresh Location",
    deliveryMethod: "Delivery Method",
    homeDelivery: "Home Delivery",
    shopPickup: "Shop Pickup",
    enterAddress: "Enter Full Delivery Address",
  },

  ta: {
    storeName: "ரப்பாணி",
    tagline: "ஸ்டேஷனரி & ஃபேன்ஸி ஸ்டோர்",
    title: "ரப்பாணி ஸ்டேஷனரி & ஃபேன்ஸி ஸ்டோர்",
    home: "முகப்பு",
    products: "பொருட்கள்",
    contact: "தொடர்புக்கு",
    adminLogin: "அட்மின்",
    welcome: "ரப்பாணி பிரீமியம் ஸ்டோர் v3.0-க்கு வரவேற்கிறோம்",
    heroTitle1: "உங்களுக்கு தேவையான",
    heroTitle2: "ஸ்டேஷனரி",
    heroTitle3: "மற்றும்",
    heroTitle4: "ஃபேன்ஸி",
    heroTitle5: "பொருட்கள்",
    heroDesc: "உங்களுக்குத் தேவையான அனைத்து சிறந்த ஸ்டேஷனரி, அழகான பரிசுகள் மற்றும் ஃபேன்ஸி பொருட்களை இங்கே கண்டறியுங்கள். சிறந்த விலையில் தரமான பொருட்கள்.",
    shopNow: "பொருட்களைப் பார்க்க",
    contactUs: "தொடர்பு கொள்ள",
    featuredProducts: "எங்கள் சிறப்பான பொருட்கள்",
    featuredDesc: "நாங்கள் உங்களுக்காகத் தேர்ந்தெடுத்த ஸ்டேஷனரி மற்றும் ஃபேன்ஸி பொருட்களைப் பாருங்கள்.",
    buyWhatsapp: "WhatsApp-ல் வாங்க",
    getInTouch: "தொடர்பு கொள்ளுங்கள்",
    contactDesc: "ஆர்டர்கள் மற்றும் விவரங்களுக்கு எங்கள் கடையை நேரில் அணுகவும் அல்லது ஆன்லைனில் தொடர்பு கொள்ளவும். உங்களுக்கு உதவ நாங்கள் காத்திருக்கிறோம்!",
    callUs: "அழைக்க",
    emailUs: "இமெயில் அனுப்ப",
    addressTitle: "ரப்பானி ஸ்டோர்",
    addressDesc: "21,B கொட்டிகுளம் ரோடு, ரப்பானி பஜார்\nமேலப்பாளையம், திருநெல்வேலி-627005",
    rights: "ரப்பானி ஸ்டேஷனரி மற்றும் ஃபேன்ஸி ஸ்டோர். அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.",
    all: "அனைத்தும்",
    stationary: "ஸ்டேஷனரி",
    fancy: "ஃபேன்ஸி",
    searchPlaceholder: "பொருட்களைத் தேடுங்கள்...",
    noProducts: "பொருட்கள் எதுவும் இல்லை",
    storageStatus: "நினைவக நிலை: உள்ளூர் தரவுத்தளம் செயலில் உள்ளது",
    toys: "பொம்மைகள்",
    sports: "விளையாட்டுப் பொருட்கள்",
    snacks: "ஸ்நாக்ஸ்",
    cart: "கார்ட்",
    addToCart: "கார்ட்டில் சேர்க்க",
    checkoutWhatsapp: "WhatsApp-ல் வாங்க",
    emptyCart: "கார்ட் காலியாக உள்ளது",
    total: "மொத்தம்",
    offer: "ஆஃபர்",
    offers: "சிறப்பு ஆஃபர்கள்",
    originalPrice: "பழைய விலை (விருப்பமிருந்தால்)",
    paymentInfo: "8940324030 என்ற எண்ணிற்கு GPay செய்துவிட்டு, கடைக்கு வந்து பொருட்களைப் பெற்றுக்கொள்ளவும்.",
    payGpay: "GPay / UPI-ல் செலுத்துங்கள்",
    outOfStock: "ஸ்டாக் இல்லை",
    enterDetails: "உங்கள் விவரங்களை உள்ளிடவும்",
    invalidPhone: "சரியான 10-இலக்க போன் நம்பரை உள்ளிடவும்",
    nameLabel: "உங்கள் பெயர்",
    phoneLabel: "போன் நம்பர்",
    sendOtp: "OTP அனுப்பு",
    verifyOtp: "OTP-ஐ சரிபார்",
    enterOtp: "4-இலக்க OTP",
    phoneVerified: "✔ சரிபார்க்கப்பட்டது",
    unverifiedPhoneError: "OTP மூலம் உங்கள் எண்ணை சரிபார்க்கவும்.",
    productDetails: "பொருள் விவரங்கள்",
    clickToSee: "கூடுதல் விவரங்களைப் பார்க்க தட்டவும்",
    stockAvailable: "இருப்பு உள்ளது",
    shareProduct: "WhatsApp-ல் பகிர",
    viewProduct: "பார்க்க",
    deliveryFee: "டெலிவரி கட்டணம்",
    freeDelivery: "இலவச டெலிவரி",
    distanceToStore: "கடைக்கும் உங்களுக்குமான தூரம்",
    tooFarError: "கடையிலிருந்து 5கிமீ சுற்றளவிற்குள் மட்டுமே டெலிவரி செய்யப்படும். நீங்கள் தூரமாக உள்ளீர்கள்.",
    calculatingLocation: "இருப்பிடத்தை சரிபார்க்கிறது...",
    locationBlocked: "டெலிவரி கட்டணத்தை கணக்கிட லொகேஷன் அனுமதியை வழங்கவும்.",
    refreshLocation: "லொகேஷனை புதுப்பி",
    deliveryMethod: "டெலிவரி முறை",
    homeDelivery: "Home Delivery (வீட்டிற்கே வரும்)",
    shopPickup: "Shop Pickup (கடைக்கு வந்து வாங்கிக்கொள்ளலாம்)",
    enterAddress: "முழு வீட்டு முகவரியை உள்ளிடவும்",
  }

};

// --- Store Coordinates ---
const STORE_LAT = 8.7012438;
const STORE_LON = 77.7110061;

const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam",
  "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"
];

const TN_DISTRICTS = [
  "Ariyalur", "Chengalpattu", "Chennai", "Coimbatore", "Cuddalore", "Dharmapuri",
  "Dindigul", "Erode", "Kallakurichi", "Kanchipuram", "Kanyakumari", "Karur",
  "Krishnagiri", "Madurai", "Mayiladuthurai", "Nagapattinam", "Namakkal", "Nilgiris",
  "Perambalur", "Pudukkottai", "Ramanathapuram", "Ranipet", "Salem", "Sivaganga",
  "Tenkasi", "Thanjavur", "Theni", "Thoothukudi (Tuticorin)", "Tiruchirappalli",
  "Tirunelveli", "Tirupathur", "Tiruppur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur",
  "Vellore", "Viluppuram", "Virudhunagar"
];

function getDistanceInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

interface ViewSnapshot {
  shopId: string | null;
  tab: 'home' | 'shops' | 'products' | 'cart' | 'favorites' | 'account';
  catPage: boolean;
  cat: string;
  productId: string | null;
  productData?: Product | null;
  zoomImg: string | null;
  modal: 'auth' | 'address' | 'orders' | 'profile' | 'offers' | 'gpay' | 'map-checkout' | 'map-account' | null;
}

// --- Visitor Panel ---
function VisitorPanel({ products, settings, setProducts, hasMore, isLoadingMore, loadMoreProducts, apiCategories, setOrders, publicShops = [], initialShopId, onRefreshStorefront }: { products: Product[], settings: Record<string, string>, setProducts: React.Dispatch<React.SetStateAction<Product[]>>, hasMore?: boolean, isLoadingMore?: boolean, loadMoreProducts?: () => void, apiCategories: any[], setOrders: React.Dispatch<React.SetStateAction<any[]>>, publicShops?: any[], initialShopId?: string, onRefreshStorefront?: () => void }) {
    const navigate = useNavigate();
    const location = useLocation();
    const initialViewFromLoc = (location.state as any)?.rappaniView as ViewSnapshot | undefined;
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('rappani_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('rappani_cart', JSON.stringify(cart));
    } catch (e) {
      console.error("Failed to save cart to localStorage", e);
    }
  }, [cart]);

  
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('rappani_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('rappani_favorites', JSON.stringify(favorites));
    } catch (e) {
      console.error("Failed to save favorites to localStorage", e);
    }
  }, [favorites]);

  const toggleFavorite = (productId: string) => {
    setFavorites(prev => 
      prev.includes(productId) ? prev.filter(id => id !== productId) : [...prev, productId]
    );
  };

  const [customerName, setCustomerName] = useState(() => localStorage.getItem('rappani_customer_name') || '');
  const [customerPhone, setCustomerPhone] = useState(() => localStorage.getItem('rappani_customer_phone') || '');
  const [isPhoneVerified, setIsPhoneVerified] = useState(() => localStorage.getItem('rappani_is_verified') === 'true');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(() => initialViewFromLoc?.modal === 'auth');
  const [isCheckoutProcessing, setIsCheckoutProcessing] = useState(false);
  const [showLocationMap, setShowLocationMap] = useState<'checkout' | 'account' | null>(() =>
    initialViewFromLoc?.modal === 'map-checkout' ? 'checkout' : initialViewFromLoc?.modal === 'map-account' ? 'account' : null
  );

  const [isFirstOrder, setIsFirstOrder] = useState<boolean | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number, lon: number } | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'checking' | 'blocked' | 'done'>('idle');

  const [deliveryMethod, setDeliveryMethod] = useState<'home' | 'pickup'>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [useStructuredAddress, setUseStructuredAddress] = useState(true);
  const [checkoutAddressFields, setCheckoutAddressFields] = useState({
    name: localStorage.getItem('rappani_customer_name') || '',
    phone: localStorage.getItem('rappani_customer_phone') || '',
    doorNo: '',
    building: '',
    street: '',
    area: '',
    landmark: '',
    country: 'India',
    state: 'Tamil Nadu',
    district: '',
    pincode: '',
    addressType: 'Home (All day delivery)',
    instructions: ''
  });
  const [addressErrors, setAddressErrors] = useState<Record<string, boolean>>({});

  const validateAddress = () => {
    if (deliveryMethod !== 'home') return true;

    // Check if saved address is selected
    if (!useStructuredAddress) {
      if (!deliveryAddress.trim()) {
        toast.error("Please select or enter a delivery address!");
        return false;
      }
      return true;
    }

    // 1. Mandatory: Map location MUST be pinned
    const hasMapLink = !!checkoutAddressFields.mapsLink || (deliveryAddress && deliveryAddress.includes('maps.google.com'));
    if (!hasMapLink) {
      toast.error("Please pin your delivery location on the map first! 📍");
      return false;
    }
    
    // 2. Mandatory: All address fields MUST be filled
    const errors: Record<string, boolean> = {};
    if (!checkoutAddressFields.name.trim()) errors.name = true;
    if (!checkoutAddressFields.phone.trim()) errors.phone = true;
    if (!checkoutAddressFields.doorNo.trim()) errors.doorNo = true;
    if (!checkoutAddressFields.street.trim()) errors.street = true;
    if (!checkoutAddressFields.area.trim()) errors.area = true;
    if (!checkoutAddressFields.state.trim()) errors.state = true;
    if (!checkoutAddressFields.district.trim()) errors.district = true;
    if (!checkoutAddressFields.pincode.trim()) errors.pincode = true;
    
    setAddressErrors(errors);
    if (Object.keys(errors).length > 0) {
      toast.error("Please fill all required address fields: Door No, Street, Area, District & Pincode!");
      return false;
    }

    return true;
  };

  const [isFetchingCheckoutPincode, setIsFetchingCheckoutPincode] = useState(false);

  const handleCheckoutPincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCheckoutAddressFields(prev => ({ ...prev, pincode: pin }));
    setAddressErrors(prev => ({ ...prev, pincode: false }));
    
    if (pin.length === 6) {
      setIsFetchingCheckoutPincode(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
        const data = await res.json();
        if (data && data[0].Status === "Success") {
          const postOffice = data[0].PostOffice[0];
          setCheckoutAddressFields(prev => ({
            ...prev,
            state: postOffice.State || prev.state,
            district: postOffice.District || prev.district,
            city: postOffice.Name || prev.city
          }));
          toast.success("Location auto-filled from pincode!");
        } else {
          toast.error("Invalid pincode or not found.");
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsFetchingCheckoutPincode(false);
      }
    }
  };

  useEffect(() => {
    if (useStructuredAddress) {
      const parts = [];
      if (checkoutAddressFields.name) parts.push(`Name: ${checkoutAddressFields.name}`);
      if (checkoutAddressFields.phone) parts.push(`Phone: ${checkoutAddressFields.phone}`);
      if (checkoutAddressFields.doorNo) parts.push(`Door No: ${checkoutAddressFields.doorNo}`);
      if (checkoutAddressFields.building) parts.push(`Building: ${checkoutAddressFields.building}`);
      if (checkoutAddressFields.street) parts.push(`Street: ${checkoutAddressFields.street}`);
      if (checkoutAddressFields.area) parts.push(`Area/Locality: ${checkoutAddressFields.area}`);
      if (checkoutAddressFields.landmark) parts.push(`Landmark: ${checkoutAddressFields.landmark}`);
      if (checkoutAddressFields.district) parts.push(`District/City: ${checkoutAddressFields.district}`);
      if (checkoutAddressFields.state) parts.push(`State: ${checkoutAddressFields.state}`);
      if (checkoutAddressFields.pincode) parts.push(`Pincode: ${checkoutAddressFields.pincode}`);
      if (checkoutAddressFields.addressType) parts.push(`Address Type: ${checkoutAddressFields.addressType}`);
      if (checkoutAddressFields.instructions) parts.push(`Instructions: ${checkoutAddressFields.instructions}`);
      
      setDeliveryAddress(parts.join('\n'));
    }
  }, [checkoutAddressFields, useStructuredAddress]);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [customerToken, setCustomerToken] = useState(() => localStorage.getItem('rappani_customer_token') || '');

  const handleLogout = () => {
    localStorage.removeItem('rappani_customer_token');
    localStorage.removeItem('rappani_is_verified');
    localStorage.removeItem('rappani_customer_phone');
    localStorage.removeItem('rappani_customer_name');
    setCustomerToken('');
    setIsPhoneVerified(false);
    setCustomerPhone('');
    setCustomerName('');
    setSavedAddresses([]);
    setOrders([]);
    openTab('home');
  };

  useEffect(() => {
    if (customerToken) {
      fetch('/api/user/me', {
        headers: { 'Authorization': `Bearer ${customerToken}` }
      })
      .then(res => res.json())
      .then(data => {
        if (data && data.addresses) {
          setSavedAddresses(data.addresses);
        }
      })
      .catch(console.error);
    }
  }, [customerToken]);


  
  const handleUpdateAddresses = async (newAddresses: any[]) => {
    setSavedAddresses(newAddresses);
    if (customerToken) {
      try {
        await fetch('/api/user/addresses', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${customerToken}`
          },
          body: JSON.stringify({ addresses: newAddresses })
        });
      } catch (err) {
        console.error("Failed to update addresses", err);
      }
    }
  };

  const [isAddressModalOpen, setIsAddressModalOpen] = useState(() => initialViewFromLoc?.modal === 'address');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(() => initialViewFromLoc?.modal === 'profile');
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(() => initialViewFromLoc?.modal === 'orders');
  const [customerOrders, setCustomerOrders] = useState<any[]>([]);

  useEffect(() => {
    if (isOrdersModalOpen && customerPhone.length === 10) {
      fetch(`${API_BASE}/orders/customer/${customerPhone}`)
        .then(res => res.json())
        .then(data => setCustomerOrders(Array.isArray(data) ? data : []))
        .catch(err => console.error("Error fetching customer orders", err));
    }
  }, [isOrdersModalOpen, customerPhone]);

  const [newSavedAddress, setNewSavedAddress] = useState('');
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountPercent: number; minOrderValue?: number; maxDiscount?: number } | null>(null);
  const [couponError, setCouponError] = useState('');

  // Limited Time Campaign Offer States
  const [activeOffers, setActiveOffers] = useState<any[]>([]);
  const [showPromoPopup, setShowPromoPopup] = useState(false);
  const [promoPopupOffer, setPromoPopupOffer] = useState<any | null>(null);
  const [showPromoToast, setShowPromoToast] = useState(false);
  const [promoToastOffer, setPromoToastOffer] = useState<any | null>(null);
  const [isSpecialOffersOpen, setIsSpecialOffersOpen] = useState(() => initialViewFromLoc?.modal === 'offers');
  const [promoTick, setPromoTick] = useState(Date.now());

  // Real-time ticking for live countdown timers
  useEffect(() => {
    const timer = setInterval(() => {
      setPromoTick(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getPromoCountdown = (expiryTime?: string | Date | null) => {
    if (!expiryTime) return '23h 59m 59s';
    const diff = new Date(expiryTime).getTime() - Date.now();
    if (diff <= 0) return '00h 00m 00s';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    return `${hours.toString().padStart(2, '0')}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`;
  };

  // Fetch active promo offers from server
  const fetchActivePromotions = async () => {
    try {
      const res = await fetch(`${API_BASE}/coupons/active-promotions`);
      const data = await res.json();
      if (data.success) {
        setActiveOffers(data.offers || []);
      }
    } catch (err) {
      console.error("[COUPON] Error fetching active promotions:", err);
    }
  };

  useEffect(() => {
    fetchActivePromotions();
  }, []);

  // Server-Sent Events (SSE) listener for real-time announcements
  useEffect(() => {
    console.log("[SSE] Initializing real-time notifications stream...");
    const eventSource = new EventSource(`${API_BASE}/realtime/events`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log("[SSE] Event received:", data);

        if (data.type === 'offerActivated') {
          // Sync list
          fetchActivePromotions();

          // Show floating notification toast
          setPromoToastOffer(data.coupon);
          setShowPromoToast(true);

          // Show modal only if not dismissed in current browser session
          const dismissed = sessionStorage.getItem(`dismissed_popup_${data.coupon.code}`) === 'true';
          if (!dismissed) {
            setPromoPopupOffer(data.coupon);
            setShowPromoPopup(true);
            
            // Record view analytics on server
            fetch(`${API_BASE}/coupons/${data.coupon._id}/view`, { method: 'POST' }).catch(console.error);
          }
        } else if (data.type === 'offerEnded') {
          setActiveOffers(prev => prev.filter(o => o.code !== data.code));
          if (promoPopupOffer && promoPopupOffer.code === data.code) {
            setShowPromoPopup(false);
            setPromoPopupOffer(null);
          }
          if (promoToastOffer && promoToastOffer.code === data.code) {
            setShowPromoToast(false);
            setPromoToastOffer(null);
          }
        } else if (data.type === 'couponUpdate') {
          fetchActivePromotions();
        }
      } catch (err) {
        console.error("[SSE] Failed to parse event payload:", err);
      }
    };

    eventSource.onerror = (err) => {
      console.error("[SSE] Stream error. Auto-reconnecting...", err);
    };

    return () => {
      console.log("[SSE] Closing notifications stream...");
      eventSource.close();
    };
  }, [promoPopupOffer, promoToastOffer]);

  // Clean expired offers reactively when countdown ends
  useEffect(() => {
    if (activeOffers.length === 0) return;

    const expiredOffers = activeOffers.filter(offer => {
      if (!offer.expiryTime) return false;
      return Date.now() > new Date(offer.expiryTime).getTime();
    });

    if (expiredOffers.length > 0) {
      setActiveOffers(prev => prev.filter(o => !expiredOffers.find(eo => eo.code === o.code)));
      expiredOffers.forEach(eo => {
        if (promoPopupOffer && promoPopupOffer.code === eo.code) {
          setShowPromoPopup(false);
          setPromoPopupOffer(null);
        }
        if (promoToastOffer && promoToastOffer.code === eo.code) {
          setShowPromoToast(false);
          setPromoToastOffer(null);
        }
      });
    }
  }, [promoTick, activeOffers, promoPopupOffer, promoToastOffer]);

  // Automatically Copy, Redirect, and Apply Coupon
  const handleUsePromoCoupon = async (coupon: any) => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      // Removed duplicate toast to prevent "copied twice" confusion
    } catch (err) {
      console.error("[COUPON] Failed to copy coupon:", err);
    }

    setShowPromoPopup(false);
    openTab('cart');

    // Automatically try to apply the coupon in checkout
    setCouponError('');
    try {
      const res = await fetch(`${API_BASE}/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: coupon.code, totalAmount: cartTotalAmount })
      });
      const data = await res.json();
      if (data.success) {
        setAppliedCoupon({ 
          code: coupon.code.toUpperCase(), 
          discountPercent: data.discountPercent,
          minOrderValue: data.minOrderValue,
          maxDiscount: data.maxDiscount
        });
        setCouponInput('');
        toast.success(`Coupon "${coupon.code}" applied automatically! 🥳`);
      } else {
        setCouponError(data.error || 'Invalid coupon');
        setAppliedCoupon(null);
        toast.error(data.error || 'Coupon validation failed');
      }
    } catch (err) {
      setCouponError('Failed to validate coupon');
    }
  };

  
  const [isFetchingLocationCheckout, setIsFetchingLocationCheckout] = useState(false);
  const fetchLocationForCheckout = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setIsFetchingLocationCheckout(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
          const data = await res.json();
          if (data && data.display_name) {
            setDeliveryAddress(data.display_name);
            setCheckoutAddressFields(prev => ({...prev, mapsLink: `https://maps.google.com/?q=${latitude},${longitude}`}));
          } else {
            toast.error("Could not fetch address details.");
          }
        } catch (err) {
          console.error(err);
          toast.error("Error fetching address details.");
        } finally {
          setIsFetchingLocationCheckout(false);
        }
      },
      (err) => {
        console.error(err);
        toast.error("Please allow location access in your browser.");
        setIsFetchingLocationCheckout(false);
      }
    );
  };
  const fetchCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }

    setIsFetchingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
          const data = await res.json();
          if (data && data.display_name) {
            setNewSavedAddress(data.display_name);
          } else {
            toast.error("Could not fetch address details.");
          }
        } catch (err) {
          console.error(err);
          toast.error("Error fetching address details.");
        } finally {
          setIsFetchingLocation(false);
        }
      },
      (err) => {
        console.error(err);
        toast.error("Please allow location access in your browser.");
        setIsFetchingLocation(false);
      }
    );
  };



  useEffect(() => {
    localStorage.setItem('rappani_customer_name', customerName);
  }, [customerName]);

  useEffect(() => {
    localStorage.setItem('rappani_customer_phone', customerPhone);
    // When phone changes and is 10 digits, check if first order
    if (customerPhone.length === 10) {
      fetch(`${API_BASE}/orders/check-first/${customerPhone}`)
        .then(res => res.json())
        .then(data => setIsFirstOrder(data.isFirstOrder))
        .catch(err => console.error("Error checking first order", err));
    } else {
      setIsFirstOrder(null);
    }
  }, [customerPhone]);

  useEffect(() => {
    localStorage.setItem('rappani_is_verified', String(isPhoneVerified));
  }, [isPhoneVerified]);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(() => initialViewFromLoc?.productData || null);
  const [fullScreenImage, setFullScreenImage] = useState<string | null>(() => initialViewFromLoc?.zoomImg || null);
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [currentTab, setCurrentTab] = useState<'home' | 'shops' | 'products' | 'cart' | 'favorites' | 'account'>(
    () => initialViewFromLoc?.tab || 'home'
  );
  const [selectedShopId, setSelectedShopId] = useState<string | null>(() => initialViewFromLoc?.shopId ?? initialShopId ?? null);

  const lastRefreshRef = useRef<number>(0);
  useEffect(() => {
    const triggerRefresh = () => {
      const now = Date.now();
      if (now - lastRefreshRef.current > 3000) {
        lastRefreshRef.current = now;
        onRefreshStorefront?.();
      }
    };
    triggerRefresh();
    window.addEventListener('focus', triggerRefresh);
    return () => window.removeEventListener('focus', triggerRefresh);
  }, [currentTab]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [lang, setLang] = useState<'en' | 'ta'>('en');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('rappani_search_history');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const skipNextBlurSaveRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('rappani_search_history', JSON.stringify(searchHistory));
    } catch {}
  }, [searchHistory]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const saveSearchHistory = (term: string) => {
    const cleaned = term.trim();
    if (cleaned.length < 2) return;
    setSearchHistory(prev => {
      const filtered = prev.filter(item => item.toLowerCase() !== cleaned.toLowerCase());
      return [cleaned, ...filtered].slice(0, 15);
    });
  };

  const deleteSearchHistoryItem = (term: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSearchHistory(prev => prev.filter(item => item !== term));
  };

  const clearAllSearchHistory = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSearchHistory([]);
  };

  const selectSearchSuggestion = (term: string) => {
    skipNextBlurSaveRef.current = true;
    setSearchQuery(term);
    saveSearchHistory(term);
    setIsSearchFocused(false);
    (document.activeElement as HTMLElement)?.blur?.();
  };
  const [selectedCategory, setSelectedCategory] = useState(() => initialViewFromLoc?.cat || 'All');
  const [showCategoryProductsPage, setShowCategoryProductsPage] = useState(() => Boolean(initialViewFromLoc?.catPage));
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [showGPayConfirm, setShowGPayConfirm] = useState(() => initialViewFromLoc?.modal === 'gpay');
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [utrNumber, setUtrNumber] = useState('');
  const [mockOtp, setMockOtp] = useState<string | null>(null);
  const [orderSuccessModal, setOrderSuccessModal] = useState<string | null>(null);
  const [homeVisibleCount, setHomeVisibleCount] = useState(10);
  const [productsVisibleCount, setProductsVisibleCount] = useState(10);
  const lastHomeLoadRef = useRef<number>(0);
  useEffect(() => {
    setHomeVisibleCount(10);
  }, [searchQuery, selectedShopId]);
  useEffect(() => {
    setProductsVisibleCount(10);
  }, [selectedCategory]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const featuredProducts = products.filter(p => p.isFeatured);
  const slideProducts = featuredProducts.length > 0 ? featuredProducts : products.slice(0, 5);

  const [isSliderPaused, setIsSliderPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  useEffect(() => {
    if (slideProducts.length === 0 || isSliderPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slideProducts.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [currentSlide, isSliderPaused, slideProducts.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsSliderPaused(true);
    touchStartX.current = e.touches[0].clientX;
  };
  
  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };
  
  const handleTouchEnd = () => {
    setIsSliderPaused(false);
    if (!touchStartX.current || !touchEndX.current) return;
    const distance = touchStartX.current - touchEndX.current;
    if (distance > 50) {
      setCurrentSlide((prev) => (prev + 1) % slideProducts.length);
    }
    if (distance < -50) {
      setCurrentSlide((prev) => (prev === 0 ? slideProducts.length - 1 : prev - 1));
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };
  const t = {
    ...translations[lang],
    storeName: settings.store_name || translations[lang].storeName,
    tagline: settings.store_tagline || translations[lang].tagline,
    addressTitle: settings.store_name || translations[lang].addressTitle,
    addressDesc: settings.store_address || translations[lang].addressDesc
  };

  const refreshLocation = () => {
    setLocationStatus('checking');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          setUserLocation({ lat, lon });
          const d = getDistanceInKm(STORE_LAT, STORE_LON, lat, lon);
          setDistance(d);
          setLocationStatus('done');
        },
        (err) => {
          console.error("Location error:", err);
          setLocationStatus('blocked');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      setLocationStatus('blocked');
    }
  };

  useEffect(() => {
    if (isCartOpen && locationStatus === 'idle') {
      refreshLocation();
    }
  }, [isCartOpen, locationStatus]);


  const handleSendOtp = async (e: React.MouseEvent) => {
    e.preventDefault();
    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneRegex.test(customerPhone.trim())) {
      setCheckoutError(t.invalidPhone);
      return;
    }
    setCheckoutError('');
    setIsSendingOtp(true);
    try {
      const res = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: customerPhone }),
      });
      const data = await res.json();
      if (data.success) {
        setIsOtpSent(true);
        if (data.mockOtp) {
          setMockOtp(data.mockOtp);
          // Still alert as fallback
          alert(`SIMULATED SMS\n\nYour Rappani Store OTP is: ${data.mockOtp}`);
        } else {
          setMockOtp(null);
          toast.success("OTP Sent to your mobile successfully!");
        }
      } else {
        setCheckoutError(data.error || "Failed to send OTP");
      }
    } catch (err) {
      setCheckoutError("Failed to send OTP.");
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!otpInput) return;
    setIsVerifyingOtp(true);
    setCheckoutError('');
    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: customerPhone, otp: otpInput }),
      });
      const data = await res.json();
      if (data.success) {
        setIsPhoneVerified(true);
        setIsOtpSent(false);
        setMockOtp(null); // Clear mock OTP
        if (data.token) {
          localStorage.setItem('rappani_customer_token', data.token);
          setCustomerToken(data.token);
        }
      } else {
        setCheckoutError(data.error || "Invalid OTP");
      }
    } catch (err) {
      setCheckoutError("Failed to verify OTP.");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const getCategoryName = (catName: string) => {
    const normalized = (catName || '').trim().toLowerCase();
    const cat = categories.find(c => (c.name || '').trim().toLowerCase() === normalized);
    if (!cat) return catName;
    if (lang === 'ta' && cat.ta) return cat.ta;
    if (lang === 'en' && cat.en) return cat.en;
    return cat.name;
  };

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 400);

      // Auto load 10 more products when scrolling close to the bottom of the page
      const scrollPos = window.innerHeight + (window.scrollY || document.documentElement.scrollTop);
      const docHeight = document.documentElement.scrollHeight || document.documentElement.offsetHeight;
      if (scrollPos >= docHeight - 350) {
        if (currentTab === 'home') {
          const now = Date.now();
          if (now - lastHomeLoadRef.current > 350) {
            lastHomeLoadRef.current = now;
            setHomeVisibleCount(prev => {
              const nextCount = prev + 10;
              if (nextCount >= products.length && hasMore && !isLoadingMore) {
                loadMoreProducts?.();
              }
              return nextCount;
            });
          }
        } else if (currentTab === 'products') {
          if (hasMore && !isLoadingMore) {
            loadMoreProducts?.();
          }
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [currentTab, products.length, hasMore, isLoadingMore]);

  const toggleLanguage = () => {
    setLang(lang === 'en' ? 'ta' : 'en');
  };


  const publicProducts = products.filter(p => p.isVisible !== false);
  const scopedProducts = selectedShopId
    ? publicProducts.filter(p => p.shopId === selectedShopId)
    : publicProducts;

  const productMatchesCategory = (product: Product, cat: any) => {
    if (!cat || cat.id === 'All' || cat.name === 'All') return true;
    if (cat.name === 'Offers') {
      return product.category === 'Offers' || (product.originalPrice !== undefined && product.originalPrice > product.price);
    }
    const catKey = (cat.name || '').trim().toLowerCase();
    const prodCatKey = (product.category || '').trim().toLowerCase();
    return Boolean((cat.id && (product as any).categoryId === cat.id) || (prodCatKey !== '' && prodCatKey === catKey));
  };

  const displayCategories: any[] = (() => {
    const activeApiCats = apiCategories.filter((c: any) => c.status !== 'inactive');
    const shopScopedCats = selectedShopId
      ? activeApiCats.filter((c: any) =>
          (c.storeId || 'main-shop') === selectedShopId ||
          scopedProducts.some(p => productMatchesCategory(p, c))
        )
      : activeApiCats;

    const catByKey: Record<string, any> = {};
    for (const c of shopScopedCats) {
      const key = (c.name || '').trim().toLowerCase();
      if (!key || key === 'all') continue;
      const existing = catByKey[key];
      if (!existing) {
        catByKey[key] = { ...c };
      } else {
        catByKey[key] = {
          ...existing,
          image: existing.image || c.image,
          icon: existing.icon || c.icon,
          description: existing.description || c.description,
        };
      }
    }

    for (const p of scopedProducts) {
      const rawName = (p.category || '').trim();
      const key = rawName.toLowerCase();
      if (!key || key === 'all' || catByKey[key]) continue;
      catByKey[key] = {
        id: (p as any).categoryId || rawName,
        name: rawName,
        icon: '🏷️',
        image: '',
      };
    }

    const result = Object.values(catByKey);
    if (result.length === 0 && !selectedShopId) {
      return [
        { id: 'Stationary', name: 'Stationary', icon: '📝', en: 'Stationery', ta: 'ஸ்டேஷனரி' },
        { id: 'Fancy', name: 'Fancy Items', icon: '🎀', en: 'Fancy Items', ta: 'ஃபேன்ஸி பொருட்கள்' }
      ];
    }

    return result;
  })();

  const categories = [
    { id: 'All', name: 'All', icon: '🛒', en: 'All', ta: 'அனைத்தும்' },
    ...displayCategories
  ];

  const visibleCategories = (currentTab === 'products' && !showCategoryProductsPage && searchQuery.trim())
    ? displayCategories.filter(cat =>
        (cat.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        getCategoryName(cat.name).toLowerCase().includes(searchQuery.toLowerCase())
      )
    : displayCategories;

  useEffect(() => {
    const locState = location.state as any;
    const view = locState?.rappaniView as ViewSnapshot | undefined;
    if (!view) {
      const initialView: ViewSnapshot = {
        shopId: initialShopId || null,
        tab: 'home',
        catPage: false,
        cat: 'All',
        productId: null,
        productData: null,
        zoomImg: null,
        modal: null,
      };
      navigate(location.pathname + location.search, {
        replace: true,
        state: { ...(locState || {}), rappaniIdx: locState?.rappaniIdx ?? 0, rappaniView: initialView }
      });
      return;
    }

    setSelectedShopId(view.shopId ?? initialShopId ?? null);
    setCurrentTab(view.tab || 'home');
    setShowCategoryProductsPage(Boolean(view.catPage));
    setSelectedCategory(view.cat || 'All');
    setSelectedProduct(view.productId ? (products.find(p => p.id === view.productId) || view.productData || null) : null);
    setFullScreenImage(view.zoomImg || null);
    setIsAuthModalOpen(view.modal === 'auth');
    setIsAddressModalOpen(view.modal === 'address');
    setIsOrdersModalOpen(view.modal === 'orders');
    setIsProfileModalOpen(view.modal === 'profile');
    setIsSpecialOffersOpen(view.modal === 'offers');
    setShowGPayConfirm(view.modal === 'gpay');
    setShowLocationMap(view.modal === 'map-checkout' ? 'checkout' : view.modal === 'map-account' ? 'account' : null);
    setIsMenuOpen(false);
  }, [location.key]);

  const getCurrentViewSnapshot = (): ViewSnapshot => ({
    shopId: selectedShopId || null,
    tab: currentTab,
    catPage: showCategoryProductsPage,
    cat: selectedCategory,
    productId: selectedProduct?.id || null,
    productData: selectedProduct || null,
    zoomImg: fullScreenImage || null,
    modal: showLocationMap === 'checkout' ? 'map-checkout'
      : showLocationMap === 'account' ? 'map-account'
      : showGPayConfirm ? 'gpay'
      : isAddressModalOpen ? 'address'
      : isOrdersModalOpen ? 'orders'
      : isProfileModalOpen ? 'profile'
      : isSpecialOffersOpen ? 'offers'
      : isAuthModalOpen ? 'auth'
      : null,
  });

  const pushView = (patch: Partial<ViewSnapshot>, targetPath?: string) => {
    const current = getCurrentViewSnapshot();
    const next: ViewSnapshot = { ...current, ...patch };
    const targetFullUrl = targetPath || (location.pathname + location.search);
    const currentFullUrl = location.pathname + location.search;
    if (
      targetFullUrl === currentFullUrl &&
      current.shopId === next.shopId &&
      current.tab === next.tab &&
      current.catPage === next.catPage &&
      current.cat === next.cat &&
      current.productId === next.productId &&
      current.zoomImg === next.zoomImg &&
      current.modal === next.modal
    ) {
      return;
    }
    const nextIdx = ((location.state as any)?.rappaniIdx ?? 0) + 1;
    navigate(targetFullUrl, {
      state: {
        rappaniIdx: nextIdx,
        rappaniView: next,
        prevViewSummary: { tab: current.tab, catPage: current.catPage, shopId: current.shopId }
      }
    });
  };

  const goBackOneStep = (fallback: () => void) => {
    if (((location.state as any)?.rappaniIdx ?? 0) > 0) {
      navigate(-1);
    } else {
      fallback();
    }
  };

  const openTab = (tab: ViewSnapshot['tab'], clearSearch = false) => {
    if (clearSearch) setSearchQuery('');
    pushView({
      tab,
      catPage: false,
      productId: null,
      productData: null,
      zoomImg: null,
      modal: null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openShopPage = (shopId: string) => {
    setSearchQuery('');
    pushView(
      {
        shopId,
        tab: 'home',
        catPage: false,
        cat: 'All',
        productId: null,
        productData: null,
        zoomImg: null,
        modal: null,
      },
      `/store/${shopId}`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProductDetails = (product: Product) => {
    if (searchQuery.trim()) {
      saveSearchHistory(searchQuery);
    }
    setIsSearchFocused(false);
    pushView({ productId: product.id, productData: product, zoomImg: null });
  };

  const openModal = (modal: NonNullable<ViewSnapshot['modal']>) => {
    pushView({ modal });
  };

  const openCategoriesList = () => {
    setSearchQuery('');
    pushView({
      tab: 'products',
      catPage: false,
      productId: null,
      productData: null,
      zoomImg: null,
      modal: null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCategoryProducts = (catName: string) => {
    setSearchQuery('');
    pushView({
      tab: 'products',
      catPage: true,
      cat: catName,
      productId: null,
      productData: null,
      zoomImg: null,
      modal: null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeShopContext = selectedShopId 
    ? publicShops.find(s => s.id === selectedShopId) 
    : publicShops.find(s => s.id === 'main-shop') || publicShops[0];

  const getSmartSearchMatches = (sourceList: Product[], query: string): Product[] => {
    const trimmed = query.trim();
    if (!trimmed) return sourceList;
    const lowerQ = trimmed.toLowerCase();
    const tokens = lowerQ.split(/\s+/).filter(Boolean);

    const directMatches: Product[] = [];
    const seenIds = new Set<string>();

    // 1. Exact & multi-token matches (highest relevance first)
    for (const p of sourceList) {
      const searchable = [
        p.name || '',
        p.category || '',
        (p as any).subcategory || '',
        p.brand || '',
        Array.isArray((p as any).tags) ? (p as any).tags.join(' ') : '',
        p.description || ''
      ].join(' ').toLowerCase();

      if (searchable.includes(lowerQ) || tokens.every(tok => searchable.includes(tok))) {
        directMatches.push(p);
        seenIds.add(p.id);
      }
    }

    // 2. Fuzzy / related matches via Fuse.js (handles typos and partial related terms)
    const fuse = new Fuse(sourceList, {
      keys: [
        { name: 'name', weight: 0.45 },
        { name: 'category', weight: 0.25 },
        { name: 'subcategory', weight: 0.1 },
        { name: 'brand', weight: 0.1 },
        { name: 'tags', weight: 0.05 },
        { name: 'description', weight: 0.05 }
      ],
      threshold: 0.42,
      ignoreLocation: true,
      minMatchCharLength: 2,
    });

    for (const res of fuse.search(trimmed)) {
      if (!seenIds.has(res.item.id)) {
        directMatches.push(res.item);
        seenIds.add(res.item.id);
      }
    }

    return directMatches;
  };

  const getRelatedProducts = (pool: Product[], matched: Product[], limit = 8): Product[] => {
    if (!searchQuery.trim() || matched.length === 0) return [];
    const matchedIds = new Set(matched.map(p => p.id));
    const matchedCategories = new Set(
      matched.map(p => (p.category || '').trim().toLowerCase()).filter(Boolean)
    );
    const matchedBrands = new Set(
      matched.map(p => (p.brand || '').trim().toLowerCase()).filter(Boolean)
    );

    const related: Product[] = [];
    for (const p of pool) {
      if (matchedIds.has(p.id)) continue;
      const cat = (p.category || '').trim().toLowerCase();
      const brand = (p.brand || '').trim().toLowerCase();
      if ((cat && matchedCategories.has(cat)) || (brand && matchedBrands.has(brand))) {
        related.push(p);
        if (related.length >= limit) break;
      }
    }
    return related;
  };

  const homeFilteredProducts = getSmartSearchMatches(scopedProducts, searchQuery);

  const selectedCategoryObj = selectedCategory === 'All'
    ? null
    : displayCategories.find(c => (c.name || '').trim().toLowerCase() === selectedCategory.trim().toLowerCase()) || { name: selectedCategory };

  const categoryScopedProducts = selectedCategory === 'All'
    ? scopedProducts
    : scopedProducts.filter(product => productMatchesCategory(product, selectedCategoryObj));

  const filteredProducts = getSmartSearchMatches(categoryScopedProducts, searchQuery);

  const searchSuggestions = (() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const list: { label: string; type: 'history' | 'category' | 'product' }[] = [];
    const seen = new Set<string>();

    for (const h of searchHistory) {
      if (h.toLowerCase().includes(q) && !seen.has(h.toLowerCase())) {
        seen.add(h.toLowerCase());
        list.push({ label: h, type: 'history' });
      }
    }

    const suggestionPool = currentTab === 'products' && showCategoryProductsPage ? categoryScopedProducts : scopedProducts;
    for (const p of getSmartSearchMatches(suggestionPool, searchQuery).slice(0, 8)) {
      const nameKey = p.name.trim().toLowerCase();
      if (nameKey && !seen.has(nameKey)) {
        seen.add(nameKey);
        list.push({ label: p.name.trim(), type: 'product' });
      }
      if (list.length >= 7) break;
    }

    if (!(currentTab === 'products' && showCategoryProductsPage)) {
      for (const c of displayCategories) {
        const cName = (c.name || '').trim();
        if (cName && cName.toLowerCase().includes(q) && !seen.has(cName.toLowerCase())) {
          seen.add(cName.toLowerCase());
          list.push({ label: cName, type: 'category' });
        }
        if (list.length >= 8) break;
      }
    }

    return list.slice(0, 8);
  })();

  const addToCart = (product: Product) => {
    // If tracking stock and stock is less than 1, do not add
    if (product.stock !== undefined && product.stock <= 0) return;

    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        // Prevent adding more than stock
        if (product.stock !== undefined && existing.quantity >= product.stock) {
          return prev;
        }
        return prev.map(item => item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { product, quantity: 1 }];
    });
    // We do NOT open the cart immediately (setIsCartOpen) for a smoother inline "Add" experience
  };

  const updateQuantity = (id: string, overrideQuantity: number) => {
    if (overrideQuantity <= 0) {
      setCart(prev => prev.filter(item => item.product.id !== id));
    } else {
      setCart(prev => prev.map(item => {
        if (item.product.id === id) {
          if (item.product.stock !== undefined && overrideQuantity > item.product.stock) {
            return { ...item, quantity: item.product.stock };
          }
          return { ...item, quantity: overrideQuantity };
        }
        return item;
      }));
    }
  };

  const renderProductCard = (product: Product) => {
    const cartItem = cart.find(item => item.product.id === product.id);
    const qty = cartItem ? cartItem.quantity : 0;
    return (
      <div key={product.id} className="bg-white p-2.5 rounded-xl shadow-sm border border-neutral-200/80 hover:border-gold-400 hover:shadow-md transition-all flex flex-col relative">
        <div className="cursor-pointer group" onClick={() => openProductDetails(product)}>
          <div className="w-full aspect-square bg-white mb-2 overflow-hidden flex items-center justify-center relative p-2 rounded-lg">
            <img src={getPremiumImageUrl(product.image) || "https://placehold.co/400x400?text=No+Image"} alt={product.name} className="w-full h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-300" />
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="absolute bottom-0 left-0 premium-button text-[9px] font-bold px-1.5 py-0.5 rounded-tr-lg z-10">
                {Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)}% OFF
              </span>
            )}
          </div>
          <h4 className="font-semibold text-primary-light text-xs mb-1 line-clamp-2 leading-tight h-8 group-hover:text-gold-500 transition-colors">{product.name}</h4>
          {product.shopId && (
            <p className="text-[9px] text-blue-500 font-bold mb-1 flex items-center gap-0.5 mt-1">
              <Store className="w-3 h-3" />
              {publicShops.find(s => s.id === product.shopId)?.name || 'Store'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 mb-2">
          {product.reviews && product.reviews.length > 0 ? (
            <>
              <span className="premium-button text-[9px] font-bold px-1 py-0.5 rounded flex items-center gap-0.5">
                {(product.reviews.reduce((sum, r) => sum + r.rating, 0) / product.reviews.length).toFixed(1)} <Star className="w-2 h-2 fill-white" />
              </span>
              <span className="text-[9px] text-neutral-400">({product.reviews.length})</span>
            </>
          ) : (
            <span className="text-[9px] text-neutral-400 italic">No Ratings</span>
          )}
        </div>
        <div className="mt-auto">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-bold text-primary text-sm">₹{product.price}</span>
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="text-[10px] text-neutral-500 line-through">₹{product.originalPrice}</span>
            )}
          </div>
          <div className="mt-2">
            {qty > 0 ? (
              <div className="flex items-center justify-between border border-neutral-300 rounded-lg overflow-hidden h-7">
                <button onClick={() => updateQuantity(product.id, qty - 1)} className="bg-neutral-100 text-neutral-500 w-8 h-full flex items-center justify-center font-bold">-</button>
                <span className="text-xs font-bold text-primary">{qty}</span>
                <button onClick={() => updateQuantity(product.id, qty + 1)} className="bg-neutral-100 text-neutral-500 w-8 h-full flex items-center justify-center font-bold">+</button>
              </div>
            ) : (
              <button onClick={() => addToCart(product)} className="w-full bg-white text-gold-500 text-xs font-bold py-1.5 rounded-lg border border-gold-500 hover:bg-gold-500/10 transition-colors uppercase">
                Add
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const isSearching = searchQuery.trim().length > 0;

  const renderRelatedProductsGrid = (pool: Product[], matched: Product[], embedded = false) => {
    const related = getRelatedProducts(pool, matched);
    if (related.length === 0) return null;
    return (
      <div className={embedded ? 'mt-6 pt-5 border-t border-neutral-100' : 'bg-white rounded-2xl shadow-sm p-4 sm:p-5 border border-neutral-100 mt-4'}>
        <h3 className="text-sm sm:text-base font-black text-primary mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-gold-500" />
          Related Products
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {related.map(renderProductCard)}
        </div>
      </div>
    );
  };

  const renderHomeProductsSection = (title: string, isShopHome = false) => {
    const visibleHomeProducts = homeFilteredProducts.slice(0, homeVisibleCount);
    const hasMoreToShow = homeFilteredProducts.length > homeVisibleCount;
    return (
      <div className={`bg-white rounded-2xl shadow-sm p-4 sm:p-5 border border-neutral-100 ${isShopHome && !isSearching ? 'mt-4' : ''}`}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl font-black text-primary flex items-center gap-2 truncate">
              <ShoppingBag className="w-5 h-5 text-gold-500 shrink-0" />
              <span className="truncate">{title}</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isSearching
                ? `${homeFilteredProducts.length} ${homeFilteredProducts.length === 1 ? 'Product' : 'Products'} found`
                : `Showing ${visibleHomeProducts.length} of ${homeFilteredProducts.length} ${homeFilteredProducts.length === 1 ? 'Product' : 'Products'}`}
            </p>
          </div>
          {isSearching ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-bold text-neutral-600 hover:text-primary bg-neutral-100 hover:bg-neutral-200 px-3 py-1.5 rounded-full transition-colors shrink-0"
            >
              Clear
            </button>
          ) : (
            <button
              onClick={openCategoriesList}
              className="text-xs font-bold text-gold-600 hover:text-gold-700 bg-gold-50 px-3 py-1.5 rounded-full border border-gold-200 transition-colors shrink-0"
            >
              {lang === 'ta' ? 'பிரிவுகள்' : (isShopHome ? 'Categories' : 'All Categories')}
            </button>
          )}
        </div>

        {homeFilteredProducts.length === 0 ? (
          <div className="text-center py-12 text-neutral-400">
            <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p>{t.noProducts}</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {visibleHomeProducts.map(renderProductCard)}
            </div>
            {!isSearching && (hasMoreToShow || hasMore) && (
              <div className="mt-6 flex flex-col items-center justify-center gap-2 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
                  <div className="w-4 h-4 border-2 border-gold-500 border-t-transparent rounded-full animate-spin"></div>
                  <span>Scroll down for next 10 products...</span>
                </div>
                <button
                  type="button"
                  onClick={() => setHomeVisibleCount(prev => prev + 10)}
                  className="text-xs font-bold text-gold-600 hover:text-gold-700 bg-gold-50 hover:bg-gold-100 px-4 py-1.5 rounded-full border border-gold-200 transition-colors"
                >
                  Load 10 More ({homeFilteredProducts.length - visibleHomeProducts.length} left)
                </button>
              </div>
            )}
            {isSearching && renderRelatedProductsGrid(scopedProducts, homeFilteredProducts, true)}
          </>
        )}
      </div>
    );
  };

  const cartTotalAmount = Math.round(cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0));
  // Calculate delivery fee: Only apply the highest delivery charge among all products, once per order
  const deliveryFee = (deliveryMethod === 'home' && cart.length > 0)
    ? Math.max(...cart.map(item => item.product.deliveryCharge ?? 30))
    : 0;
  const rawDiscount = appliedCoupon ? Math.round(cartTotalAmount * (appliedCoupon.discountPercent / 100)) : 0;
  const discountAmount = (appliedCoupon && appliedCoupon.maxDiscount && rawDiscount > appliedCoupon.maxDiscount)
    ? appliedCoupon.maxDiscount
    : rawDiscount;
  const finalTotal = Math.round(cartTotalAmount + deliveryFee - discountAmount);

  const cartItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleValidateCoupon = async () => {
    if (!couponInput.trim()) return;
    setCouponError('');
    try {
      const res = await fetch(`${API_BASE}/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponInput, totalAmount: cartTotalAmount })
      });
      const data = await res.json();
      if (data.success) {
        setAppliedCoupon({ 
          code: couponInput.toUpperCase(), 
          discountPercent: data.discountPercent,
          minOrderValue: data.minOrderValue,
          maxDiscount: data.maxDiscount
        });
        setCouponInput('');
      } else {
        setCouponError(data.error || 'Invalid coupon');
        setAppliedCoupon(null);
      }
    } catch (err) {
      setCouponError('Failed to validate coupon');
    }
  };

  const processCheckoutAndClearCart = async (paymentMethod: string) => {
    if (!customerName || !customerPhone) {
      setCheckoutError(t.enterDetails);
      return false;
    }

    // Validate Indian phone number format (10 digits)
    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneRegex.test(customerPhone.trim())) {
      setCheckoutError(t.invalidPhone);
      return false;
    }

    if (!isPhoneVerified) {
      setCheckoutError(t.unverifiedPhoneError);
      return false;
    }

    if (deliveryMethod === 'home') {
      if (!validateAddress()) {
        return false;
      }
      if (distance !== null && distance > 5) {
        setCheckoutError(t.tooFarError);
        return false;
      }
    }

    setCheckoutError('');
    console.log(`[CHECKOUT] processCheckoutAndClearCart called for: ${paymentMethod}`);

    try {
      const payload = {
        customerName,
        customerPhone,
        paymentMethod,
        totalAmount: finalTotal,
        couponCode: appliedCoupon?.code,
        discountAmount: discountAmount,
        shippingAddress: deliveryMethod === 'home' ? (
          (savedAddresses.length > 0 && typeof deliveryAddress === 'string' && savedAddresses.find(a => `${a.fullName} - ${a.mobile}\n${a.houseNo}, ${a.street}\n${a.city}, ${a.state} - ${a.pincode}` === deliveryAddress))
          || (useStructuredAddress ? {
            addressText: deliveryAddress,
            mapsLink: checkoutAddressFields.mapsLink
          } : deliveryAddress)
        ) : null,
        items: cart,
        deliveryMethod,
        utrNumber: utrNumber ? utrNumber.trim() : undefined
      };
      await checkoutCart(payload);

      // Refresh global orders so the Admin Panel sees the new order immediately (only relevant if this browser session is an admin)
      if (localStorage.getItem('adminToken')) {
        fetchOrders().then(data => setOrders(Array.isArray(data) ? data : [])).catch(console.error);
      }

      setProducts(prev => prev.map(p => {
        const cartItem = cart.find(ci => ci.product.id === p.id);
        if (cartItem && p.stock !== undefined) {
          return { ...p, stock: Math.max(0, p.stock - cartItem.quantity) };
        }
        return p;
      }));
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setAppliedCoupon(null);
      setTimeout(() => setIsCartOpen(false), 500);
      toast.success("✅ Order placed successfully! Check 'My Orders' in your Account.");
      return true;
    } catch (err) {
      console.error("Failed to checkout cart", err);
      // fallback just empty if fail but WhatsApp is opened
      return true;
    }
  };

  const handleWhatsAppCheckout = async () => {
    if (cart.length === 0) return;
    if (!customerName || !customerPhone) {
      toast.error("Please enter your name and phone number!");
      setCheckoutError(t.enterDetails);
      return;
    }

    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneRegex.test(customerPhone.trim())) {
      toast.error("Please enter a valid 10-digit mobile number!");
      setCheckoutError(t.invalidPhone);
      return;
    }

    if (!isPhoneVerified && !customerToken) {
      toast.error("Please login or verify your mobile number first!");
      setCheckoutError(t.unverifiedPhoneError);
      openModal('auth');
      return;
    }

    if (deliveryMethod === 'home') {
      if (!validateAddress()) {
        return;
      }
      if (distance !== null && distance > 5) {
        toast.error("Delivery unavailable for locations beyond 5KM radius!");
        setCheckoutError(t.tooFarError);
        return;
      }
    }

    setIsCheckoutProcessing(true);
    try {
      let message = `*NEW ORDER ALERT* 🚀\n\n*Customer*: ${customerName}\n*Phone*: ${customerPhone}\n\n`;
      cart.forEach(item => {
        message += `- ${item.product.name} (x${item.quantity}) = ₹${Math.round(item.product.price * item.quantity)}\n`;
      });
      message += `\n*Cart Total: ₹${cartTotalAmount}*`;
      if (appliedCoupon) {
         message += `\n*Discount: -₹${Math.round(cartTotalAmount * (appliedCoupon.discountPercent / 100))} (${appliedCoupon.discountPercent}%)*`;
      }
      message += `\n*Delivery Fee: ₹${deliveryFee}* ${deliveryFee === 0 ? '(FREE)' : ''}`;
      message += `\n*Final Total: ₹${finalTotal}*`;
      message += `\n\n*Method*: ${deliveryMethod === 'home' ? 'Home Delivery' : 'Shop Pickup'}`;
      if (deliveryMethod === 'home') {
        message += `\n\n*Delivery Address*:\n${deliveryAddress}`;
      }
      message += `\n\nPlease confirm my order!`;

      // Save the order to Database
      const isSaved = await processCheckoutAndClearCart('WhatsApp Order');
      if (!isSaved) return;

      const encodedMsg = encodeURIComponent(message);
      window.open(`https://wa.me/${settings.admin_phone?.replace(/\D/g, '') || '918189940301'}?text=${encodedMsg}`, '_blank');
      setAppliedCoupon(null);
      setTimeout(() => setIsCartOpen(false), 500);
    } catch (err: any) {
      console.error(err);
      toast.error("Failed to process order!");
    } finally {
      setIsCheckoutProcessing(false);
    }
  };

  const handleRazorpayCheckout = async () => {
    if (!customerName || customerPhone.length !== 10) {
      toast.error("Please enter a valid Name and 10-digit Phone Number!");
      return;
    }
    if (!isPhoneVerified && !customerToken) {
      toast.error("Please login or verify your mobile number first!");
      openModal('auth');
      return;
    }
    if (deliveryMethod === 'home') {
      if (!validateAddress()) {
        return;
      }
    }

    setIsCheckoutProcessing(true);
    try {
      const payload = {
        customerName,
        customerPhone,
        paymentMethod: 'Razorpay',
        totalAmount: finalTotal,
        couponCode: appliedCoupon?.code,
        discountAmount: discountAmount,
        shippingAddress: deliveryMethod === 'home' ? (
          (savedAddresses.length > 0 && typeof deliveryAddress === 'string' && savedAddresses.find(a => `${a.fullName} - ${a.mobile}\n${a.houseNo}, ${a.street}\n${a.city}, ${a.state} - ${a.pincode}` === deliveryAddress))
          || (useStructuredAddress ? {
            addressText: deliveryAddress,
            mapsLink: checkoutAddressFields.mapsLink
          } : deliveryAddress)
        ) : null,
        items: cart,
        deliveryMethod,
        userId: customerPhone
      };

      const res = await fetch(`${API_BASE}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || "Checkout failed");
      }

      if (!window.Razorpay) {
        toast.error("Payment system is still loading. Please wait a second.");
        return;
      }

      const options = {
        key: data.key,
        amount: data.amount,
        currency: "INR",
        name: "Rappani Store",
        description: "Order Payment",
        image: "/logo.png",
        order_id: data.razorpayOrderId,
        handler: async function (response: any) {
          setIsVerifyingPayment(true);
          try {
            const verifyRes = await fetch(`${API_BASE}/razorpay/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: data.orderId,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature
              })
            });
            const verifyData = await verifyRes.json();
            if (verifyData.success) {
              toast.success("✅ Payment successful! Order placed.");
              setOrderSuccessModal(data.orderId);
              setCart([]);
              localStorage.removeItem('rappani_cart');
              setAppliedCoupon(null);
              if (localStorage.getItem('adminToken')) {
                fetchOrders().then(d => setOrders(Array.isArray(d) ? d : [])).catch(console.error);
              }
              setIsCartOpen(false);
            } else {
              toast.error("Payment verification failed! " + verifyData.error);
            }
          } catch (verifyErr: any) {
            toast.error("Verification error: " + verifyErr.message);
          } finally {
            setIsVerifyingPayment(false);
          }
        },
        prefill: {
          name: customerName,
          contact: customerPhone
        },
        theme: {
          color: "#000000"
        }
      };
      
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (response: any){
        toast.error("Payment Failed! Reason: " + response.error.description);
      });
      rzp.open();
    } catch (err: any) {
      toast.error(err.message || "Failed to initialize payment");
    } finally {
      setIsCheckoutProcessing(false);
    }
  };

  const handleRetryPayment = async (order: any) => {
    try {
      if (!window.Razorpay) {
        toast.error("Payment system loading...");
        return;
      }
      
      const keyRes = await fetch(`${API_BASE}/razorpay/key`);
      const keyData = await keyRes.json();
      
      const options = {
        key: keyData.key,
        amount: Math.round(order.totalAmount * 100),
        currency: "INR",
        name: "Rappani Store",
        description: "Retry Order Payment",
        image: "/logo.png",
        order_id: order.razorpayOrderId,
        handler: async function (response: any) {
          const verifyRes = await fetch(`${API_BASE}/razorpay/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: order.id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature
            })
          });
          const verifyData = await verifyRes.json();
          if (verifyData.success) {
            toast.success("✅ Payment successful! Order placed.");
            setOrderSuccessModal(order.id);
            // Refresh this customer's own order history to show the updated status
            fetch(`${API_BASE}/orders/customer/${customerPhone}`)
              .then(res => res.json())
              .then(data => {
                if (Array.isArray(data)) setCustomerOrders(data);
              });
            if (localStorage.getItem('adminToken')) {
              fetchOrders().then(d => setOrders(Array.isArray(d) ? d : [])).catch(console.error);
            }
          } else {
            toast.error("Payment verification failed! " + verifyData.error);
          }
        },
        prefill: {
          name: order.customerName,
          contact: order.customerPhone
        },
        theme: {
          color: "#000000"
        }
      };
      
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (response: any){
        toast.error("Payment Failed! Reason: " + response.error.description);
      });
      rzp.open();
    } catch (err: any) {
      toast.error("Failed to retry payment");
    }
  };

  const handleGPayCheckout = async (e: React.MouseEvent<HTMLButtonElement | HTMLAnchorElement>) => {
    e.preventDefault();
    if (!customerName || !customerPhone) {
      setCheckoutError(t.enterDetails);
      toast.error(t.enterDetails);
      return;
    }
    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneRegex.test(customerPhone.trim())) {
      setCheckoutError(t.invalidPhone);
      toast.error(t.invalidPhone);
      return;
    }

    if (!isPhoneVerified) {
      setCheckoutError(t.unverifiedPhoneError);
      toast.error(t.unverifiedPhoneError);
      return;
    }

    if (deliveryMethod === 'home') {
      if (!deliveryAddress.trim()) {
        setCheckoutError(t.enterAddress);
        toast.error(t.enterAddress);
        return;
      }
      if (distance !== null && distance > 5) {
        setCheckoutError(t.tooFarError);
        toast.error(t.tooFarError);
        return;
      }
    }

    setCheckoutError('');

    try {
      await navigator.clipboard.writeText('mohammedazzam200512@okaxis');
      toast.success("✅ UPI ID Copied!");
    } catch (err) {
      console.log('Clipboard copy failed');
    }

    openModal('gpay');
  };

  const handleGPayConfirm = async () => {
    if (isCheckoutProcessing) return;
    const utrRegex = /^[0-9]{12}$/;
    if (!utrRegex.test(utrNumber.trim())) {
      setCheckoutError('Please enter a valid 12-digit UTR/Ref No. from your bank app.');
      toast.error('Please enter a valid 12-digit UTR/Ref No.');
      return;
    }

    setCheckoutError('');
    setIsCheckoutProcessing(true);
    console.log(`[CHECKOUT] GPay Confirm clicked. This WILL save to DB.`);
    try {
      const success = await processCheckoutAndClearCart(`GPay Order`);
      if (success) {
        goBackOneStep(() => setShowGPayConfirm(false));
        setUtrNumber('');
      }
    } finally {
      setIsCheckoutProcessing(false);
    }
  };

  
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !reviewName || !reviewText) return;
    
    setIsSubmittingReview(true);
    try {
      const res = await fetch(`${API_BASE}/products/${selectedProduct.id}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: reviewRating, review: reviewText, customerName: reviewName })
      });
      if (res.ok) {
        const newReview = { rating: reviewRating, review: reviewText, customerName: reviewName, createdAt: new Date().toISOString() };
        setSelectedProduct(prev => prev ? { ...prev, reviews: [...(prev.reviews || []), newReview] } : prev);
        setProducts(prev => prev.map(p => p.id === selectedProduct.id ? { ...p, reviews: [...(p.reviews || []), newReview] } : p));
        setReviewText('');
        setReviewRating(5);
        setReviewName('');
      } else {
        toast.error("Failed to submit review");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error submitting review");
    } finally {
      setIsSubmittingReview(false);
    }
  };


  return (
    <div className="bg-gold-50 font-sans text-primary pb-20 min-h-screen max-w-md md:max-w-6xl mx-auto shadow-2xl relative overflow-x-hidden border-x border-neutral-300">
      <Toaster position="top-center" />

      {/* Top Header */}
      
      <header className="sticky top-0 z-50 glass-dark shadow-md border-b border-gold-500/20">
        <div className="px-4 py-4 flex items-center justify-between">
          {selectedShopId ? (() => {
            const shop = publicShops.find(s => s.id === selectedShopId);
            return (
              <div className="flex items-center gap-3 w-full">
                <button onClick={() => goBackOneStep(() => { setSelectedShopId(null); setCurrentTab('home'); navigate('/'); })} className="p-2 -ml-2 rounded-full hover:bg-white/10 text-white transition-colors shrink-0">
                   <ArrowLeft className="w-6 h-6" />
                </button>
                <div className="flex items-center gap-3 flex-1 overflow-hidden cursor-pointer" onClick={() => openTab('home')}>
                  <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-lg shrink-0 overflow-hidden p-1">
                    {shop?.logo ? (
                      <img src={getPremiumImageUrl(shop.logo)} alt={shop.name} className="w-full h-full object-contain" />
                    ) : (
                      <Store className="w-6 h-6 text-gold-500" />
                    )}
                  </div>
                  <div className="overflow-hidden">
                    <h1 className="font-black text-lg leading-tight tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-gold-100 to-gold-500 uppercase drop-shadow-sm truncate">
                      {shop?.name || 'Shop'}
                    </h1>
                    <p className="text-[10px] text-neutral-300 flex items-center gap-1 opacity-90 tracking-widest font-medium uppercase mt-0.5 truncate">
                      {shop?.shopCategory || 'Marketplace Store'} <Sparkles className="w-3 h-3 text-gold-500 shrink-0" />
                    </p>
                  </div>
                </div>
              </div>
            );
          })() : (
             <div 
               onClick={() => {
                 setSelectedCategory('All');
                 openTab('home', true);
               }}
               className="flex items-center gap-3 cursor-pointer select-none active:scale-95 transition-all"
             >
               <div className="w-10 h-10 bg-gradient-to-br from-gold-500 to-gold-600 rounded-xl flex items-center justify-center text-white font-black text-2xl italic shadow-lg shadow-gold-500/20">
                 R
               </div>
               <div>
                 <h1 className="font-black text-2xl leading-tight tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-gold-100 to-gold-500 uppercase drop-shadow-sm">{t.storeName}</h1>
                 <p className="text-[10px] text-neutral-300 flex items-center gap-1 opacity-90 tracking-widest font-medium uppercase mt-0.5">
                   Marketplace <Sparkles className="w-3 h-3 text-gold-500" />
                 </p>
               </div>
             </div>
          )}
          {!selectedShopId && (
            <div className="flex items-center gap-4 shrink-0">
              <div onClick={() => openTab('account')} className="flex items-center gap-1 cursor-pointer font-medium text-sm">
                Login
              </div>
              <div onClick={() => openTab('cart')} className="relative cursor-pointer md:hidden">
                <ShoppingCart className="w-6 h-6 text-white" />
                {cartItemsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-yellow-500 text-black text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-white">
                    {cartItemsCount}
                  </span>
                )}
              </div>
            </div>
          )}
          {selectedShopId && (
             <div className="flex items-center gap-3 shrink-0">
              <div onClick={() => openTab('cart')} className="relative cursor-pointer md:hidden">
                <ShoppingCart className="w-6 h-6 text-white" />
                {cartItemsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-yellow-500 text-black text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-white">
                    {cartItemsCount}
                  </span>
                )}
              </div>
             </div>
          )}
        </div>
        {/* Search Bar with Related Suggestions & Deletable Search History */}
        {(currentTab === 'home' || currentTab === 'products') && (
          <div className="px-4 pb-3" ref={searchContainerRef}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveSearchHistory(searchQuery);
                setIsSearchFocused(false);
              }}
              className="relative"
            >
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input 
                type="text" 
                placeholder={
                  currentTab === 'products' && !showCategoryProductsPage
                    ? "Search for Products..."
                    : currentTab === 'products' && showCategoryProductsPage
                      ? `Search in ${selectedCategory === 'All' ? 'All Products' : getCategoryName(selectedCategory)}...`
                      : selectedShopId
                        ? "Search in this shop..."
                        : "Search for Products, Brands and More"
                }
                className="w-full bg-white text-primary border-0 rounded-sm py-2.5 pl-10 pr-10 focus:outline-none shadow-inner text-sm"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onClick={() => setIsSearchFocused(true)}
                onBlur={() => {
                  if (skipNextBlurSaveRef.current) {
                    skipNextBlurSaveRef.current = false;
                    return;
                  }
                  if (searchQuery.trim().length >= 2) {
                    saveSearchHistory(searchQuery);
                  }
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchFocused(true);
                }}
              />
              {isSearching && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchQuery('');
                    setIsSearchFocused(true);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-neutral-400 hover:text-primary hover:bg-neutral-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* Search History & Related Suggestions Dropdown */}
              {isSearchFocused && (
                (!isSearching && searchHistory.length > 0) ||
                (isSearching && searchSuggestions.length > 0)
              ) && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white text-primary rounded-xl shadow-2xl border border-neutral-200 overflow-hidden z-[90] max-h-80 overflow-y-auto">
                  {!isSearching ? (
                    <div>
                      <div className="px-3.5 py-2 bg-neutral-50 border-b border-neutral-100 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-gold-500" />
                          Recent Searches
                        </span>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={clearAllSearchHistory}
                          className="text-[11px] font-bold text-red-500 hover:text-red-600"
                        >
                          Clear All
                        </button>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {searchHistory.map((term) => (
                          <div
                            key={term}
                            className="flex items-center justify-between px-3.5 py-2 hover:bg-gold-50/70 transition-colors group"
                          >
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => selectSearchSuggestion(term)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer"
                            >
                              <Clock className="w-4 h-4 text-neutral-400 shrink-0" />
                              <span className="text-sm font-medium text-primary truncate">{term}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete search history ${term}`}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => deleteSearchHistoryItem(term, e)}
                              className="p-1.5 -mr-1 rounded-full text-neutral-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="px-3.5 py-2 bg-neutral-50 border-b border-neutral-100">
                        <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-gold-500" />
                          Related Suggestions
                        </span>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {searchSuggestions.map((s) => (
                          <button
                            type="button"
                            key={`${s.type}-${s.label}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectSearchSuggestion(s.label)}
                            className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-gold-50/70 cursor-pointer transition-colors text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {s.type === 'history' ? (
                                <Clock className="w-4 h-4 text-neutral-400 shrink-0" />
                              ) : s.type === 'category' ? (
                                <Tag className="w-4 h-4 text-gold-500 shrink-0" />
                              ) : (
                                <Search className="w-4 h-4 text-neutral-400 shrink-0" />
                              )}
                              <span className="text-sm font-medium text-primary truncate">{s.label}</span>
                            </div>
                            <span className="text-[10px] font-bold uppercase text-neutral-400 ml-2 shrink-0">
                              {s.type === 'history' ? 'Recent' : s.type === 'category' ? 'Category' : 'Product'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>
        )}
      </header>

      {/* Classic Premium Limited Time Offer Banner */}
      {activeOffers.length > 0 && !isSearching && (
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-slate-100 py-2.5 px-4 sm:px-6 border-y border-amber-500/30 shadow-lg relative z-[45] transition-all">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-4 text-xs">
            {/* Left Section: Title & Badge */}
            <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
              <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 px-2.5 py-0.5 rounded-full font-semibold text-[10px] tracking-wider uppercase">
                <Sparkles size={12} className="text-amber-400 shrink-0" />
                LIMITED TIME OFFER
              </div>
              <span className="hidden md:inline text-amber-500/40 font-light">|</span>
              <span className="font-semibold text-slate-100 tracking-wide text-xs sm:text-sm">
                {activeOffers[0].offerTitle || 'SPECIAL OFFER IN RAPPANI STORE'}
              </span>
            </div>

            {/* Right Section: Code, Timer & Action Button */}
            <div className="flex items-center gap-2.5 sm:gap-4 flex-wrap justify-center">
              {/* Coupon Code Pill */}
              <div className="bg-slate-900/90 border border-amber-500/30 rounded-full px-3 py-1 text-[11px] font-medium text-amber-300/90 flex items-center gap-1.5 shadow-inner">
                <span className="text-slate-400">Code:</span>
                <span className="font-mono font-bold text-amber-300 tracking-wider select-all">{activeOffers[0].code}</span>
              </div>

              {/* Countdown Timer */}
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-medium">
                <Clock size={13} className="text-amber-400/90 shrink-0" />
                <span className="text-slate-400">Ends In:</span>
                <span className="font-mono font-bold text-amber-300 bg-slate-950 border border-amber-500/25 px-2 py-0.5 rounded text-xs tracking-wider shadow-sm">
                  {getPromoCountdown(activeOffers[0].expiryTime)}
                </span>
              </div>

              {/* Action Button */}
              <button 
                onClick={() => handleUsePromoCoupon(activeOffers[0])}
                className="bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold px-4 py-1.5 rounded-full text-xs transition-all shadow-md active:scale-95 cursor-pointer border border-amber-300/40 tracking-wider uppercase ml-1"
              >
                USE COUPON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area based on Tab */}
      <main className="px-4 py-4 space-y-6 overflow-hidden pb-24">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${currentTab}-${showCategoryProductsPage ? selectedCategory : 'list'}`}
            initial={{ opacity: 0, x: 15 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -15 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="w-full"
          >
        
        {currentTab === 'home' && (
          <div className="space-y-4 -mx-4 px-4 pb-4">
            {!selectedShopId ? (
              // MARKETPLACE HOME - ALL SHOPS & ALL PRODUCTS
              <div className={`space-y-6 ${isSearching ? 'pt-1' : 'pt-4'}`}>
                {!isSearching && (
                  <div className="bg-white rounded-2xl shadow-sm p-5 border border-neutral-100">
                     <h2 className="text-xl font-black text-primary mb-2 flex items-center gap-2">
                       <Store className="w-6 h-6 text-gold-500" />
                       Available Shops
                     </h2>
                     <p className="text-sm text-neutral-500 mb-6">Select a shop to explore their products and offers.</p>
                     
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     {publicShops.map((shop, idx) => (
                        <div 
                          key={idx} 
                          onClick={() => openShopPage(shop.id)}
                          className="bg-white rounded-xl shadow-sm border border-neutral-200 overflow-hidden cursor-pointer hover:border-gold-500 hover:shadow-md transition-all group"
                        >
                          <div className="h-32 w-full bg-neutral-100 relative overflow-hidden">
                             {shop.banner ? (
                               <img src={getPremiumImageUrl(shop.banner)} alt={shop.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                             ) : (
                               <div className="w-full h-full bg-gradient-to-r from-blue-100 to-purple-100 flex items-center justify-center">
                                 <Store className="w-12 h-12 text-blue-300 opacity-50" />
                               </div>
                             )}
                             <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
                             <div className="absolute bottom-3 left-3 flex items-center gap-3">
                               <div className="w-12 h-12 bg-white rounded-lg p-1 shadow-md">
                                 {shop.logo ? (
                                   <img src={getPremiumImageUrl(shop.logo)} alt={shop.name} className="w-full h-full object-contain" />
                                 ) : (
                                   <div className="w-full h-full bg-blue-50 flex items-center justify-center rounded-md">
                                     <Store className="w-6 h-6 text-blue-500" />
                                   </div>
                                 )}
                               </div>
                               <div>
                                 <h3 className="font-bold text-white text-lg drop-shadow-sm">{shop.name}</h3>
                                 <span className="text-[10px] bg-gold-500 text-black px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">
                                   {shop.shopCategory || 'Store'}
                                 </span>
                               </div>
                             </div>
                          </div>
                          <div className="p-4">
                            <p className="text-xs text-neutral-600 line-clamp-2 mb-3">{shop.shortDescription || shop.description || 'Welcome to our store. Click to view products.'}</p>
                            <div className="flex items-center justify-between">
                               <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                                 <MapPin className="w-3.5 h-3.5" />
                                 <span className="truncate max-w-[120px]">{shop.location || 'Location not available'}</span>
                               </div>
                               <button className="text-xs font-bold bg-black text-white px-4 py-2 rounded-lg hover:bg-gold-500 hover:text-black transition-colors">
                                 Visit Shop
                               </button>
                            </div>
                          </div>
                        </div>
                     ))}
                   </div>
                  </div>
                )}

                {/* All Products on Home Page (or Search Results when searching) */}
                {renderHomeProductsSection(
                  isSearching
                    ? `Search Results for "${searchQuery.trim()}"`
                    : (lang === 'ta' ? 'அனைத்து பொருட்கள்' : 'All Products'),
                  false
                )}
              </div>
            ) : (
              // INDIVIDUAL SHOP HOME
              (() => {
                const shop = publicShops.find(s => s.id === selectedShopId);
                
                if (publicShops.length === 0) {
                   return (
                     <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
                       <div className="w-10 h-10 border-4 border-gold-500 border-t-transparent rounded-full animate-spin mb-4"></div>
                       <p className="text-neutral-500 font-medium">Loading shop details...</p>
                     </div>
                   );
                }

                if (!shop) {
                   return (
                     <div className="flex flex-col items-center justify-center py-20 px-4 text-center bg-white rounded-2xl shadow-sm border border-neutral-100 mt-4">
                       <Store className="w-16 h-16 text-neutral-300 mb-4" />
                       <h2 className="text-xl font-black text-primary mb-2">Shop Not Found</h2>
                       <p className="text-sm text-neutral-500 mb-6">The shop you are looking for does not exist or is currently unavailable.</p>
                       <button onClick={() => goBackOneStep(() => { setSelectedShopId(null); setCurrentTab('home'); navigate('/'); })} className="premium-button px-6 py-2 rounded-xl text-sm font-bold">
                         Browse All Shops
                       </button>
                     </div>
                   );
                }

                const shopProducts = publicProducts.filter(p => p.shopId === selectedShopId);
                const shopSlideProducts = shopProducts.filter(p => p.image).slice(0, 5);
                
                return (
                  <div className="space-y-4 pt-2">
                    {!isSearching && (
                      <>
                    {/* Shop Banner Header */}
                    <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-neutral-100">
                       <div className="h-40 sm:h-56 w-full relative">
                         {shop?.banner ? (
                           <img src={getPremiumImageUrl(shop.banner)} alt={shop?.name} className="w-full h-full object-cover" />
                         ) : (
                           <div className="w-full h-full bg-gradient-to-r from-blue-100 to-purple-100 flex items-center justify-center">
                             <Store className="w-16 h-16 text-blue-300 opacity-50" />
                           </div>
                         )}
                         <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
                         <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 flex items-end gap-4">
                           <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-xl p-1.5 shadow-xl shrink-0">
                             {shop?.logo ? (
                               <img src={getPremiumImageUrl(shop.logo)} alt={shop?.name} className="w-full h-full object-contain" />
                             ) : (
                               <div className="w-full h-full bg-blue-50 flex items-center justify-center rounded-lg">
                                 <Store className="w-8 h-8 text-blue-500" />
                               </div>
                             )}
                           </div>
                           <div className="pb-1">
                             <h2 className="font-black text-2xl sm:text-3xl text-white drop-shadow-md">{shop?.name}</h2>
                             <p className="text-gold-400 text-xs sm:text-sm font-medium tracking-wide drop-shadow-sm flex items-center gap-1.5 mt-1">
                               <MapPin className="w-3.5 h-3.5" /> {shop?.location || 'Location not available'}
                               <span className="mx-1 text-white/30">•</span>
                               <span className={shop?.status === 'closed' ? 'text-rose-400' : 'text-emerald-400'}>
                                 {shop?.status === 'closed' ? 'Closed Now' : 'Open Now'}
                               </span>
                             </p>
                           </div>
                         </div>
                       </div>
                       
                       {/* Shop About & Contact Info */}
                       {(shop?.about || shop?.phone || shop?.whatsapp || shop?.instagram || shop?.openingTime) && (
                         <div className="p-4 sm:p-6 bg-white">
                           {shop?.about && (
                             <p className="text-sm text-neutral-600 leading-relaxed mb-4 whitespace-pre-wrap">{shop.about}</p>
                           )}
                           <div className="flex flex-wrap gap-4 pt-4 border-t border-neutral-100">
                             {shop?.phone && (
                               <a href={`tel:${shop.phone}`} className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-neutral-100 px-3 py-1.5 rounded-lg hover:bg-neutral-200 transition-colors">
                                 <Phone className="w-4 h-4 text-blue-500" /> Call Us
                               </a>
                             )}
                             {shop?.whatsapp && (
                               <a href={`https://wa.me/${shop.whatsapp}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-green-50 px-3 py-1.5 rounded-lg hover:bg-green-100 transition-colors">
                                 <MessageCircle className="w-4 h-4 text-green-500" /> WhatsApp
                               </a>
                             )}
                             {shop?.email && (
                               <a href={`mailto:${shop.email}`} className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-red-50 px-3 py-1.5 rounded-lg hover:bg-red-100 transition-colors">
                                 <Mail className="w-4 h-4 text-red-500" /> Email
                               </a>
                             )}
                             {shop?.instagram && (
                               <a href={getInstagramUrl(shop.instagram)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-pink-50 px-3 py-1.5 rounded-lg hover:bg-pink-100 transition-colors">
                                 <Instagram className="w-4 h-4 text-pink-500" /> Instagram
                               </a>
                             )}
                             {shop?.openingTime && shop?.closingTime && (
                               <div className="flex items-center gap-2 text-xs font-medium text-neutral-600 bg-neutral-50 px-3 py-1.5 rounded-lg border border-neutral-200">
                                 <Clock className="w-4 h-4 text-orange-500" /> {shop.openingTime} - {shop.closingTime}
                               </div>
                             )}
                           </div>
                         </div>
                       )}
                    </div>
                    
                    {/* Shop Categories */}
                    <div className="bg-white rounded-2xl shadow-sm p-4">
                      <div className="flex justify-between items-center mb-4">
                        <h3 className="text-base font-bold text-primary">Categories in {shop?.name}</h3>
                        <button onClick={openCategoriesList} className="text-xs font-bold text-gold-600 hover:text-gold-700">View All</button>
                      </div>
                      <div className="flex overflow-x-auto no-scrollbar gap-4 pb-2">
                        <div onClick={() => openCategoryProducts('All')} className="flex flex-col items-center gap-1.5 cursor-pointer min-w-[70px]">
                           <div className="w-14 h-14 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-500 shadow-sm hover:scale-105 transition-transform"><LayoutGrid className="w-6 h-6"/></div>
                           <span className="text-xs font-bold text-primary text-center leading-tight">All Products</span>
                        </div>
                        {displayCategories.map((cat, idx) => (
                          <div key={cat.id || idx} onClick={() => openCategoryProducts(cat.name)} className="flex flex-col items-center gap-1.5 cursor-pointer min-w-[72px]">
                            <div className="w-14 h-14 bg-gold-500/10 rounded-2xl overflow-hidden flex items-center justify-center text-gold-500 border border-gold-500/20 hover:scale-105 transition-transform text-2xl">
                               {cat.image ? (
                                 <img src={getPremiumImageUrl(cat.image)} alt={getCategoryName(cat.name)} className="w-full h-full object-cover" />
                               ) : (
                                 cat.icon || <Tag className="w-5 h-5" />
                               )}
                            </div>
                            <span className="text-[10px] font-semibold text-center text-primary-light leading-tight line-clamp-2 max-w-[72px]">{getCategoryName(cat.name)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Shop Auto-Sliding Banner (if shop has products) */}
                    {shopSlideProducts.length > 0 && (
                      <div 
                        className="relative w-full h-48 bg-white rounded-2xl overflow-hidden shadow-sm mt-4 group"
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        onMouseEnter={() => setIsSliderPaused(true)}
                        onMouseLeave={() => setIsSliderPaused(false)}
                      >
                         <div className="flex w-full h-full transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${currentSlide * 100}%)` }}>
                            {shopSlideProducts.map((product, idx) => (
                              <div key={idx} className="w-full h-full flex-shrink-0 relative bg-gradient-to-r from-violet-50 to-indigo-50 flex items-center p-4 cursor-pointer" onClick={() => openProductDetails(product)}>
                                 <div className="w-1/2 z-10 pl-2">
                                   <span className="text-[10px] font-bold uppercase tracking-wider bg-red-500 text-white px-2 py-1 rounded inline-block mb-2 shadow-sm">Popular</span>
                                   <h2 className="text-lg font-bold leading-tight mb-2 text-primary line-clamp-2">{product.name}</h2>
                                   <div className="flex items-baseline gap-1 mb-3">
                                     <span className="text-lg font-black text-gold-500">₹{product.price}</span>
                                   </div>
                                   <button className="premium-button text-[10px] font-bold px-4 py-2 shadow-sm rounded-sm uppercase tracking-wide">Buy Now</button>
                                 </div>
                                 <div className="w-1/2 h-full flex justify-end items-center relative pr-2">
                                    <img src={getPremiumImageUrl(product.image) || "https://placehold.co/400x400?text=No+Image"} alt={product.name} className="h-full max-h-36 object-contain mix-blend-multiply drop-shadow-md" />
                                 </div>
                              </div>
                            ))}
                         </div>
                         <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-2 z-20">
                           {shopSlideProducts.map((_, idx) => (
                             <div key={idx} onClick={(e) => { e.stopPropagation(); setCurrentSlide(idx); }} className="p-2 cursor-pointer flex items-center justify-center">
                               <div className={`w-6 h-1.5 rounded-full transition-colors ${currentSlide === idx ? 'bg-primary' : 'bg-gray-300/80'}`} />
                             </div>
                           ))}
                         </div>
                      </div>
                    )}
                      </>
                    )}

                    {/* All Products in this Shop (or Search Results when searching) */}
                    {renderHomeProductsSection(
                      isSearching
                        ? `Search Results for "${searchQuery.trim()}"`
                        : `All Products in ${shop?.name || 'Shop'}`,
                      true
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}
{currentTab === 'shops' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-primary mb-4">All Shops</h2>
            {publicShops.length === 0 ? (
              <div className="text-center text-neutral-500 py-10 bg-white rounded-2xl shadow-sm border border-neutral-200">
                 No shops available at the moment.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {publicShops.map((shop, idx) => (
                  <div 
                    key={idx} 
                    onClick={() => openShopPage(shop.id)}
                    className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-4 flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-gold-500 hover:shadow-md transition-all group"
                  >
                    <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Store className="w-8 h-8" />
                    </div>
                    <div className="text-center">
                      <h3 className="text-lg font-bold text-primary group-hover:text-gold-600 transition-colors">{shop.name}</h3>
                      <p className="text-sm text-neutral-500 line-clamp-2 mt-1">{shop.description || 'Welcome to our store'}</p>
                    </div>
                    <button className="mt-2 w-full premium-button py-2 rounded-xl text-sm font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                      Visit Store
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {currentTab === 'products' && !showCategoryProductsPage && (
          <div className="space-y-4">
            {isSearching ? (
              <div className="space-y-3">
                <div className="bg-white rounded-2xl shadow-sm p-3.5 sm:p-4 border border-neutral-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-primary truncate">
                      Search Results for "{searchQuery.trim()}"
                    </h2>
                    <p className="text-xs text-neutral-500">
                      {homeFilteredProducts.length} {homeFilteredProducts.length === 1 ? 'Product' : 'Products'} found
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-bold text-neutral-600 hover:text-primary bg-neutral-100 hover:bg-neutral-200 px-3 py-1.5 rounded-full transition-colors shrink-0"
                  >
                    Clear
                  </button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {homeFilteredProducts.length === 0 ? (
                    <div className="col-span-full text-center py-12 text-neutral-400 bg-white rounded-2xl border border-neutral-100">
                      <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
                      <p>{t.noProducts}</p>
                    </div>
                  ) : (
                    homeFilteredProducts.map(renderProductCard)
                  )}
                </div>
                {renderRelatedProductsGrid(scopedProducts, homeFilteredProducts, false)}
              </div>
            ) : (
            /* Categories Page - ONLY Categories in Separate Neat Boxes */
            <div className="bg-white rounded-2xl shadow-sm p-4 sm:p-5 border border-neutral-100">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-primary flex items-center gap-2">
                    <LayoutGrid className="w-5 h-5 text-gold-500" />
                    {lang === 'ta' ? 'அனைத்து பிரிவுகள்' : 'All Categories'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {visibleCategories.length} {visibleCategories.length === 1 ? 'Category' : 'Categories'} available — tap a category to view products
                  </p>
                </div>
              </div>

              {visibleCategories.length === 0 ? (
                <div className="text-center py-12 text-neutral-400">
                  <LayoutGrid className="w-12 h-12 mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-medium">No categories found</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                  {visibleCategories.map((cat) => {
                    const catCount = scopedProducts.filter(p => productMatchesCategory(p, cat)).length;
                    return (
                      <button
                        type="button"
                        key={cat.id || cat.name}
                        onClick={() => openCategoryProducts(cat.name)}
                        className="group rounded-2xl p-4 border border-neutral-200/80 bg-white hover:border-gold-500 hover:shadow-md hover:-translate-y-0.5 text-center flex flex-col items-center justify-between transition-all duration-200 cursor-pointer"
                      >
                        <div className={`w-16 h-16 sm:w-18 sm:h-18 rounded-2xl flex items-center justify-center mb-3 overflow-hidden transition-transform group-hover:scale-105 ${
                          cat.image
                            ? 'bg-neutral-50 border border-neutral-200/80'
                            : 'bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/60'
                        }`}>
                          {cat.image ? (
                            <img
                              src={getPremiumImageUrl(cat.image)}
                              alt={getCategoryName(cat.name)}
                              className="w-full h-full object-cover"
                            />
                          ) : cat.icon ? (
                            <span className="text-3xl leading-none select-none">{cat.icon}</span>
                          ) : (
                            <Tag className="w-7 h-7 text-gold-600" />
                          )}
                        </div>
                        <span className="font-bold text-xs sm:text-sm text-primary leading-snug line-clamp-2 min-h-[2.25rem] flex items-center justify-center group-hover:text-gold-600 transition-colors">
                          {getCategoryName(cat.name)}
                        </span>
                        <span className="mt-2 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-600 group-hover:bg-gold-500 group-hover:text-black transition-colors">
                          {catCount} {catCount === 1 ? 'Item' : 'Items'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {currentTab === 'products' && showCategoryProductsPage && (
          <div className="space-y-4">
            {isSearching ? (
              <div className="bg-white rounded-2xl shadow-sm p-3.5 sm:p-4 border border-neutral-100 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-primary truncate">
                    "{searchQuery.trim()}" in {selectedCategory === 'All' ? 'All Products' : getCategoryName(selectedCategory)}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'} found
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-bold text-neutral-600 hover:text-primary bg-neutral-100 hover:bg-neutral-200 px-3 py-1.5 rounded-full transition-colors shrink-0"
                >
                  Clear
                </button>
              </div>
            ) : (
            /* New Page Header for Selected Category */
            <div className="bg-white rounded-2xl shadow-sm p-4 border border-neutral-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    const prev = (location.state as any)?.prevViewSummary;
                    if (((location.state as any)?.rappaniIdx ?? 0) > 0 && prev?.tab === 'products' && !prev?.catPage) {
                      navigate(-1);
                    } else {
                      openCategoriesList();
                    }
                  }}
                  className="p-2 rounded-xl bg-neutral-100 hover:bg-gold-50 text-primary hover:text-gold-600 transition-colors shrink-0 flex items-center gap-1 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">{lang === 'ta' ? 'பிரிவுகள்' : 'Categories'}</span>
                </button>
                <div className="flex items-center gap-2.5 min-w-0">
                  {selectedCategoryObj && (selectedCategoryObj as any).image ? (
                    <img
                      src={getPremiumImageUrl((selectedCategoryObj as any).image)}
                      alt={getCategoryName(selectedCategory)}
                      className="w-10 h-10 rounded-xl object-cover border border-neutral-200 shrink-0"
                    />
                  ) : selectedCategoryObj && (selectedCategoryObj as any).icon ? (
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-xl shrink-0">
                      {(selectedCategoryObj as any).icon}
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-gold-600 shrink-0">
                      <ShoppingBag className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-black text-primary truncate">
                      {selectedCategory === 'All'
                        ? (lang === 'ta' ? 'அனைத்து பொருட்கள்' : 'All Products')
                        : getCategoryName(selectedCategory)}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'}
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={openCategoriesList}
                className="text-xs font-bold text-gold-600 hover:text-gold-700 bg-gold-50 px-3 py-1.5 rounded-full border border-gold-200 transition-colors shrink-0"
              >
                {lang === 'ta' ? 'எல்லா பிரிவுகள்' : 'All Categories'}
              </button>
            </div>
            )}

            {/* Products Grid for Selected Category */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {filteredProducts.length === 0 ? (
                <div className="col-span-full text-center py-12 text-neutral-400 bg-white rounded-2xl border border-neutral-100">
                  <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p>{t.noProducts}</p>
                </div>
              ) : (
                filteredProducts.map(renderProductCard)
              )}
            </div>
            {isSearching && renderRelatedProductsGrid(categoryScopedProducts, filteredProducts, false)}
          </div>
        )}

        
        {currentTab === 'cart' && (
           <div className="space-y-6">
             <h2 className="text-xl font-bold text-primary">Your Cart</h2>
             {cart.length === 0 ? (
               <div className="text-center py-16 premium-card flex flex-col items-center justify-center">
                  <div className="w-24 h-24 bg-gold-50 rounded-full flex items-center justify-center mb-4">
                    <ShoppingCart className="w-12 h-12 text-neutral-300" />
                  </div>
                  <h3 className="font-bold text-xl text-primary mb-2">Your cart is empty</h3>
                  <p className="text-sm text-neutral-500 mb-6">Looks like you haven't added anything to your cart yet.</p>
                  <button onClick={() => openTab('home')} className="bg-primary hover:bg-[#6D28D9] text-white px-8 py-3 rounded-full font-bold shadow-md transition-colors">Start Shopping</button>
               </div>
             ) : (
               <>
                  <div className="premium-card overflow-hidden">
                    <div className="p-4 space-y-4">
                      {cart.map((item, idx) => (
                         <div key={idx} className="flex gap-4 items-center">
                            <div className="w-16 h-16 bg-gold-50 rounded-lg overflow-hidden shrink-0">
                               <img src={getPremiumImageUrl(item.product.image) || "https://placehold.co/100x100"} alt="" className="w-full h-full object-cover" />
                            </div>
                            <div className="flex-1">
                               <h5 className="font-bold text-sm text-primary leading-tight">{item.product.name}</h5>
                               {item.product.shopId && (
                                 <p className="text-[10px] text-blue-500 font-bold mt-1 flex items-center gap-0.5">
                                   <Store className="w-3 h-3" />
                                   {publicShops.find(s => s.id === item.product.shopId)?.name || 'Store'}
                                 </p>
                               )}
                               <p className="font-black text-gold-600 text-sm mt-1">₹{item.product.price}</p>
                            </div>
                            <div className="flex items-center gap-2 bg-gold-50 border border-neutral-300 rounded-lg px-2 py-1 shrink-0">
                              <button onClick={() => updateQuantity(item.product.id, item.quantity - 1)} className="text-neutral-500 w-5 h-5 flex items-center justify-center font-bold">-</button>
                              <span className="text-sm font-bold text-primary">{item.quantity}</span>
                              <button onClick={() => updateQuantity(item.product.id, item.quantity + 1)} className="text-neutral-500 w-5 h-5 flex items-center justify-center font-bold">+</button>
                            </div>
                         </div>
                      ))}
                    </div>
                    <div className="bg-gold-50 p-4 border-t border-neutral-300/50">
                       <div className="flex justify-between text-sm text-neutral-500 mb-2">
                         <span>Items Total</span>
                         <span className="font-bold text-primary">₹{cartTotalAmount}</span>
                       </div>
                       <div className="flex justify-between text-sm text-neutral-500 mb-4">
                         <span>Delivery Fee</span>
                         <span className="font-bold text-gold-600">{deliveryFee === 0 ? 'Free' : `₹${deliveryFee}`}</span>
                       </div>
                        {appliedCoupon && (
                          <div className="flex justify-between text-green-600 font-medium pb-2">
                            <span>Discount ({appliedCoupon.discountPercent}%)</span>
                            <span>-₹{Math.round(cartTotalAmount * (appliedCoupon.discountPercent / 100))}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-lg font-black text-primary pt-3 border-t border-neutral-300">
                          <span>To Pay</span>
                          <span>₹{finalTotal}</span>
                        </div>
                     </div>
                   </div>

                   {/* Coupon Section */}
                   <div className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-300/50 space-y-3">
                     <h3 className="font-bold text-primary">Apply Coupon</h3>
                     {appliedCoupon ? (
                       <div className="flex items-center justify-between bg-green-50 text-green-700 p-3 rounded-xl border border-green-200">
                         <div className="flex items-center gap-2 font-bold">
                           <Ticket className="w-5 h-5" />
                           {appliedCoupon.code} ({appliedCoupon.discountPercent}% OFF)
                         </div>
                         <button onClick={() => setAppliedCoupon(null)} className="text-green-700 hover:text-green-900 font-bold p-1">
                           <X className="w-5 h-5" />
                         </button>
                       </div>
                     ) : (
                       <div>
                         <div className="flex gap-2">
                           <input 
                             type="text" 
                             placeholder="Enter Code" 
                             value={couponInput}
                             onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                             className="w-full bg-gold-50 border border-neutral-300 rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-gold-500/20 focus:border-gold-500 font-bold uppercase transition-all shadow-sm text-primary"
                           />
                           <button onClick={handleValidateCoupon} className="premium-button px-5 rounded-xl font-bold whitespace-nowrap shadow-sm">
                             Apply
                           </button>
                         </div>
                         {couponError && <p className="text-red-500 text-sm font-medium mt-2">{couponError}</p>}
                       </div>
                     )}
                   </div>

                  {/* Checkout Details */}
                  {!customerToken ? (
                    <div className="bg-white p-8 rounded-2xl shadow-sm border border-neutral-300/50 flex flex-col items-center justify-center text-center">
                       <div className="w-16 h-16 bg-gold-50 text-gold-500 rounded-full flex items-center justify-center mb-4">
                         <User className="w-8 h-8" />
                       </div>
                       <h3 className="font-black text-xl text-primary mb-2">Login to Checkout</h3>
                       <p className="text-sm text-neutral-500 mb-6">Please login or register with your mobile number to securely place your order.</p>
                       <button onClick={() => openModal('auth')} className="premium-button px-8 py-3 rounded-full font-bold shadow-md">
                         Login / Register
                       </button>
                    </div>
                  ) : (
                  <div className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-300/50 space-y-4">
                    <h3 className="font-bold text-primary">Shipping Information</h3>
                    {checkoutError && (
                      <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm border border-red-100 flex items-start gap-2">
                         <Info className="w-4 h-4 shrink-0 mt-0.5" />
                         <span>{checkoutError}</span>
                      </div>
                    )}
                    <div className="space-y-4">
                      {/* Delivery Method Toggle */}
                      <div>
                        <p className="text-[10px] font-bold text-neutral-500 uppercase mb-2">Delivery Method *</p>
                        <div className="grid grid-cols-2 gap-3">
                          <button type="button" onClick={() => setDeliveryMethod('pickup')}
                            className={`flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 transition-all font-bold text-sm ${deliveryMethod === 'pickup' ? 'border-amber-500 bg-amber-50 text-amber-700 shadow-md' : 'border-neutral-200 bg-white text-neutral-500 hover:border-amber-300'}`}>
                            <span className="text-2xl">🏪</span>
                            <span>Store Pickup</span>
                            <span className="text-[10px] font-normal text-neutral-400">Pick up from store</span>
                          </button>
                          <button type="button" onClick={() => setDeliveryMethod('home')}
                            className={`flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 transition-all font-bold text-sm ${deliveryMethod === 'home' ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-md' : 'border-neutral-200 bg-white text-neutral-500 hover:border-blue-300'}`}>
                            <span className="text-2xl">🚚</span>
                            <span>Home Delivery</span>
                            <span className="text-[10px] font-normal text-neutral-400">Delivered to your door</span>
                          </button>
                        </div>
                      </div>

                      {/* Store Pickup Info Cards (Dynamic based on cart items) */}
                      {deliveryMethod === 'pickup' && (
                        <div className="flex flex-col gap-3">
                          {[...new Set(cart.map(item => item.product.shopId || (item.product as any).storeId || 'main-shop'))].map((shopId) => {
                            const shop = publicShops?.find((s: any) => s.id === shopId) || {
                              id: 'main-shop',
                              name: 'Rappani Store',
                              address: '21,B Kottikulam Road Rappani Bazar, Melapalayam, Tirunelveli-627005',
                              latitude: STORE_LAT,
                              longitude: STORE_LON
                            };
                            return (
                              <div key={shopId} className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 shadow-sm">
                                <span className="text-2xl shrink-0">📍</span>
                                <div className="flex-1">
                                  <p className="font-bold text-amber-800 text-sm">{shop.name}</p>
                                  {shop.address && <p className="text-xs text-amber-900 mt-1 whitespace-pre-wrap">{shop.address}</p>}
                                  <p className="text-[11px] text-amber-700 mt-1.5 bg-amber-100/50 p-1.5 rounded-lg border border-amber-200/50">Come pick up your order from this store. We'll WhatsApp you when it's ready!</p>
                                  {(shop.latitude && shop.longitude) ? (
                                    <a href={`https://maps.google.com/?q=${shop.latitude},${shop.longitude}`} target="_blank" rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-800 hover:underline mt-2 bg-amber-100 px-2 py-1 rounded-md transition-colors">
                                      <MapPin className="w-3.5 h-3.5" /> View Store on Map
                                    </a>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Home Delivery: Map picker */}
                      {deliveryMethod === 'home' && (
                       <div className="bg-neutral-50 p-4 rounded-xl border border-neutral-200">
                         <div className="flex justify-between items-center mb-3">
                           <div className="flex gap-2">
                             <button 
                                onClick={fetchLocationForCheckout}
                                disabled={isFetchingLocationCheckout}
                                className="text-xs font-bold bg-white text-neutral-700 border border-neutral-300 px-3 py-2 rounded-lg flex items-center gap-1 hover:bg-neutral-100 transition-colors shadow-sm"
                              >
                                <MapPin className="w-3.5 h-3.5" /> {isFetchingLocationCheckout ? "Fetching..." : "Pin your location"}
                              </button>
                              <button 
                                onClick={() => openModal('map-checkout')}
                                className="text-xs font-bold bg-white text-neutral-700 border border-neutral-300 px-3 py-2 rounded-lg flex items-center gap-1 hover:bg-neutral-100 transition-colors shadow-sm"
                              >
                                <Navigation className="w-3.5 h-3.5" /> Allow live location
                              </button>
                           </div>
                         </div>
                         <div className="h-32 bg-gray-200 rounded-lg overflow-hidden relative cursor-pointer" onClick={() => openModal('map-checkout')}>
                           <div className="absolute inset-0 bg-map-pattern opacity-50"></div>
                           <div className="absolute inset-0 flex items-center justify-center flex-col px-3">
                             {checkoutAddressFields.mapsLink || deliveryAddress ? (
                               <>
                                 <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center mb-1 shadow-md">
                                   <MapPin className="w-4 h-4 text-white" />
                                 </div>
                                 <p className="text-[10px] text-green-700 font-bold text-center bg-white/80 rounded px-2 py-1">✅ Location Pinned! Tap to change</p>
                                 {deliveryAddress && <p className="text-[9px] text-neutral-600 text-center mt-1 line-clamp-2">{deliveryAddress}</p>}
                               </>
                             ) : (
                               <>
                                 <Map className="w-8 h-8 text-neutral-400 mb-1" />
                                 <p className="text-[10px] text-red-500 font-bold text-center">⚠️ Required: Tap to pin your location</p>
                               </>
                             )}
                           </div>
                         </div>
                       </div>
                      )}

                       <div className="space-y-3">
                         <div>
                           <label className="text-[10px] font-bold text-neutral-500 uppercase">Full Name *</label>
                           <input 
                              type="text" 
                              placeholder="Enter your full name" 
                              value={checkoutAddressFields.name}
                              onChange={e => { setCheckoutAddressFields(prev => ({...prev, name: e.target.value})); setCustomerName(e.target.value); setAddressErrors(prev => ({...prev, name: false})); }}
                              className={`w-full bg-stone-50 border ${addressErrors.name ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                           />
                         </div>
                         <div>
                           <label className="text-[10px] font-bold text-neutral-500 uppercase">Mobile Number *</label>
                           <input 
                              type="tel" 
                              placeholder="Enter your 10-digit mobile number" 
                              value={checkoutAddressFields.phone}
                              onChange={e => { setCheckoutAddressFields(prev => ({...prev, phone: e.target.value})); setCustomerPhone(e.target.value); setAddressErrors(prev => ({...prev, phone: false})); }}
                              className={`w-full bg-stone-50 border ${addressErrors.phone ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                           />
                         </div>
                         
                          {/* OTP verification is now handled by the global AuthModal */}
                       </div>
                               <div className="space-y-3 mt-2 bg-white p-4 rounded-xl border border-neutral-200 shadow-sm">
                                  <div className="flex gap-3">
                                    <div className="flex-1">
                                      <label className="text-[10px] font-bold text-neutral-500 uppercase">Door No / Flat No *</label>
                                      <input 
                                        type="text" 
                                        value={checkoutAddressFields.doorNo}
                                        onChange={e => { setCheckoutAddressFields(prev => ({...prev, doorNo: e.target.value})); setAddressErrors(prev => ({...prev, doorNo: false})); }}
                                        className={`w-full bg-stone-50 border ${addressErrors.doorNo ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-2 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                                        placeholder="e.g. 21B"
                                      />
                                    </div>
                                    <div className="flex-1">
                                      <label className="text-[10px] font-bold text-neutral-500 uppercase">Building (Optional)</label>
                                      <input 
                                        type="text" 
                                        value={checkoutAddressFields.building}
                                        onChange={e => setCheckoutAddressFields(prev => ({...prev, building: e.target.value}))}
                                        className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-2 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500"
                                        placeholder="e.g. Royal Plaza"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-bold text-neutral-500 uppercase">Street / Main Street *</label>
                                    <input 
                                      type="text" 
                                      value={checkoutAddressFields.street}
                                      onChange={e => { setCheckoutAddressFields(prev => ({...prev, street: e.target.value})); setAddressErrors(prev => ({...prev, street: false})); }}
                                      className={`w-full bg-stone-50 border ${addressErrors.street ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-2 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                                      placeholder="e.g. Kottikulam Road"
                                    />
                                  </div>
                                  <div className="flex gap-3">
                                    <div className="flex-1">
                                      <label className="text-[10px] font-bold text-neutral-500 uppercase">Area / Landmark *</label>
                                      <input 
                                        type="text" 
                                        value={checkoutAddressFields.area}
                                        onChange={e => { setCheckoutAddressFields(prev => ({...prev, area: e.target.value})); setAddressErrors(prev => ({...prev, area: false})); }}
                                        className={`w-full bg-stone-50 border ${addressErrors.area ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-2 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                                        placeholder="e.g. Melapalayam"
                                      />
                                    </div>
                                    <div className="flex-1">
                                      <label className="text-[10px] font-bold text-neutral-500 uppercase">City / District *</label>
                                      <input 
                                        type="text" 
                                        value={checkoutAddressFields.district}
                                        onChange={e => { setCheckoutAddressFields(prev => ({...prev, district: e.target.value})); setAddressErrors(prev => ({...prev, district: false})); }}
                                        className={`w-full bg-stone-50 border ${addressErrors.district ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-2 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                                        placeholder="e.g. Tirunelveli"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex gap-3">
                                    <div className="flex-1 relative">
                                       <label className="text-[10px] font-bold text-neutral-500 uppercase">Pincode / Zipcode *</label>
                                       <input 
                                         type="text" 
                                         value={checkoutAddressFields.pincode}
                                         onChange={handleCheckoutPincodeChange}
                                         maxLength={6}
                                         className={`w-full bg-stone-50 border ${addressErrors.pincode ? 'border-red-500' : 'border-neutral-200'} rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500`}
                                         placeholder="Enter your pincode"
                                       />
                                       {isFetchingCheckoutPincode && <div className="absolute right-3 top-8 w-4 h-4 border-2 border-gold-500 border-t-transparent rounded-full animate-spin"></div>}
                                     </div>
                                    <div className="flex-1">
                                      <label className="text-[10px] font-bold text-neutral-500 uppercase">Country *</label>
                                      <select 
                                        value={checkoutAddressFields.country}
                                        onChange={e => { setCheckoutAddressFields(prev => ({...prev, country: e.target.value})); }}
                                        className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500 appearance-none"
                                      >
                                        <option value="India">India</option>
                                      </select>
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-bold text-neutral-500 uppercase">Address Type *</label>
                                    <select 
                                      value={checkoutAddressFields.addressType}
                                      onChange={e => setCheckoutAddressFields(prev => ({...prev, addressType: e.target.value}))}
                                      className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500 appearance-none"
                                    >
                                      <option value="Home (All day delivery)">Home (All day delivery)</option>
                                      <option value="Office (Delivery between 10 AM - 5 PM)">Office (Delivery between 10 AM - 5 PM)</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-bold text-neutral-500 uppercase">Delivery Instructions (Optional)</label>
                                    <textarea 
                                      value={checkoutAddressFields.instructions}
                                      onChange={e => setCheckoutAddressFields(prev => ({...prev, instructions: e.target.value}))}
                                      className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-gold-500 resize-none"
                                      placeholder="Describe your delivery instructions (e.g. Leave at security)"
                                      rows={2}
                                    />
                                  </div>
                               </div>

                             {savedAddresses.length > 0 && (
                                <div className="space-y-2 mt-2">
                                   <div className="flex justify-between items-center">
                                     <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Select Saved Address</p>
                                     <button onClick={() => openModal('address')} className="text-xs font-bold text-gold-600 hover:underline">Manage</button>
                                   </div>
                                   <div className="flex gap-2 overflow-x-auto pb-2 snap-x hide-scrollbar">
                                      {savedAddresses.map((addr, idx) => {
                                        const addrString = `${addr.fullName} - ${addr.mobile}\n${addr.houseNo}, ${addr.street}\n${addr.city}, ${addr.state} - ${addr.pincode}`;
                                        return (
                                          <div 
                                            key={addr.id || idx} 
                                            onClick={() => { 
                                              setDeliveryAddress(addrString); 
                                              setUseStructuredAddress(false); 
                                            }}
                                            className={`snap-start shrink-0 w-[240px] bg-white border ${deliveryAddress === addrString ? 'border-gold-500 bg-gold-50 shadow-sm' : 'border-neutral-300'} rounded-xl p-3 cursor-pointer hover:border-gold-500 transition-all`}
                                          >
                                            <div className="flex items-center gap-2 mb-1">
                                              <span className="text-[10px] bg-neutral-100 px-2 py-0.5 rounded font-bold">{addr.addressType}</span>
                                              {addr.isDefault && <span className="text-[10px] bg-gold-500 text-white px-2 py-0.5 rounded font-bold">Default</span>}
                                            </div>
                                            <p className="text-xs text-primary-light line-clamp-3 whitespace-pre-wrap">{addrString}</p>
                                          </div>
                                        )
                                      })}
                                   </div>
                                </div>
                             )}


                       <div className="pt-2 space-y-3">
                          <h3 className="font-bold text-primary flex items-center gap-2"><CreditCard className="w-5 h-5" /> Payment</h3>
                          
                          {/* Smart Pay Button - disabled when requirements not met */}
                          {(() => {
                            const isLoggedIn = !!(customerToken || isPhoneVerified);
                            const hasMapPinned = !!checkoutAddressFields.mapsLink;
                            const hasAddressFields = checkoutAddressFields.name.trim() && checkoutAddressFields.doorNo.trim() && checkoutAddressFields.street.trim() && checkoutAddressFields.area.trim() && checkoutAddressFields.district.trim() && checkoutAddressFields.pincode.trim();
                            const isAddressReady = deliveryMethod === 'pickup' || (!useStructuredAddress && deliveryAddress.trim()) || (useStructuredAddress && hasMapPinned && hasAddressFields);
                            const isCartReady = cart.length > 0;
                            const isPayReady = isLoggedIn && isAddressReady && isCartReady && !isCheckoutProcessing;
                            
                            let disabledReason = '';
                            if (!isCartReady) disabledReason = 'Add items to cart first';
                            else if (!isLoggedIn) disabledReason = 'Please login to place order';
                            else if (deliveryMethod === 'home' && useStructuredAddress && !hasMapPinned) disabledReason = '📍 Pin your delivery location on map first';
                            else if (deliveryMethod === 'home' && useStructuredAddress && (!checkoutAddressFields.doorNo.trim() || !checkoutAddressFields.street.trim() || !checkoutAddressFields.district.trim() || !checkoutAddressFields.pincode.trim())) disabledReason = 'Fill all address fields (Door No, Street, District, Pincode)';
                            else if (deliveryMethod === 'home' && !useStructuredAddress && !deliveryAddress.trim()) disabledReason = 'Select a delivery address';
                            
                            return (
                              <div className="space-y-2">
                                {!isPayReady && disabledReason && (
                                  <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                                    <span className="text-lg">⚠️</span>
                                    <p className="text-xs font-semibold text-amber-700">{disabledReason}</p>
                                  </div>
                                )}
                                <button
                                  onClick={isPayReady ? handleRazorpayCheckout : undefined}
                                  disabled={!isPayReady}
                                  className={`w-full py-4 rounded-xl font-black text-base flex items-center justify-center gap-2 transition-all duration-200 ${isPayReady
                                    ? 'bg-primary text-white shadow-lg shadow-primary/30 hover:opacity-90 active:scale-[0.99] cursor-pointer'
                                    : 'bg-neutral-200 text-neutral-400 cursor-not-allowed shadow-none'}`}
                                >
                                  {isCheckoutProcessing
                                    ? <><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div> Processing Payment...</>
                                    : <><CreditCard className="w-5 h-5" /> {isPayReady ? 'Pay Now' : 'Complete Details to Pay'}</>
                                  }
                                </button>
                              </div>
                            );
                          })()}
                       </div>
                    </div>
                    </div>
                  )}
               </>
             )}
           </div>
        )}

        {currentTab === 'account' && (
           <div className="space-y-6">
             {!customerToken ? (
               <div className="bg-white p-8 rounded-2xl shadow-sm border border-neutral-300/50 flex flex-col items-center justify-center text-center">
                  <div className="w-20 h-20 bg-gold-50 text-gold-500 rounded-full flex items-center justify-center mb-4">
                    <User className="w-10 h-10" />
                  </div>
                  <h2 className="text-xl font-black text-primary mb-2">Welcome to Rappani</h2>
                  <p className="text-sm text-neutral-500 mb-6 px-4">Login or register to track your orders, save addresses, and more.</p>
                  <button onClick={() => openModal('auth')} className="premium-button px-8 py-3 rounded-full font-bold shadow-md w-full max-w-xs">
                    Login / Register
                  </button>
               </div>
             ) : (
               <div 
                  onClick={() => openModal('profile')}
                  className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-300/50 flex flex-col items-center justify-center relative hover:bg-gold-5 cursor-pointer transition-colors"
               >
                  <div className="absolute top-4 right-4 bg-gold-50 text-gold-600 p-2 rounded-full">
                    <Edit className="w-4 h-4" />
                  </div>
                  <div className="w-24 h-24 bg-gold-100 rounded-full mb-4 flex items-center justify-center text-gold-600">
                    <User className="w-12 h-12" />
                  </div>
                  <h2 className="text-xl font-bold text-primary">{customerName || 'Customer'}</h2>
                  <p className="text-neutral-500">{customerPhone}</p>
               </div>
             )}

             <div className="premium-card overflow-hidden">
                <div className="p-4 border-b border-gray-50 flex items-center gap-4 hover:bg-gold-50 cursor-pointer transition-colors" onClick={() => openModal('orders')}>
                   <div className="w-10 h-10 bg-gold-500/10 text-gold-500 rounded-full flex items-center justify-center shrink-0"><Package className="w-5 h-5" /></div>
                   <div className="flex-1">
                     <h4 className="font-bold text-primary">My Orders</h4>
                     <p className="text-xs text-neutral-500">View order history</p>
                   </div>
                   <ChevronRight className="w-5 h-5 text-neutral-300" />
                </div>
                <div className="p-4 border-b border-gray-50 flex items-center gap-4 hover:bg-gold-50 cursor-pointer transition-colors" onClick={() => openModal('address')}>
                   <div className="w-10 h-10 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center shrink-0"><MapPin className="w-5 h-5" /></div>
                   <div className="flex-1">
                     <h4 className="font-bold text-primary">Delivery Address</h4>
                     <p className="text-xs text-neutral-500">{savedAddresses.length > 0 ? `${savedAddresses.length} saved addresses` : 'Manage saved addresses'}</p>
                   </div>
                   <ChevronRight className="w-5 h-5 text-neutral-300" />
                </div>
                {customerToken && (
                  <div className="p-4 flex items-center gap-4 hover:bg-gold-50 cursor-pointer transition-colors border-t border-gray-50" onClick={() => openModal('offers')}>
                     <div className="w-10 h-10 bg-yellow-50 text-yellow-600 rounded-full flex items-center justify-center shrink-0"><Gift className="w-5 h-5" /></div>
                     <div className="flex-1">
                       <h4 className="font-bold text-primary">Special Offers & Deals</h4>
                       <p className="text-xs text-neutral-500">View active limited-time promotional offers</p>
                     </div>
                     <ChevronRight className="w-5 h-5 text-neutral-300" />
                  </div>
                )}
             </div>

             <div className="premium-card overflow-hidden mt-4">
                <div className="p-4 border-b border-gray-50 flex flex-col bg-gold-50/50">
                   <h3 className="font-bold text-primary">Store Contact Info</h3>
                   {activeShopContext?.name && <p className="text-xs text-neutral-500 font-bold mt-1">{activeShopContext.name}</p>}
                </div>
                
                {activeShopContext?.address && (
                  <div className="p-4 border-b border-gray-50 flex items-start gap-4">
                    <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center shrink-0 mt-1">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-bold text-primary">Address</h4>
                      <p className="text-xs text-neutral-600 whitespace-pre-wrap leading-relaxed">{activeShopContext.address}</p>
                    </div>
                  </div>
                )}
                
                {(activeShopContext?.openingTime || activeShopContext?.closingTime) && (
                  <div className="p-4 border-b border-gray-50 flex items-center gap-4">
                    <div className="w-10 h-10 bg-orange-50 text-orange-600 rounded-full flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-bold text-primary">Business Hours</h4>
                      <p className="text-xs text-neutral-600">
                        {activeShopContext.openingTime || '09:00 AM'} - {activeShopContext.closingTime || '09:00 PM'}
                      </p>
                    </div>
                  </div>
                )}

                {(activeShopContext?.whatsapp || activeShopContext?.phone || settings.admin_phone) && (
                  <a href={`https://wa.me/${String(activeShopContext?.whatsapp || activeShopContext?.phone || settings.admin_phone).replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="p-4 border-b border-gray-50 flex items-center gap-4 hover:bg-gold-50 transition-colors">
                     <div className="w-10 h-10 bg-green-50 text-green-600 rounded-full flex items-center justify-center shrink-0">
                       <MessageCircle className="w-5 h-5" />
                     </div>
                     <div className="flex-1">
                       <h4 className="font-bold text-primary">WhatsApp</h4>
                       <p className="text-xs text-neutral-500">{activeShopContext?.whatsapp || activeShopContext?.phone || settings.admin_phone}</p>
                     </div>
                  </a>
                )}
                
                {(activeShopContext?.phone) && (
                  <a href={`tel:${activeShopContext.phone}`} className="p-4 border-b border-gray-50 flex items-center gap-4 hover:bg-gold-50 transition-colors">
                     <div className="w-10 h-10 bg-gold-50 text-gold-600 rounded-full flex items-center justify-center shrink-0">
                       <Phone className="w-5 h-5" />
                     </div>
                     <div className="flex-1">
                       <h4 className="font-bold text-primary">Call Us</h4>
                       <p className="text-xs text-neutral-500">{activeShopContext.phone}</p>
                     </div>
                  </a>
                )}
                
                {(activeShopContext?.email || settings.admin_email) && (
                  <a href={`mailto:${activeShopContext?.email || settings.admin_email}`} className="p-4 border-b border-gray-50 flex items-center gap-4 hover:bg-gold-50 transition-colors">
                     <div className="w-10 h-10 bg-red-50 text-red-600 rounded-full flex items-center justify-center shrink-0">
                       <Mail className="w-5 h-5" />
                     </div>
                     <div className="flex-1">
                       <h4 className="font-bold text-primary">Email Us</h4>
                       <p className="text-xs text-neutral-500">{activeShopContext?.email || settings.admin_email}</p>
                     </div>
                  </a>
                )}
                
                {(activeShopContext?.instagram) && (
                  <a href={getInstagramUrl(activeShopContext.instagram)} target="_blank" rel="noreferrer" className="p-4 flex items-center gap-4 hover:bg-gold-50 transition-colors">
                     <div className="w-10 h-10 bg-pink-50 text-pink-600 rounded-full flex items-center justify-center shrink-0">
                       <Instagram className="w-5 h-5" />
                     </div>
                     <div className="flex-1">
                       <h4 className="font-bold text-primary">Instagram</h4>
                       <p className="text-xs text-neutral-500">{getInstagramDisplay(activeShopContext.instagram)}</p>
                     </div>
                  </a>
                )}
              </div>
              
              {customerToken && (
                <button 
                  onClick={handleLogout} 
                  className="w-full bg-red-50 text-red-600 hover:bg-red-100 border border-red-100 py-4 rounded-2xl font-bold shadow-sm transition-colors flex items-center justify-center gap-2 mt-4"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path></svg>
                  Log Out
                </button>
              )}
              
             
             {isProfileModalOpen && (
                <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-100">
                  <div className="bg-white border-b border-neutral-300 px-4 py-3 flex items-center gap-3 shadow-sm pt-safe">
                    <button onClick={() => goBackOneStep(() => setIsProfileModalOpen(false))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
                      <ChevronRight className="w-6 h-6 text-primary rotate-180" />
                    </button>
                    <h2 className="font-black text-xl text-primary">Edit Profile</h2>
                  </div>
                  
                  <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                    <div className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-300/50 space-y-4">
                      <div>
                        <label className="block text-sm font-bold text-primary-light mb-1">Your Name</label>
                        <input 
                          type="text" 
                          value={customerName}
                          onChange={e => setCustomerName(e.target.value)}
                          placeholder="Enter your full name"
                          className="w-full bg-gold-50 border border-neutral-300 rounded-xl px-4 py-3 text-primary focus:outline-none focus:ring-2 focus:ring-gold-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-primary-light mb-1">Register Number (Phone)</label>
                        <div className="flex gap-2">
                           <div className="bg-neutral-100 border border-neutral-300 rounded-xl px-4 py-3 text-neutral-500 font-medium flex items-center justify-center shrink-0">
                             +91
                           </div>
                           <input 
                             type="tel" 
                             maxLength={10}
                             value={customerPhone}
                             onChange={e => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
                             placeholder="Enter 10-digit mobile number"
                             className="flex-1 bg-gold-50 border border-neutral-300 rounded-xl px-4 py-3 text-primary focus:outline-none focus:ring-2 focus:ring-gold-500"
                           />
                        </div>
                      </div>
                      
                      <button 
                        onClick={() => goBackOneStep(() => setIsProfileModalOpen(false))}
                        disabled={customerPhone.length !== 10}
                        className="w-full premium-button rounded-xl py-3 mt-4 font-bold disabled:opacity-50 disabled:bg-gray-400 flex items-center justify-center gap-2 transition-colors"
                      >
                        <User className="w-5 h-5" /> Save Profile
                      </button>
                    </div>
                  </div>
                </div>
             )}
           </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Product Details Modal (Quick View) */}
      <AnimatePresence>
        {selectedProduct && (
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="fixed inset-0 z-[200] bg-white flex flex-col"
          >
            {/* Header */}
            <div className="bg-white px-4 py-3 flex items-center justify-between shadow-sm sticky top-0 z-10 pt-safe">
               <button onClick={() => goBackOneStep(() => setSelectedProduct(null))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
                 <ChevronRight className="w-6 h-6 text-primary rotate-180" />
               </button>
               <h2 className="font-bold text-lg line-clamp-1">{selectedProduct.name}</h2>
               <button onClick={() => toggleFavorite(selectedProduct.id)} className="p-2 -mr-2 rounded-full hover:bg-gold-50 text-neutral-400">
                 <Heart className={`w-6 h-6 ${favorites.includes(selectedProduct.id) ? 'fill-rose-500 text-rose-500' : 'text-neutral-300'}`} />
               </button>
            </div>
            
            {/* Content */}
            <div className="flex-1 overflow-y-auto pb-24">
               {/* Image */}
               <div className="w-full aspect-square bg-gold-50 flex items-center justify-center p-8 relative">
                 {selectedProduct.originalPrice && (
                    <div className="absolute top-4 left-4 premium-button text-xs font-bold px-2 py-1 rounded shadow-sm">
                      {Math.round(((selectedProduct.originalPrice - selectedProduct.price) / selectedProduct.originalPrice) * 100)}% OFF
                    </div>
                 )}
                 <img 
                    src={selectedProduct.image} 
                    alt={selectedProduct.name} 
                    className="object-contain w-full h-full mix-blend-multiply cursor-pointer hover:scale-105 transition-transform" 
                    onClick={() => pushView({ zoomImg: selectedProduct.image })} 
                 />
               </div>
               
               {/* Details */}
               <div className="p-4 space-y-4">
                 <div>
                   <h1 className="text-2xl font-bold text-primary leading-tight mb-2">{selectedProduct.name}</h1>
                   <div className="flex items-end gap-2 mb-2">
                     <span className="text-3xl font-black text-primary">₹{selectedProduct.price}</span>
                     {selectedProduct.originalPrice && (
                       <>
                         <span className="text-lg text-neutral-500 line-through mb-1">₹{selectedProduct.originalPrice}</span>
                         <span className="text-sm font-bold text-gold-600 mb-1">Save ₹{selectedProduct.originalPrice - selectedProduct.price}</span>
                       </>
                     )}
                   </div>
                   {(() => {
                     const totalReviews = selectedProduct.reviews?.length || 0;
                     const avgRating = totalReviews > 0 ? (selectedProduct.reviews!.reduce((sum, r) => sum + r.rating, 0) / totalReviews).toFixed(1) : '5.0';
                     return (
                       <div className="flex items-center gap-2 mb-4">
                         <div className="premium-button text-xs font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                           {avgRating} <Star className="w-3 h-3 fill-current" />
                         </div>
                         <span className="text-xs text-neutral-500">{totalReviews} {totalReviews === 1 ? 'Rating' : 'Ratings'} & Reviews</span>
                       </div>
                     );
                   })()}
                 </div>

                 {/* Highlights */}
                 <div className="border-t border-neutral-300/50 pt-4 space-y-3">
                   <h3 className="font-bold text-primary">Highlights</h3>
                   <ul className="space-y-2 text-sm text-neutral-500 list-disc list-inside">
                     <li>Premium quality {selectedProduct.category}</li>
                     <li>Durable and long-lasting material</li>
                     <li>100% Genuine Product</li>
                     <li>2 Days Replacement Policy</li>
                     <li>Cash on Delivery available</li>
                   </ul>
                 </div>
                 </div>

                 {/* Reviews Section */}
                 <div className="border-t border-neutral-300/50 pt-4 space-y-4 pb-20">
                   <h3 className="font-bold text-primary">Customer Reviews</h3>
                   
                   {/* Review List */}
                   {(!selectedProduct.reviews || selectedProduct.reviews.length === 0) ? (
                     <p className="text-sm text-neutral-500 italic">No reviews yet. Be the first to review!</p>
                   ) : (
                     <div className="space-y-4">
                       {selectedProduct.reviews.slice().reverse().map((r, idx) => (
                         <div key={idx} className="bg-gold-50 p-3 rounded-lg border border-neutral-300/50">
                           <div className="flex justify-between items-start mb-1">
                             <span className="font-bold text-sm text-primary">{r.customerName}</span>
                             <div className="flex gap-0.5">
                               {[1,2,3,4,5].map(star => (
                                 <Star key={star} className={`w-3 h-3 ${star <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />
                               ))}
                             </div>
                           </div>
                           <p className="text-xs text-neutral-500 mb-1">{r.review}</p>
                           <span className="text-[10px] text-neutral-400">{new Date(r.createdAt).toLocaleDateString()}</span>
                         </div>
                       ))}
                     </div>
                   )}

                   {/* Write Review Form */}
                   <form onSubmit={handleSubmitReview} className="bg-white border border-neutral-300 p-3 rounded-xl shadow-sm mt-4">
                     <h4 className="font-bold text-sm text-primary mb-3">Write a Review</h4>
                     <div className="flex gap-1 mb-3">
                       {[1,2,3,4,5].map(star => (
                         <button type="button" key={star} onClick={() => setReviewRating(star)} className="focus:outline-none p-1">
                           <Star className={`w-6 h-6 ${star <= reviewRating ? 'fill-amber-400 text-amber-400 drop-shadow-sm' : 'text-neutral-300'}`} />
                         </button>
                       ))}
                     </div>
                     <input type="text" placeholder="Your Name" required value={reviewName} onChange={e => setReviewName(e.target.value)} className="w-full bg-gold-50 border border-neutral-300 text-sm p-2 rounded-lg mb-2 focus:ring-1 focus:ring-amber-500 outline-none" />
                     <textarea placeholder="Write your experience..." required value={reviewText} onChange={e => setReviewText(e.target.value)} className="w-full bg-gold-50 border border-neutral-300 text-sm p-2 rounded-lg mb-3 h-20 resize-none focus:ring-1 focus:ring-amber-500 outline-none" />
                     <button type="submit" disabled={isSubmittingReview} className="w-full bg-amber-500 text-white font-bold py-2 rounded-lg disabled:opacity-50">
                       {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                     </button>
                   </form>
                  </div>
                </div>
             
             {/* Action Bar */}
            <div className="fixed bottom-0 left-0 right-0 max-w-md md:max-w-6xl mx-auto bg-white border-t border-neutral-300 p-3 pb-safe flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-50">
               <button 
                 onClick={() => {
                   addToCart(selectedProduct);
                   openTab('cart');
                 }}
                 className="flex-1 bg-white border-2 border-neutral-300 text-primary py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2"
               >
                 <ShoppingCart className="w-5 h-5" /> Add to Cart
               </button>
               <button 
                 onClick={() => {
                   addToCart(selectedProduct);
                   openTab('cart');
                 }}
                 className="flex-1 bg-amber-500 hover:bg-amber-600 text-white py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2 shadow-sm"
               >
                 <Gift className="w-5 h-5" /> Buy Now
               </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Screen Image Viewer Modal */}
      <AnimatePresence>
        {fullScreenImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[300] bg-black/95 flex flex-col items-center justify-center p-4 backdrop-blur-sm"
            onClick={() => goBackOneStep(() => setFullScreenImage(null))}
          >
            <button 
              onClick={(e) => { e.stopPropagation(); goBackOneStep(() => setFullScreenImage(null)); }} 
              className="absolute top-4 right-4 p-2 bg-white/10 rounded-full text-white hover:bg-white/20 transition-colors z-10"
            >
              <X className="w-6 h-6" />
            </button>
            <motion.img 
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ duration: 0.18 }}
              src={fullScreenImage} 
              alt="Fullscreen Product" 
              className="w-full max-h-[85vh] object-contain cursor-zoom-out"
              onClick={(e) => e.stopPropagation()}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating WhatsApp Widget */}
      <a href={`https://wa.me/${settings.admin_phone?.replace(/\D/g, '') || '918189940301'}`} target="_blank" rel="noreferrer" className="fixed bottom-24 right-4 z-50 premium-button p-3.5 rounded-full shadow-lg hover:bg-primary transition-colors flex items-center justify-center animate-bounce">
        <MessageCircle className="w-6 h-6 fill-white" />
      </a>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 mx-auto w-full max-w-md md:max-w-6xl bg-white border-t border-neutral-300 pb-safe pt-2 px-6 flex justify-between items-center z-50 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] h-16">
         <button onClick={() => openTab('home')} className={`flex flex-col items-center gap-1 w-16 ${currentTab === 'home' ? 'text-gold-500' : 'text-neutral-400'}`}>
           <Home className={`w-6 h-6 ${currentTab === 'home' ? 'fill-violet-100' : ''}`} />
           <span className="text-[10px] font-bold">Home</span>
         </button>
         <button onClick={openCategoriesList} className={`flex flex-col items-center gap-1 w-16 ${currentTab === 'products' ? 'text-gold-500' : 'text-neutral-400'}`}>
           <LayoutGrid className={`w-6 h-6 ${currentTab === 'products' ? 'fill-violet-100' : ''}`} />
           <span className="text-[10px] font-bold">Categories</span>
         </button>
         <button onClick={() => openTab('cart')} className={`relative flex flex-col items-center gap-1 w-16 ${currentTab === 'cart' ? 'text-gold-500' : 'text-neutral-400'}`}>
           <div className="relative">
             <ShoppingCart className={`w-6 h-6 ${currentTab === 'cart' ? 'fill-violet-100' : ''}`} />
             {cartItemsCount > 0 && (
               <span className="absolute -top-1 -right-2 bg-yellow-500 text-black text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-white">
                 {cartItemsCount}
               </span>
             )}
           </div>
           <span className="text-[10px] font-bold">Cart</span>
         </button>
         
         <button onClick={() => openTab('account')} className={`flex flex-col items-center gap-1 w-16 ${currentTab === 'account' ? 'text-gold-500' : 'text-neutral-400'}`}>
           <User className={`w-6 h-6 ${currentTab === 'account' ? 'fill-violet-100' : ''}`} />
           <span className="text-[10px] font-bold">Account</span>
         </button>
       </nav>

      {/* Real-time Custom Toast Notification */}
      <AnimatePresence>
        {showPromoToast && promoToastOffer && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            className="fixed bottom-24 left-4 right-4 md:left-auto md:right-6 md:w-80 z-[110] bg-stone-900 border border-gold-500/30 text-white rounded-2xl shadow-xl p-4 flex gap-3 overflow-hidden"
          >
            <div className="absolute top-0 left-0 h-1 bg-gradient-to-r from-red-500 via-amber-400 to-red-500 w-full animate-pulse" />
            
            <div className="w-10 h-10 bg-white/10 text-gold-500 rounded-xl flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>

            <div className="flex-1 space-y-1">
              <div className="flex justify-between items-start">
                <span className="text-[10px] uppercase tracking-wider text-gold-400 font-bold">New Offer Available!</span>
                <button 
                  onClick={() => setShowPromoToast(false)} 
                  className="p-0.5 hover:bg-white/10 rounded text-neutral-400 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <h4 className="text-xs font-black text-white">
                Use Coupon: <span className="font-mono text-yellow-300 font-bold select-all">{promoToastOffer.code}</span>
              </h4>
              <p className="text-[11px] text-neutral-300 leading-snug line-clamp-2">
                {promoToastOffer.offerTitle || `Get special discounts on your order today!`}
              </p>
              
              <div className="pt-2 flex items-center justify-between gap-2">
                {promoToastOffer.expiryTime && (
                  <span className="text-[10px] text-red-400 font-bold font-mono">
                    ⏰ {getPromoCountdown(promoToastOffer.expiryTime)} remaining
                  </span>
                )}
                <button
                  onClick={() => {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    setShowPromoToast(false);
                    handleUsePromoCoupon(promoToastOffer);
                  }}
                  className="bg-gold-500 hover:bg-gold-400 text-black text-[10px] font-black uppercase px-3 py-1 rounded transition-all active:scale-95 cursor-pointer"
                >
                  View Offer
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Real-time Campaign Offer Popup Modal */}
      <AnimatePresence>
        {showPromoPopup && promoPopupOffer && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-3xl overflow-hidden shadow-2xl border border-gold-200 w-full max-w-sm shrink-0 relative p-6 text-center"
            >
              <button 
                onClick={() => {
                  sessionStorage.setItem(`dismissed_popup_${promoPopupOffer.code}`, 'true');
                  setShowPromoPopup(false);
                  setPromoPopupOffer(null);
                }} 
                className="absolute top-4 right-4 p-1.5 hover:bg-neutral-100 rounded-full text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-4 animate-bounce">
                <Gift className="w-8 h-8" />
              </div>

              <span className="text-[10px] font-black uppercase bg-red-600 text-white px-3 py-1 rounded-full tracking-widest inline-block mb-2 shadow-sm animate-pulse">
                LIMITED TIME OFFER
              </span>

              <h3 className="text-xl font-black text-primary leading-tight px-2">
                {promoPopupOffer.offerTitle || `Special Discount Offer!`}
              </h3>
              
              <p className="text-neutral-500 text-xs mt-2 px-4 leading-relaxed font-medium">
                {promoPopupOffer.offerDescription || `Use coupon code during checkout to claim your special discount.`}
              </p>

              <div className="my-5 bg-neutral-50 border border-neutral-200 rounded-2xl p-4 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-8 h-8 bg-gold-500/10 rounded-bl-full flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 text-gold-500" />
                </div>
                
                <span className="text-neutral-400 text-[10px] uppercase font-bold tracking-wider">Coupon Code</span>
                <div className="font-mono text-2xl font-black uppercase text-primary select-all tracking-widest mt-1">
                  {promoPopupOffer.code}
                </div>

                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(promoPopupOffer.code);
                        toast.success("Coupon code copied!");
                      } catch (e) {}
                    }}
                    className="text-xs bg-white border border-neutral-300 hover:bg-neutral-50 text-primary font-bold px-4 py-1.5 rounded-lg shadow-sm transition-all"
                  >
                    Copy Coupon
                  </button>
                </div>
              </div>

              {promoPopupOffer.expiryTime && (
                <div className="mb-6 flex flex-col items-center">
                  <span className="text-neutral-400 text-[10px] uppercase font-bold tracking-wider mb-1">Offer Ends In</span>
                  <div className="font-mono text-xl font-bold bg-red-50 text-red-600 px-4 py-1 rounded-lg border border-red-100 tracking-wider">
                    {getPromoCountdown(promoPopupOffer.expiryTime)}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <button
                  onClick={() => handleUsePromoCoupon(promoPopupOffer)}
                  className="w-full py-3.5 bg-black hover:bg-gold-500 hover:text-black text-gold-500 font-bold rounded-2xl transition-all shadow-md active:scale-95 text-sm uppercase tracking-wider cursor-pointer"
                >
                  Shop Now & Apply Code
                </button>
                <button
                  onClick={() => {
                    sessionStorage.setItem(`dismissed_popup_${promoPopupOffer.code}`, 'true');
                    setShowPromoPopup(false);
                    setPromoPopupOffer(null);
                  }}
                  className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-600 font-bold rounded-2xl text-xs transition-all cursor-pointer"
                >
                  Maybe Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Customer Special Offers Sheet Modal */}
      <AnimatePresence>
        {isSpecialOffersOpen && (
          <div className="fixed inset-0 z-[120] flex flex-col bg-neutral-100">
            <div className="bg-white border-b border-neutral-300 px-4 py-3 flex items-center gap-3 shadow-sm pt-safe">
              <button onClick={() => goBackOneStep(() => setIsSpecialOffersOpen(false))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
                <ChevronRight className="w-6 h-6 text-primary rotate-180" />
              </button>
              <h2 className="font-black text-xl text-primary flex items-center gap-2">
                <Gift className="w-5 h-5 text-gold-500" />
                Limited Time Deals
              </h2>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeOffers.length === 0 ? (
                <div className="bg-white p-8 rounded-2xl border border-neutral-300/50 text-center flex flex-col items-center justify-center h-64">
                  <Gift className="w-12 h-12 text-neutral-300 mb-3" />
                  <h3 className="font-bold text-neutral-700">No active offers right now</h3>
                  <p className="text-neutral-500 text-xs mt-1">Check back later for exclusive flash sales!</p>
                </div>
              ) : (
                activeOffers.map(offer => (
                  <div key={offer._id} className="bg-white rounded-2xl border border-gold-200 p-5 shadow-sm space-y-4 relative overflow-hidden">
                    <div className="absolute top-0 right-0 bg-red-600 text-white font-mono text-[10px] font-black px-3 py-1 rounded-bl-xl tracking-wider uppercase animate-pulse">
                      Flash Deal
                    </div>

                    <div>
                      <h3 className="font-black text-lg text-primary">{offer.offerTitle || 'Promo Code Available!'}</h3>
                      <p className="text-neutral-500 text-xs mt-1 font-medium leading-relaxed">{offer.offerDescription || 'Apply coupon on checkout to save.'}</p>
                    </div>

                    <div className="flex items-center justify-between bg-neutral-50 rounded-xl p-3 border border-neutral-200">
                      <div>
                        <span className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">Coupon Code</span>
                        <div className="font-mono text-lg font-black uppercase text-primary select-all">{offer.code}</div>
                      </div>
                      <div className="bg-green-50 text-green-700 px-3 py-1 rounded-full text-xs font-black border border-green-200">
                        {offer.discountPercent}% OFF
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                      {offer.expiryTime && (
                        <div className="flex items-center gap-1.5 text-xs text-red-600 font-bold bg-red-50 px-3 py-1.5 rounded-lg border border-red-100">
                          <Clock className="w-4 h-4" />
                          Ends In: <span className="font-mono">{getPromoCountdown(offer.expiryTime)}</span>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(offer.code);
                              toast.success("Coupon code copied!");
                            } catch (e) {}
                          }}
                          className="bg-white hover:bg-neutral-50 text-primary border border-neutral-300 font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition-all"
                        >
                          Copy Code
                        </button>
                        <button
                          onClick={() => handleUsePromoCoupon(offer)}
                          className="bg-black hover:bg-gold-500 hover:text-black text-gold-500 font-bold text-xs px-4 py-2.5 rounded-xl transition-all shadow-md"
                        >
                          Use Now
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </AnimatePresence>
    
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-100">
          <div className="bg-white border-b border-neutral-300 px-4 py-3 flex items-center gap-3 shadow-sm pt-safe">
            <button onClick={() => goBackOneStep(() => setIsAuthModalOpen(false))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
              <ChevronRight className="w-6 h-6 text-primary rotate-180" />
            </button>
            <h2 className="font-black text-xl text-primary">Login / Register</h2>
          </div>
          <div className="flex-1 overflow-y-auto p-6 bg-white flex flex-col items-center justify-center">
             <div className="w-20 h-20 bg-gold-50 rounded-full flex items-center justify-center text-gold-600 mb-6">
                <Smartphone className="w-10 h-10" />
             </div>
             <h3 className="text-2xl font-black text-primary mb-2 text-center">Welcome Back</h3>
             <p className="text-neutral-500 text-center mb-8 px-4 text-sm font-medium">Enter your mobile number to securely login or register.</p>
             
             <div className="w-full max-w-sm space-y-4">
                <div>
                  <label className="text-xs font-bold text-neutral-500 uppercase ml-1">Mobile Number</label>
                  <input 
                    type="tel" 
                    placeholder="Enter your 10-digit mobile number" 
                    value={customerPhone}
                    onChange={e => { setCustomerPhone(e.target.value); setCheckoutError(''); }}
                    className="w-full bg-stone-50 border border-neutral-200 rounded-xl py-3.5 px-4 focus:outline-none focus:ring-2 focus:ring-gold-500 font-bold"
                  />
                </div>
                {checkoutError && <p className="text-red-500 text-sm font-bold text-center">{checkoutError}</p>}
                
                {isOtpSent ? (
                   <div className="space-y-4 animate-fade-in">
                     <div>
                       <label className="text-xs font-bold text-neutral-500 uppercase ml-1">Enter OTP</label>
                       <input 
                         type="text" 
                         placeholder="4-digit OTP" 
                         value={otpInput} 
                         onChange={e => setOtpInput(e.target.value)} 
                         className="w-full bg-gold-50 border border-gold-200 rounded-xl py-3.5 px-4 focus:outline-none focus:ring-2 focus:ring-gold-500 font-bold text-center tracking-widest text-lg" 
                       />
                     </div>
                     <button onClick={async (e) => {
                       await handleVerifyOtp(e);
                       if (localStorage.getItem('rappani_customer_token')) {
                          goBackOneStep(() => setIsAuthModalOpen(false));
                       }
                     }} disabled={isVerifyingOtp} className="w-full premium-button py-3.5 rounded-xl font-bold shadow-md shadow-gold-500/20">{isVerifyingOtp ? 'Verifying...' : 'Verify & Login'}</button>
                   </div>
                ) : (
                   <button onClick={handleSendOtp} disabled={isSendingOtp} className="w-full bg-primary hover:bg-[#6D28D9] text-white py-3.5 rounded-xl font-bold shadow-md shadow-primary/20 transition-colors">
                     {isSendingOtp ? 'Sending...' : 'Send OTP'}
                   </button>
                )}
             </div>
          </div>
        </div>
      )}

      {isAddressModalOpen && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-100">
          <div className="bg-white border-b border-neutral-300 px-4 py-3 flex items-center gap-3 shadow-sm pt-safe">
            <button onClick={() => goBackOneStep(() => setIsAddressModalOpen(false))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
              <ChevronRight className="w-6 h-6 text-primary rotate-180" />
            </button>
            <h2 className="font-black text-xl text-primary">Saved Addresses</h2>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
            <AddressManager addresses={savedAddresses} onUpdateAddresses={handleUpdateAddresses} />
          </div>
        </div>
      )}

      {isOrdersModalOpen && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-100">
          <div className="bg-white border-b border-neutral-300 px-4 py-3 flex items-center gap-3 shadow-sm pt-safe">
            <button onClick={() => goBackOneStep(() => setIsOrdersModalOpen(false))} className="p-2 -ml-2 rounded-full hover:bg-gold-50">
              <ChevronRight className="w-6 h-6 text-primary rotate-180" />
            </button>
            <h2 className="font-black text-xl text-primary">My Orders</h2>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {!customerPhone || customerPhone.length < 10 ? (
              <div className="text-center py-12 text-neutral-400">
                <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />
                <p>Please add your 10-digit phone number in Account to view orders.</p>
              </div>
            ) : customerOrders.length === 0 ? (
              <div className="text-center py-12 text-neutral-400">
                <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />
                <p>No orders found for this number.</p>
              </div>
            ) : (
              customerOrders.map((order, idx) => (
                <div key={idx} className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-300/50">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                       <span className="text-xs font-bold text-neutral-500">Order Placed: {new Date(order.createdAt).toLocaleDateString()}</span>
                       <div className="font-black text-lg text-primary mt-0.5">₹{order.totalAmount}</div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${order.status === 'Completed' ? 'bg-gold-100 text-gold-900' : 'bg-orange-100 text-orange-700'}`}>
                        {order.status}
                      </span>
                      {order.paymentMethod === 'Razorpay' && order.paymentStatus === 'Pending' && (
                        <button 
                          onClick={() => handleRetryPayment(order)}
                          className="text-[10px] font-bold px-3 py-1 bg-blue-600 text-white rounded-full shadow-sm shadow-blue-500/20 hover:bg-blue-700 transition-colors"
                        >
                          Retry Payment
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-neutral-500 mb-5 whitespace-pre-wrap leading-relaxed">{order.itemsSummary}</div>
                  
                  {/* Visual Timeline */}
                  <div className="relative mt-2 mb-2 px-1">
                     <div className="absolute top-[5px] left-1 right-1 h-1 bg-neutral-100 -translate-y-1/2 rounded-full"></div>
                     <div className="absolute top-[5px] left-1 h-1 bg-primary -translate-y-1/2 rounded-full transition-all duration-500" style={{ width: order.status === 'Pending' ? '25%' : order.status === 'Processing' ? '50%' : order.status === 'Shipped' ? '75%' : order.status === 'Completed' ? '100%' : '0%' }}></div>
                     <div className="relative flex justify-between z-10">
                        <div className={`w-2.5 h-2.5 rounded-full border-2 bg-white ${order.status !== 'Cancelled' ? 'border-gold-500' : 'border-neutral-300'}`}></div>
                        <div className={`w-2.5 h-2.5 rounded-full border-2 bg-white ${['Processing', 'Shipped', 'Completed'].includes(order.status) ? 'border-gold-500' : 'border-neutral-300'}`}></div>
                        <div className={`w-2.5 h-2.5 rounded-full border-2 bg-white ${['Shipped', 'Completed'].includes(order.status) ? 'border-gold-500' : 'border-neutral-300'}`}></div>
                        <div className={`w-2.5 h-2.5 rounded-full border-2 bg-white ${order.status === 'Completed' ? 'border-gold-500' : 'border-neutral-300'}`}></div>
                     </div>
                     <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-2 px-1">
                        <span className={order.status !== 'Cancelled' ? 'text-gold-500' : ''}>Placed</span>
                        <span className={['Processing', 'Shipped', 'Completed'].includes(order.status) ? 'text-gold-500' : ''}>Packed</span>
                        <span className={['Shipped', 'Completed'].includes(order.status) ? 'text-gold-500' : ''}>Shipped</span>
                        <span className={order.status === 'Completed' ? 'text-gold-500' : ''}>Delivered</span>
                     </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showLocationMap === 'checkout' && (
        <LocationMap 
          onCancel={() => goBackOneStep(() => setShowLocationMap(null))}
          onConfirm={(address, lat, lng) => {
            setDeliveryAddress(address);
            if (lat && lng) {
              setCheckoutAddressFields(prev => ({...prev, mapsLink: `https://maps.google.com/?q=${lat},${lng}`}));
            }
            goBackOneStep(() => setShowLocationMap(null));
          }}
        />
      )}
      {showLocationMap === 'account' && (
        <LocationMap 
          onCancel={() => goBackOneStep(() => setShowLocationMap(null))}
          onConfirm={(address, lat, lng) => {
            let finalAddress = address;
            if (lat && lng) {
              finalAddress += `\nMaps Link: https://maps.google.com/?q=${lat},${lng}`;
            }
            setNewSavedAddress(finalAddress);
            goBackOneStep(() => setShowLocationMap(null));
          }}
        />
      )}

      {showGPayConfirm && (
         <div className="fixed inset-0 z-[100] flex items-center justify-center px-4 bg-primary/60 backdrop-blur-sm">
            <div className="bg-white p-6 rounded-2xl shadow-2xl w-full max-w-sm space-y-4">
               <h3 className="font-bold text-lg text-primary">Confirm Payment</h3>
               <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 mb-2">
                 <p className="text-sm text-gray-500 mb-2 font-medium">Scan to Pay via UPI</p>
                 <div className="flex justify-center mb-4 bg-white p-3 rounded-xl shadow-sm border border-gray-100">
                    <QRCode 
                      value={`upi://pay?pa=mohammedazzam200512@okaxis&pn=Rappani Store&am=${finalTotal}&cu=INR`} 
                      size={150}
                      level="H"
                    />
                 </div>
                 <p className="text-sm text-gray-500 mb-1 font-medium">Or copy UPI ID</p>
                 <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-gray-100">
                    <span className="font-bold text-gray-900">mohammedazzam200512@okaxis</span>
                    <button 
                      onClick={() => {
                        navigator.clipboard.writeText('mohammedazzam200512@okaxis');
                        toast.success("Copied!");
                      }}
                      className="text-gold-600 font-bold text-sm bg-gold-50 px-3 py-1 rounded-lg"
                    >
                      Copy
                    </button>
                 </div>
                 {/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) && (
                    <a 
                      href={`upi://pay?pa=mohammedazzam200512@okaxis&pn=Rappani%20Store&am=${finalTotal}&cu=INR`}
                      className="block w-full text-center mt-3 bg-[#1A73E8] text-white py-2 rounded-lg font-bold shadow-sm"
                    >
                      Open UPI App
                    </a>
                 )}
               </div>
               <p className="text-sm text-neutral-500">After payment, enter the 12-digit UTR or Reference Number below to confirm your order.</p>
               <input 
                   type="text" 
                   placeholder="Enter UTR Number" 
                   value={utrNumber}
                   onChange={e => setUtrNumber(e.target.value)}
                   className="w-full bg-gold-50 border border-neutral-300 rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-gold-500"
               />
               <div className="flex gap-3 pt-2">
                  <button onClick={() => goBackOneStep(() => setShowGPayConfirm(false))} className="flex-1 py-3 font-bold text-neutral-500 bg-neutral-100 rounded-xl">Cancel</button>
                  <button onClick={handleGPayConfirm} className="flex-1 py-3 font-bold text-white bg-primary rounded-xl shadow-md">Confirm</button>
               </div>
            </div>
         </div>
      )}

      {isVerifyingPayment && (
        <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="w-16 h-16 border-4 border-[#D4AF37] border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-white font-bold text-lg animate-pulse">Verifying Payment...</p>
          <p className="text-gray-400 text-xs mt-2">Please do not close this tab or refresh the page.</p>
        </div>
      )}

      {/* Order Success Modal */}
      {orderSuccessModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl animate-scale-up">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle2 className="w-10 h-10 text-green-600" />
            </div>
            <h2 className="text-2xl font-black text-gray-900 mb-2">Order Confirmed!</h2>
            <p className="text-gray-500 text-sm mb-6">
              Thank you for shopping with Rappani Store! Your order has been successfully placed.
            </p>
            <button 
              onClick={() => {
                setOrderSuccessModal(null);
                openTab('account'); // Navigate to account tab to see the order
              }}
              className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl shadow-md shadow-blue-500/20 hover:bg-blue-700 transition-colors"
            >
              View My Orders
            </button>
          </div>
        </div>
      )}

</div>
  );
}

const getCategoryColor = (category: string) => {
  switch (category) {
    case 'Stationary': return 'bg-gold-500/20 text-gold-500';
    case 'Fancy': return 'bg-purple-100 text-purple-700';
    case 'Toys': return 'bg-yellow-100 text-yellow-700';
    case 'Sports Items': return 'bg-orange-100 text-orange-700';
    case 'Snacks': return 'bg-gold-100 text-gold-900';
    default: return 'bg-neutral-100 text-primary-light';
  }
};

function StoreRoute(props: any) {
  const { shopId } = useParams<{ shopId: string }>();
  return <VisitorPanel {...props} initialShopId={shopId} />;
}

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [apiCategories, setApiCategories] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [publicShops, setPublicShops] = useState<any[]>([]);

  const loadMoreProducts = async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await fetchProducts(nextPage, 50);
      setProducts(prev => [...prev, ...(res.products || [])]);
      setPage(res.page);
      setHasMore(res.page < res.totalPages);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const loadAllPublicProducts = async () => {
    const firstPage = await fetchProducts(1, 500);
    let combined = firstPage.products || firstPage || [];
    if (firstPage.totalPages && firstPage.totalPages > 1) {
      const remainingPages = [];
      for (let p = 2; p <= firstPage.totalPages; p++) {
        remainingPages.push(fetchProducts(p, 500));
      }
      const restResults = await Promise.all(remainingPages);
      for (const r of restResults) {
        combined = [...combined, ...(r.products || [])];
      }
    }
    return combined;
  };

  const refreshStorefrontData = async () => {
    try {
      const isAdmin = !!localStorage.getItem('adminToken');
      const [allProducts, cats, shopsData] = await Promise.all([
        (isAdmin ? fetchAllAdminProducts() : loadAllPublicProducts()).catch(() => null),
        fetchCategoriesApi().catch(() => null),
        fetchPublicShopsApi().catch(() => null),
      ]);
      if (Array.isArray(allProducts)) setProducts(allProducts);
      if (Array.isArray(cats)) setApiCategories(cats);
      if (Array.isArray(shopsData)) setPublicShops(shopsData);
    } catch (e) {
      console.error("Failed to refresh storefront data", e);
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        const isAdmin = !!localStorage.getItem('adminToken');
        const [allProducts, allSettings] = await Promise.all([
          (isAdmin ? fetchAllAdminProducts() : loadAllPublicProducts()).catch(() => []),
          fetchSettings().catch(() => [])
        ]);
        setProducts(Array.isArray(allProducts) ? allProducts : (allProducts.products || []));
        setPage(1);
        setHasMore(false);
        const settingsMap = allSettings.reduce((acc: any, curr: any) => ({ ...acc, [curr.key]: curr.value }), {});
        setSettings(settingsMap);
        
        if (isAdmin) {
          fetchOrders().then(data => setOrders(Array.isArray(data) ? data : [])).catch(console.error);
        }
        fetchCategoriesApi().then(data => setApiCategories(Array.isArray(data) ? data : [])).catch(console.error);
        fetchPublicShopsApi().then(data => setPublicShops(Array.isArray(data) ? data : [])).catch(console.error);
      } catch (e) {
        console.error("Failed to load backend data", e);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Removed full screen loader to allow immediate rendering

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/store/:shopId" element={<StoreRoute products={products} settings={settings} setProducts={setProducts} hasMore={hasMore} isLoadingMore={isLoadingMore} loadMoreProducts={loadMoreProducts} apiCategories={apiCategories} setOrders={setOrders} publicShops={publicShops} onRefreshStorefront={refreshStorefrontData} />} />
        <Route path="/" element={<VisitorPanel products={products} settings={settings} setProducts={setProducts} hasMore={hasMore} isLoadingMore={isLoadingMore} loadMoreProducts={loadMoreProducts} apiCategories={apiCategories} setOrders={setOrders} publicShops={publicShops} onRefreshStorefront={refreshStorefrontData} />} />
        <Route path="/admin/*" element={
          <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-gray-50"><div className="w-8 h-8 border-4 border-gold-500 border-t-transparent rounded-full animate-spin"></div></div>}>
            <AdminApp orders={orders} products={products} setProducts={setProducts} apiCategories={apiCategories} setApiCategories={setApiCategories} settings={settings} setSettings={setSettings} />
          </Suspense>
        } />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
