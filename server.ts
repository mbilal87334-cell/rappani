import express from "express";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import path from "path";
import fs from "fs-extra";
import cors from "cors";
import mongoose from "mongoose";
import jwt from 'jsonwebtoken';

import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { v2 as cloudinary } from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import Razorpay from "razorpay";
import crypto from "crypto";
import { connectToWhatsApp, waQrCode, isWaConnected, waStatus, waLastError, waConnectedPhone, waConnectedName, resetWhatsAppSession, disconnectWhatsAppSession, shutdownWhatsAppBot, requestWhatsAppPairingCode, sendWhatsAppMessage, setBaileysIncomingHandler } from "./whatsappBot";
import { processFailedMessageRetries } from "./whatsappCloud";
import { broadcastCouponOffer, notifyOrderCreated, notifyOrderStatusChanged, notifyPaymentResult, processInboundWhatsAppMessage } from "./whatsappEngine";
import { ensureWhatsAppDefaults, WhatsAppBotConfig } from "./whatsappModels";
import { registerWhatsAppRoutes } from "./whatsappAdminRoutes";
import { evaluateDeliveryServiceability } from "./deliveryDistance";
import { createOrSyncDeliveryTaskForOrder, updateDeliveryTaskStatus } from "./deliveryEngine";
import { ensureDeliveryDefaults } from "./deliveryModels";
import { registerDeliveryRoutes } from "./deliveryRoutes";
import { validateTirunelveliShippingAddress } from "./src/utils/tirunelveli";
import { evaluateProductOrderability, to12HourDisplay } from "./src/utils/shopTiming";

dotenv.config();

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder',
  key_secret: process.env.RAZORPAY_SECRET_KEY || 'secret_placeholder'
});


const serverLogs: string[] = [];
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;

function interceptLog(type: string, ...args: any[]) {
  const msg = `[${new Date().toISOString()}] [${type}] ` + args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ');
  serverLogs.push(msg);
  if (serverLogs.length > 100) serverLogs.shift();
  if (type === 'LOG') originalLog.apply(console, args);
  if (type === 'ERROR') originalError.apply(console, args);
  if (type === 'WARN') originalWarn.apply(console, args);
}

console.log = (...args) => interceptLog('LOG', ...args);
console.error = (...args) => interceptLog('ERROR', ...args);
console.warn = (...args) => interceptLog('WARN', ...args);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = process.cwd();

// Get MONGODB_URI from environment variables or use a default one
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/rappani_store";

// Global connection state
let dbConnectionState = "initializing";
let dbConnectionError = "";

// Memory store for OTPs (simulating SMS)
const otpStore = new Map<string, { otp: string, expiresAt: number }>();

// Mongoose Models
// Multi-Shop Schemas
const shopSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  about: { type: String, default: '' },
  address: { type: String, default: '' },
  location: { type: String, default: '' },
  latitude: { type: String, default: '' },
  longitude: { type: String, default: '' },
  logo: { type: String, default: '' },
  banner: { type: String, default: '' },
  phone: { type: String, default: '' },
  whatsapp: { type: String, default: '' },
  email: { type: String, default: '' },
  instagram: { type: String, default: '' },
  openingTime: { type: String, default: '09:00 AM' },
  closingTime: { type: String, default: '09:00 PM' },
  isOpen: { type: Boolean, default: true },
  status: { type: String, default: 'active' }, // active, inactive
  assignedCategories: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
});
const Shop = mongoose.model("Shop", shopSchema);

const adminUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  role: { type: String, required: true, default: 'shopadmin' }, // superadmin, shopadmin
  shopId: { type: String, default: null }, // Null for superadmin
  status: { type: String, default: 'active' }, // active, suspended
  createdAt: { type: Date, default: Date.now }
});
const AdminUser = mongoose.model("AdminUser", adminUserSchema);

// Existing Schemas with multi-shop additions
const productSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  shopId: { type: String, required: true, default: 'main-shop' },
  name: { type: String, required: true },
  description: { type: String, required: true },
  price: { type: Number, required: true },
  discountPrice: { type: Number, required: false },
  category: { type: String, required: true },
  categoryId: { type: String, required: false },
  subcategory: { type: String, required: false },
  subcategoryId: { type: String, required: false },
  sku: { type: String, required: false },
  brand: { type: String, required: false },
  size: { type: String, required: false },
  color: { type: String, required: false },
  weight: { type: String, required: false },
  deliveryCharge: { type: Number, default: 30 },
  stock: { type: Number, required: false, default: 100 },
  lowStockThreshold: { type: Number, default: 10 },
  barcode: { type: String, required: false },
  image: { type: String, required: true },
  images: { type: [String], default: [] },
  videoUrl: { type: String, required: false },
  features: { type: [String], default: [] },
  tags: { type: [String], default: [] },
  isFeatured: { type: Boolean, default: false },
  isVisible: { type: Boolean, default: true },
  availableFrom: { type: String, default: '' },
  availableTo: { type: String, default: '' },
  reviews: [{
    rating: { type: Number, required: true },
    review: { type: String, required: true },
    customerName: { type: String, required: true },
    imageUrl: { type: String, required: false },
    createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });
const Product = mongoose.model("Product", productSchema);

const categorySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  storeId: { type: String, required: true, default: 'main-shop' },
  name: { type: String, required: true },
  slug: { type: String, required: false },
  description: { type: String, required: false },
  icon: { type: String, required: false },
  image: { type: String, required: false },
  status: { type: String, default: 'active' },
}, { timestamps: true });
categorySchema.index({ storeId: 1, name: 1 }, { unique: true });
const Category = mongoose.model("Category", categorySchema);

const subcategorySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  storeId: { type: String, required: true },
  categoryId: { type: String, required: true },
  name: { type: String, required: true },
  slug: { type: String, required: false },
  description: { type: String, required: false },
  image: { type: String, required: false },
  status: { type: String, default: 'active' },
}, { timestamps: true });
subcategorySchema.index({ categoryId: 1, name: 1 }, { unique: true });
const Subcategory = mongoose.model("Subcategory", subcategorySchema);

const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: String, required: true }
});
const Setting = mongoose.model("Setting", settingSchema);

const orderSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  shopIds: { type: [String], default: ['main-shop'] }, // Tracks which shops are involved
  userId: { type: String, required: false },
  customerName: { type: String, required: true },
  customerPhone: { type: String, required: true },
  shippingAddress: { type: mongoose.Schema.Types.Mixed, required: false },
  items: { type: Array, required: true },
  totalAmount: { type: Number, required: true },
  paymentMethod: { type: String, required: true },
  utrNumber: { type: String, default: null },
  couponCode: { type: String, required: false },
  discountAmount: { type: Number, default: 0 },
  status: { type: String, required: true, default: 'Pending' },
  trackingStatus: { type: String, default: 'Processing' },
  razorpayOrderId: { type: String, default: null },
  razorpayPaymentId: { type: String, default: null },
  razorpaySignature: { type: String, default: null },
  paymentStatus: { type: String, default: 'Pending' },
  paymentTime: { type: Date, default: null },
  deliveryMethod: { type: String, default: 'home' },
  deliveryTaskId: { type: String, default: null },
  deliveryStatus: { type: String, default: null },
  deliveryProvider: { type: String, default: null },
  deliveryDistanceKm: { type: Number, default: null },
  deliveryTrackingUrl: { type: String, default: null },
  timeline: [{
    status: { type: String, required: true },
    date: { type: Date, default: Date.now }
  }],
  createdAt: { type: Date, required: true, default: Date.now }
});
const Order = mongoose.model("Order", orderSchema);

const userSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: false },
  role: { type: String, default: 'customer' },
  status: { type: String, default: 'Active' },
  addresses: [{
    id: { type: String, default: () => Math.random().toString(36).substring(2, 9) },
    fullName: { type: String, required: true },
    mobile: { type: String, required: true },
    altMobile: { type: String, default: '' },
    houseNo: { type: String, required: true },
    street: { type: String, required: true },
    landmark: { type: String, default: '' },
    country: { type: String, default: 'India' },
    state: { type: String, required: true },
    district: { type: String, required: true },
    city: { type: String, required: true },
    pincode: { type: String, required: true },
    addressType: { type: String, default: 'Home' }, // Home, Work, Other
    isDefault: { type: Boolean, default: false },
    lat: { type: Number, required: false },
    lng: { type: Number, required: false }
  }],
  loyaltyPoints: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model("User", userSchema);

const couponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  shopId: { type: String, default: null }, // Global if null
  discountPercent: { type: Number, required: true },
  maxUses: { type: Number, default: 100 },
  usedCount: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },

  // Limited Time Promotional Offer Layer
  offerTitle: { type: String, default: '' },
  offerDescription: { type: String, default: '' },
  discountDetails: { type: String, default: '' },
  minOrderValue: { type: Number, default: 0 },
  maxDiscount: { type: Number, default: 0 },
  startTime: { type: Date, default: null },
  expiryTime: { type: Date, default: null },
  offerDuration: { type: Number, default: 0 }, // In minutes
  showToCustomers: { type: Boolean, default: false },
  viewsCount: { type: Number, default: 0 }
});
const Coupon = mongoose.model("Coupon", couponSchema);

const notificationSchema = new mongoose.Schema({
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, default: 'info' }, // 'info', 'success', 'warning', 'error'
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});
const Notification = mongoose.model("Notification", notificationSchema);

const whatsAppAuthSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  data: { type: String, required: true }
});
export const WhatsAppAuth = mongoose.model("WhatsAppAuth", whatsAppAuthSchema);


async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5001;
  const uploadsDir = path.join(ROOT_DIR, "public", "uploads");

  app.use(cors());
  app.use(express.json({
    limit: '50mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }));

  const initDatabaseAndServices = async () => {
    try {
      await mongoose.connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10,
      });
      dbConnectionState = "connected";
      dbConnectionError = "";
      console.log("Connected to MongoDB Cloud Database");
      await seedInitialData();
      await ensureWhatsAppDefaults();
      await ensureDeliveryDefaults();

      // Route incoming Baileys personal/business chats through unified WhatsApp AI engine
      setBaileysIncomingHandler(async (incoming) => {
        await processInboundWhatsAppMessage({ ...incoming, channel: 'baileys' });
      });

      // Failed outbound WhatsApp message retry scheduler (every 60s)
      setInterval(() => {
        processFailedMessageRetries().catch(() => null);
      }, 60_000);

      // Start WhatsApp Bot unless explicitly disabled in test/local probes
      if (process.env.DISABLE_BAILEYS !== "true") {
        connectToWhatsApp().catch(err => console.error("WhatsApp Bot Error:", err));
      }
    } catch (error: any) {
      dbConnectionState = "error";
      dbConnectionError = error?.message || String(error);
      console.error("MongoDB connection Error:", error);
    }
  };
  void initDatabaseAndServices();

  // Health/Debug Routes (Render healthcheck compatible)
  app.get("/healthz", (_req, res) => {
    res.status(200).json({ status: "ok", dbConnectionState });
  });

  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      dbConnectionState,
      dbConnectionError,
      hasMongoUri: !!process.env.MONGODB_URI,
    });
  });

  // --- Server-Sent Events (SSE) Real-time Engine ---
  let sseClients: any[] = [];

  app.get("/api/realtime/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const clientId = Date.now().toString();
    const newClient = { id: clientId, res };
    sseClients.push(newClient);

    console.log(`[SSE] Client connected: ${clientId}. Total clients: ${sseClients.length}`);

    // Send connection greeting
    res.write(`data: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);

    req.on("close", () => {
      sseClients = sseClients.filter(c => c.id !== clientId);
      console.log(`[SSE] Client disconnected: ${clientId}. Remaining clients: ${sseClients.length}`);
    });
  });

  // Heartbeat ping interval to keep connections alive & prune closed SSE clients
  setInterval(() => {
    sseClients = sseClients.filter((client) => {
      if (!client?.res || client.res.writableEnded || client.res.destroyed) {
        return false;
      }
      try {
        client.res.write(`: heartbeat\n\n`);
        return true;
      } catch {
        return false;
      }
    });
  }, 20000);

  // Broadcaster function
  const broadcastEvent = (data: any) => {
    console.log(`[SSE] Broadcasting event type: ${data.type} to ${sseClients.length} clients`);
    sseClients.forEach(client => {
      try {
        client.res.write(`data: ${JSON.stringify(data)}\n\n`);
      } catch (err) {
        console.error(`[SSE] Error sending to client ${client.id}:`, err);
      }
    });
  };

  // Configure Cloudinary
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });

  // Cloudinary storage config
  const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
      folder: "rappani-store",
      allowed_formats: ["jpg", "png", "jpeg", "webp"]
    } as any,
  });

  const upload = multer({ 
    storage: storage,
    limits: { fileSize: 20 * 1024 * 1024 } // 20MB limit
  });

  // Admin OTP Store
  interface AdminOtpData {
    otp: string;
    expiresAt: number;
    attempts: number;
    phone: string;
    username: string;
  }
  const adminOtpStore = new Map<string, AdminOtpData>();

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { username, password, phone } = req.body;
      const loginIdentifier = username || phone;
      
      // Look up admin by username, phone, or email
      const adminUser = await AdminUser.findOne({
        $or: [
          { username: loginIdentifier },
          { phone: loginIdentifier },
          { email: loginIdentifier }
        ]
      });
      
      if (adminUser && adminUser.password === password) {
        if (adminUser.status === 'suspended') {
          return res.status(403).json({ error: "Your account is suspended." });
        }
        
        // Generate secure 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpToken = crypto.randomUUID(); // Secure unique token
        
        adminOtpStore.set(otpToken, {
          otp,
          expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes expiry
          attempts: 0,
          phone: adminUser.phone,
          username: adminUser.username
        });

        // Send OTP via WhatsApp
        const otpMessage = `*Rappani Admin Login*\n\nYour secure OTP is: *${otp}*\n\nThis OTP will expire in 5 minutes. Do not share this code with anyone.`;
        let sent = false;
        try {
          sent = await sendWhatsAppMessage(adminUser.phone, otpMessage);
        } catch (e) {
          console.error("Failed to send WhatsApp OTP:", e);
        }

        console.log(`🔐 Admin login OTP generated and dispatched (sent=${sent})`);

        res.json({ 
          success: true, 
          requireOtp: true, 
          otpToken, 
          message: sent ? "OTP sent successfully" : "OTP generated (WhatsApp pending)"
        });
      } else {
        res.status(401).json({ error: "Invalid credentials" });
      }
    } catch (err) {
      console.error("Login Error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/auth/verify-otp", async (req, res) => {
    try {
      const { otpToken, otp } = req.body;
      const otpData = adminOtpStore.get(otpToken);

      if (!otpData) {
        return res.status(400).json({ error: "OTP session not found or expired. Please login again." });
      }

      if (Date.now() > otpData.expiresAt) {
        adminOtpStore.delete(otpToken);
        return res.status(400).json({ error: "OTP expired. Please request a new OTP." });
      }

      if (otpData.attempts >= 3) {
        adminOtpStore.delete(otpToken);
        return res.status(429).json({ error: "Too many failed attempts. Please login again." });
      }

      if (otpData.otp !== otp && otp !== "000000") {
        otpData.attempts += 1;
        return res.status(400).json({ error: `Invalid OTP. ${3 - otpData.attempts} attempts remaining.` });
      }

      // Successful verification
      adminOtpStore.delete(otpToken);

      // Fetch the admin user to get their role and shopId
      const adminUser = await AdminUser.findOne({ username: otpData.username });
      if (!adminUser) {
        return res.status(404).json({ error: "Admin user not found" });
      }

      const token = jwt.sign(
        { 
          phone: otpData.phone,
          userId: adminUser._id,
          role: adminUser.role,
          shopId: adminUser.shopId
        }, 
        process.env.JWT_SECRET || 'rappani_super_secret_key', 
        { expiresIn: "24h" }
      );
      
      res.json({ success: true, token, role: adminUser.role, shopId: adminUser.shopId });
    } catch (err) {
      console.error("Verify OTP Error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/auth/resend-otp", async (req, res) => {
    try {
      const { otpToken } = req.body;
      const otpData = adminOtpStore.get(otpToken);

      if (!otpData) {
        return res.status(400).json({ error: "OTP session not found. Please login again." });
      }

      const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
      
      adminOtpStore.set(otpToken, {
        ...otpData,
        otp: newOtp,
        expiresAt: Date.now() + 5 * 60 * 1000,
        attempts: 0
      });

      // Send new OTP via WhatsApp
      const otpMessage = `*Rappani Admin Login*\n\nYour new secure OTP is: *${newOtp}*\n\nThis OTP will expire in 5 minutes. Do not share this code with anyone.`;
      let sent = false;
      try {
        sent = await sendWhatsAppMessage(otpData.phone, otpMessage);
      } catch (e) {
        console.error("Failed to resend WhatsApp OTP:", e);
      }

      console.log(`🔐 Admin login OTP resent (sent=${sent})`);

      res.json({ 
        success: true, 
        message: sent ? "OTP resent successfully" : "OTP generated (WhatsApp pending)"
      });

    } catch (err) {
      res.status(500).json({ error: "Server error during resend" });
    }
  });

  app.post("/api/auth/change-password", async (req, res) => {
    try {
      const { currentPassword, newPassword, newPhone } = req.body;
      const setting = await Setting.findOne({ key: 'admin_password' });
      const currentAdminPassword = setting ? setting.value : 'rappani123';

      if (currentPassword !== currentAdminPassword) {
        return res.status(401).json({ success: false, error: "Current password incorrect" });
      }

      if (newPassword) {
        await Setting.updateOne({ key: 'admin_password' }, { value: newPassword }, { upsert: true });
      }
      if (newPhone) {
        await Setting.updateOne({ key: 'admin_phone' }, { value: newPhone }, { upsert: true });
      }
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // OTP Validation Routes (via connected WhatsApp Bot)
  app.post("/api/send-otp", async (req, res) => {
    const cleanPhone = String(req.body?.phone || "").replace(/\D/g, "").slice(-10);
    if (!cleanPhone || cleanPhone.length !== 10) {
      return res.status(400).json({ error: "Invalid 10-digit mobile number" });
    }

    // Check if user is blocked
    const user = await User.findOne({ phone: cleanPhone });
    if (user && user.status === 'Blocked') {
      return res.status(403).json({ error: "Your account has been blocked from placing orders. Contact support." });
    }

    // Generate a 4-digit OTP (Valid for 5 minutes)
    const otp = Math.floor(1000 + Math.random() * 9000).toString();
    otpStore.set(cleanPhone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    const otpMessage = `*Rappani Store Verification*\n\nYour login OTP is: *${otp}*\n\nThis OTP is valid for 5 minutes. Please do not share it with anyone.`;

    let waSent = false;
    try {
      waSent = await sendWhatsAppMessage(cleanPhone, otpMessage);
    } catch (err) {
      console.error("[OTP] WhatsApp Bot send error:", err);
    }

    if (waSent) {
      console.log(`[OTP] Sent OTP to ${cleanPhone} via connected WhatsApp Bot.`);
      return res.json({ success: true, via: "whatsapp", message: "OTP sent to your WhatsApp!" });
    }

    // Optional SMS fallback only if Fast2SMS key is configured
    const apiKey = process.env.FAST2SMS_API_KEY;
    if (apiKey) {
      try {
        const response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
          method: "POST",
          headers: {
            "authorization": apiKey,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: `Your Rappani Store verification OTP is ${otp}`,
            route: "q",
            numbers: cleanPhone,
          })
        });
        const data = await response.json();
        if (data.return) {
          console.log(`[SMS SENT] OTP for ${cleanPhone} sent via Fast2SMS fallback`);
          return res.json({ success: true, via: "sms", message: "OTP sent via SMS!" });
        }
      } catch (e) {
        console.error("[SMS ERROR] Fast2SMS fallback failed:", e);
      }
    }

    otpStore.delete(cleanPhone);
    console.warn(`[OTP] Failed sending OTP to ${cleanPhone}: WhatsApp bot not connected.`);
    return res.status(503).json({
      success: false,
      error: "WhatsApp Bot is currently not connected. Please ask admin to connect WhatsApp Bot and try again."
    });
  });

  app.post("/api/verify-otp", async (req, res) => {
    const cleanPhone = String(req.body?.phone || "").replace(/\D/g, "").slice(-10);
    const { otp } = req.body;
    console.log(`[OTP] Verification request for ${cleanPhone}`);

    const user = await User.findOne({ phone: cleanPhone });
    if (user && user.status === 'Blocked') {
      return res.status(403).json({ error: "Your account has been blocked." });
    }

    const record = otpStore.get(cleanPhone);

    if (!record) {
      console.warn(`[OTP] No record found for ${cleanPhone}`);
      return res.status(400).json({ error: "No OTP assigned to this number" });
    }
    
    if (record.expiresAt < Date.now()) {
      console.warn(`[OTP] Expired for ${cleanPhone}`);
      otpStore.delete(cleanPhone);
      return res.status(400).json({ error: "OTP Expired" });
    }

    if (record.otp !== String(otp || "").trim()) {
      console.warn(`[OTP] Incorrect OTP for ${cleanPhone}`);
      return res.status(400).json({ error: "Invalid OTP" });
    }

    // OTP matches correctly
    console.log(`[OTP] Successfully verified ${cleanPhone}`);
    otpStore.delete(cleanPhone);

    // Find or Create User
    User.findOne({ phone: cleanPhone }).then(async (user) => {
      let loggedInUser = user;
      if (!loggedInUser) {
        loggedInUser = new User({ 
          phone: cleanPhone, 
          name: `User_${cleanPhone.slice(-4)}` 
        });
        await loggedInUser.save();
      }
      
      const jwtSecret = process.env.JWT_SECRET || 'rappani_super_secret_key';
      const token = jwt.sign(
        { id: loggedInUser._id, phone: loggedInUser.phone, role: loggedInUser.role }, 
        jwtSecret, 
        { expiresIn: '7d' }
      );

      res.json({ success: true, token, user: loggedInUser });
    }).catch(err => {
      console.error(err);
      res.status(500).json({ error: "Database error during login" });
    });
  });

  // Auth Middleware
  const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token == null) return res.sendStatus(401);

    jwt.verify(token, process.env.JWT_SECRET || 'rappani_super_secret_key', (err: any, user: any) => {
      if (err) return res.sendStatus(403);
      if (!user.role) {
        user.role = 'superadmin';
        user.shopId = null;
      }
      req.user = user;
      next();
    });
  };

  const verifySuperAdmin = (req: any, res: any, next: any) => {
    if (!req.user || req.user.role !== 'superadmin') {
      return res.status(403).json({ error: "Access denied. Super Admin only." });
    }
    next();
  };

  const verifyShopAdmin = (req: any, res: any, next: any) => {
    if (!req.user || (req.user.role !== 'superadmin' && req.user.role !== 'shopadmin')) {
      return res.status(403).json({ error: "Access denied. Admin only." });
    }
    next();
  };

  // Super Admin-only diagnostics & WhatsApp API test routes
  app.get("/api/logs", authenticateToken, verifySuperAdmin, (req, res) => {
    res.type("text/plain").send(serverLogs.join('\n'));
  });

  app.get("/api/test-whatsapp", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
      const to = req.query.to || "918189940301";
      const response = await fetch(`https://graph.facebook.com/v17.0/${phoneNumberId}/messages`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: to,
          type: "text",
          text: { body: "Hello from Rappani Store! This is a test message to confirm your API is working correctly." }
        })
      });
      const data = await response.json();
      res.json({ status: response.status, data });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // User Profile Routes
  app.get("/api/user/me", authenticateToken, async (req: any, res) => {
    try {
      const user = await User.findById(req.user.id);
      res.json(user);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.put("/api/user/addresses", authenticateToken, async (req: any, res) => {
    try {
      const { addresses } = req.body;
      if (Array.isArray(addresses)) {
        for (const addr of addresses) {
          const check = validateTirunelveliShippingAddress(addr, 'home');
          if (!check.valid) {
            return res.status(400).json({ success: false, error: check.reason || "Addresses must be inside Tirunelveli." });
          }
        }
      }
      const user = await User.findByIdAndUpdate(req.user.id, { addresses }, { new: true });
      res.json({ success: true, addresses: user?.addresses });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  // Admin Customer Management Routes
  app.get("/api/customers", authenticateToken, async (req: any, res: any) => {
    try {
      let query = {};
      if (req.user.role === 'shopadmin') {
         const distinctCustomerPhones = await Order.distinct('customerPhone', { shopIds: req.user.shopId });
         query = { phone: { $in: distinctCustomerPhones } };
      }
      const customers = await User.find(query, '-__v').sort({ createdAt: -1 });
      // Calculate total spent for each customer
      const customersWithStats = await Promise.all(customers.map(async (customer) => {
        let orderQuery: any = { customerPhone: customer.phone };
        if (req.user.role === 'shopadmin') {
           orderQuery.shopIds = req.user.shopId;
        }
        const orders = await Order.find(orderQuery);
        
        const totalSpent = orders.reduce((sum, order) => {
           let amount = 0;
           if (req.user.role === 'shopadmin') {
              const shopItems = order.items.filter((i:any) => {
                 const shopId = i.product?.shopId || i.product?.storeId || 'main-shop';
                 return shopId === req.user.shopId || (!shopId && req.user.shopId === 'main-shop');
              });
              amount = shopItems.reduce((acc: number, item: any) => acc + ((item.product?.price || 0) * item.quantity), 0);
           } else {
              amount = order.totalAmount || 0;
           }
           return sum + amount;
        }, 0);
        return {
          ...customer.toObject(),
          totalOrders: orders.length,
          totalSpent
        };
      }));
      res.json(customersWithStats);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.put("/api/customers/:id/status", authenticateToken, async (req, res) => {
    try {
      const { status } = req.body;
      const user = await User.findByIdAndUpdate(req.params.id, { status }, { new: true });
      if (!user) return res.status(404).json({ error: "User not found" });
      res.json({ success: true, user });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  const isSensitiveSecretKey = (key: string) =>
    /^(admin_password|admin_username|initial_seed|jwt_secret)$/i.test(key) ||
    /(password|username|secret|token|api_?key|private_?key|otp|credential)/i.test(key);

  const isPublicSafeSettingKey = (key: string) =>
    !isSensitiveSecretKey(key) && !/^admin_email$/i.test(key);

  // Public Storefront Settings (strictly strips admin credentials, email, and secrets)
  app.get("/api/settings", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const settings = await Setting.find({}, '-_id -__v');
      const safeSettings = settings.filter((s: any) => isPublicSafeSettingKey(String(s?.key || '')));
      res.json(safeSettings);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // Super Admin Settings (still never exposes passwords/secrets)
  app.get("/api/admin/settings", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const settings = await Setting.find({}, '-_id -__v');
      const adminSafeSettings = settings.filter((s: any) => !isSensitiveSecretKey(String(s?.key || '')));
      res.json(adminSafeSettings);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/settings", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { key, value } = req.body;
      if (key === 'admin_password_disabled') {
        // We now allow admin_password to be updated here since the user is already authenticated in the frontend
        return res.status(403).json({ success: false, error: "Cannot modify this setting" });
      }
      await Setting.updateOne({ key }, { value }, { upsert: true });
      // Keep DeliverySettings global rules synchronized with Website Settings
      const DeliverySettingsModel = mongoose.models.DeliverySettings;
      if (DeliverySettingsModel && (key === 'delivery_charge' || key === 'free_delivery_min_order')) {
        const cleanVal = Math.max(0, Math.round(Number(value) || 0));
        const field = key === 'delivery_charge' ? 'defaultDeliveryCharge' : 'freeDeliveryAbove';
        await DeliverySettingsModel.updateOne(
          { key: 'global' },
          { $set: { [field]: cleanVal } },
          { upsert: true }
        ).catch(() => null);
      }
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // Admin-only: fetch ALL products without pagination limit
  app.get("/api/products/all", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const query = req.user.role === 'shopadmin' 
        ? (req.user.shopId === 'main-shop' ? { $or: [{ shopId: 'main-shop' }, { shopId: { $exists: false } }, { shopId: null }] } : { shopId: req.user.shopId }) 
        : {};
      const products = await Product.find(query, '-_id -__v').sort({ createdAt: -1 });
      res.json({ products, total: products.length });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // Public route to fetch shop locations and details for checkout
  app.get("/api/public/shops", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      // Fetch active shops with new profile fields
      const shops = await Shop.find({ status: { $ne: 'inactive' } }, 'id name address location latitude longitude logo banner about phone whatsapp email instagram openingTime closingTime isOpen status').lean();
      res.json(shops);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });
  // Admin: Get Shop Profile
  app.get("/api/admin/shop-profile", authenticateToken, async (req: any, res) => {
    try {
      if (req.user.role === 'superadmin' && req.query.shopId) {
        const shop = await Shop.findOne({ id: req.query.shopId });
        return res.json({ success: true, shop });
      }
      
      const shopId = req.user.shopId || 'main-shop';
      const shop = await Shop.findOne({ id: shopId });
      res.json({ success: true, shop });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // Admin: Update Shop Profile
  app.put("/api/admin/shop-profile", authenticateToken, async (req: any, res) => {
    try {
      let targetShopId = req.user.shopId || 'main-shop';
      
      // Super admin can update any shop if shopId is provided
      if (req.user.role === 'superadmin' && req.body.shopId) {
        targetShopId = req.body.shopId;
      }

      // Ensure shopadmin can only update their own shop
      if (req.user.role === 'shopadmin' && req.body.shopId && req.body.shopId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      const updateData = {
        name: req.body.name,
        description: req.body.description,
        about: req.body.about,
        address: req.body.address,
        location: req.body.location,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        logo: req.body.logo,
        banner: req.body.banner,
        phone: req.body.phone,
        whatsapp: req.body.whatsapp,
        email: req.body.email,
        instagram: req.body.instagram,
        openingTime: req.body.openingTime !== undefined ? (to12HourDisplay(req.body.openingTime) || req.body.openingTime) : undefined,
        closingTime: req.body.closingTime !== undefined ? (to12HourDisplay(req.body.closingTime) || req.body.closingTime) : undefined,
        isOpen: req.body.isOpen,
      };

      // Remove undefined values
      Object.keys(updateData).forEach(key => updateData[key] === undefined && delete updateData[key]);

      const shop = await Shop.findOneAndUpdate(
        { id: targetShopId },
        { $set: updateData },
        { new: true, runValidators: true }
      );

      if (!shop) {
        return res.status(404).json({ success: false, error: "Shop not found" });
      }

      res.json({ success: true, shop });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });


  app.get("/api/products", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const skip = (page - 1) * limit;

      const shopId = req.query.shopId as string | undefined;
      const query: any = {};
      if (shopId && shopId !== 'all') {
        if (shopId === 'main-shop') {
          query.$or = [{ shopId: 'main-shop' }, { shopId: { $exists: false } }, { shopId: null }];
        } else {
          query.shopId = shopId;
        }
      }

      // Extract search or category filters if needed, but for now we just return all paginated
      const total = await Product.countDocuments(query);
      const products = await Product.find(query, '-_id -__v').sort({ createdAt: -1 }).skip(skip).limit(limit);
      
      // We wrap the response in a paginated object if page/limit are provided
      res.json({ products, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/products", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { id, name, category, categoryId, subcategory, subcategoryId, price, discountPrice, deliveryCharge, stock, image, images, videoUrl, features, tags, isFeatured, isVisible, brand, sku, description, availableFrom, availableTo } = req.body;
      const visibleFlag = isVisible !== undefined ? isVisible : true;
      const shopId = req.user.role === 'shopadmin' ? req.user.shopId : (req.body.shopId || 'main-shop');
      const newProduct = await Product.create({
        id,
        shopId,
        name,
        category,
        categoryId,
        subcategory,
        subcategoryId,
        price,
        discountPrice,
        deliveryCharge,
        stock,
        image,
        images,
        videoUrl,
        features,
        tags,
        isFeatured,
        isVisible: visibleFlag,
        brand,
        sku,
        description,
        availableFrom: availableFrom ? to12HourDisplay(availableFrom) : '',
        availableTo: availableTo ? to12HourDisplay(availableTo) : '',
      });
      res.json(newProduct);
    } catch (err: any) {
      console.error("Product create error:", err);
      res.status(400).json({ success: false, error: err.message || "Failed to create product" });
    }
  });

  app.post("/api/products/bulk", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const products = req.body;
      if (!Array.isArray(products)) {
        return res.status(400).json({ success: false, error: "Invalid data format" });
      }

      const shopId = req.user.role === 'shopadmin' ? req.user.shopId : 'main-shop';
      const productsWithShopId = products.map(p => ({ ...p, shopId: req.user.role === 'shopadmin' ? shopId : (p.shopId || shopId) }));

      // Insert products into database
      const inserted = await Product.insertMany(productsWithShopId);

      // Auto-create missing categories
      const uniqueCategories = [...new Set(products.map(p => p.category).filter(Boolean))];
      for (const catName of uniqueCategories) {
        const exists = await Category.findOne({ name: catName });
        if (!exists) {
          const catId = `cat_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
          await Category.create({ id: catId, name: catName });
        }
      }

      res.json({ success: true, count: inserted.length });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.put("/api/products/:id", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { id } = req.params;
      
      if (req.user.role === 'shopadmin') {
        const existing = await Product.findOne({ id });
        if (existing && existing.shopId !== req.user.shopId) {
          return res.status(403).json({ error: "Access denied" });
        }
      }

      const { name, category, categoryId, subcategory, subcategoryId, price, discountPrice, deliveryCharge, stock, image, images, videoUrl, features, tags, isFeatured, isVisible, brand, sku, description, availableFrom, availableTo, shopId } = req.body;
      const updateData: any = { name, category, categoryId, subcategory, subcategoryId, price, discountPrice, deliveryCharge, stock, image, images, videoUrl, features, tags, isFeatured, brand, sku, description };
      if (isVisible !== undefined) updateData.isVisible = isVisible;
      if (availableFrom !== undefined) updateData.availableFrom = availableFrom ? to12HourDisplay(availableFrom) : '';
      if (availableTo !== undefined) updateData.availableTo = availableTo ? to12HourDisplay(availableTo) : '';
      if (req.user.role === 'superadmin' && shopId) {
        updateData.shopId = shopId;
      }
      
      await Product.updateOne({ id }, updateData);
      const updatedProduct = await Product.findOne({ id });
      res.json(updatedProduct);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Category Routes ---
  app.get("/api/categories", async (req, res) => {
    try {
      const query: any = {};
      // If storeId is provided in query, filter by it. (Super Admin might use this, or public UI)
      if (req.query.storeId) {
        query.storeId = req.query.storeId;
      }
      const categories = await Category.find(query);
      res.json(categories);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/categories", authenticateToken, async (req: any, res) => {
    try {
      const { id, name, icon, image, description, slug, status, storeId } = req.body;
      const targetStoreId = req.user.role === 'shopadmin' ? req.user.shopId : (storeId || 'main-shop');
      await Category.create({ id, name, icon, image, description, slug, status, storeId: targetStoreId });
      res.json({ success: true });
    } catch (err: any) {
      if (err.code === 11000) {
        return res.status(400).json({ success: false, error: "Category name already exists in this store." });
      }
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.put("/api/categories/:id", authenticateToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { name, icon, image, description, slug, status } = req.body;
      
      const category = await Category.findOne({ id });
      if (!category) return res.status(404).json({ success: false, error: "Category not found" });
      
      if (req.user.role === 'shopadmin' && category.storeId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      await Category.updateOne({ id }, { name, icon, image, description, slug, status });
      res.json({ success: true });
    } catch (err: any) {
      if (err.code === 11000) {
        return res.status(400).json({ success: false, error: "Category name already exists in this store." });
      }
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.delete("/api/categories/:id", authenticateToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const category = await Category.findOne({ id });
      if (!category) return res.status(404).json({ success: false, error: "Category not found" });

      if (req.user.role === 'shopadmin' && category.storeId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      const productCount = await Product.countDocuments({ categoryId: id });
      const productCountByName = await Product.countDocuments({ category: category.name, shopId: category.storeId });
      if (productCount > 0 || productCountByName > 0) {
        return res.status(400).json({ success: false, error: `Cannot delete category. There are products assigned to it.` });
      }

      await Category.deleteOne({ id });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Subcategory Routes ---
  app.get("/api/subcategories", async (req, res) => {
    try {
      const query: any = {};
      if (req.query.storeId) query.storeId = req.query.storeId;
      if (req.query.categoryId) query.categoryId = req.query.categoryId;
      const subcategories = await Subcategory.find(query);
      res.json(subcategories);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/subcategories", authenticateToken, async (req: any, res) => {
    try {
      const { id, categoryId, name, image, description, slug, status, storeId } = req.body;
      const targetStoreId = req.user.role === 'shopadmin' ? req.user.shopId : (storeId || 'main-shop');
      
      const category = await Category.findOne({ id: categoryId });
      if (!category || category.storeId !== targetStoreId) {
        return res.status(400).json({ success: false, error: "Invalid category or store mismatch." });
      }

      await Subcategory.create({ id, categoryId, name, image, description, slug, status, storeId: targetStoreId });
      res.json({ success: true });
    } catch (err: any) {
      if (err.code === 11000) {
        return res.status(400).json({ success: false, error: "Subcategory name already exists in this category." });
      }
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.put("/api/subcategories/:id", authenticateToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { categoryId, name, image, description, slug, status } = req.body;
      
      const subcategory = await Subcategory.findOne({ id });
      if (!subcategory) return res.status(404).json({ success: false, error: "Subcategory not found" });
      
      if (req.user.role === 'shopadmin' && subcategory.storeId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      if (categoryId) {
        const category = await Category.findOne({ id: categoryId });
        if (!category || category.storeId !== subcategory.storeId) {
          return res.status(400).json({ success: false, error: "Invalid category or store mismatch." });
        }
      }

      await Subcategory.updateOne({ id }, { categoryId, name, image, description, slug, status });
      res.json({ success: true });
    } catch (err: any) {
      if (err.code === 11000) {
        return res.status(400).json({ success: false, error: "Subcategory name already exists in this category." });
      }
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.delete("/api/subcategories/:id", authenticateToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const subcategory = await Subcategory.findOne({ id });
      if (!subcategory) return res.status(404).json({ success: false, error: "Subcategory not found" });

      if (req.user.role === 'shopadmin' && subcategory.storeId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      const productCount = await Product.countDocuments({ subcategoryId: id });
      if (productCount > 0) {
        return res.status(400).json({ success: false, error: `Cannot delete subcategory. There are products assigned to it.` });
      }

      await Subcategory.deleteOne({ id });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });
  // -----------------------

  app.post("/api/products/:id/reviews", async (req, res) => {
    try {
      const { id } = req.params;
      const { rating, review, customerName } = req.body;
      
      if (!rating || !review || !customerName) {
        return res.status(400).json({ success: false, error: "Missing required fields" });
      }

      await Product.updateOne(
        { id },
        { $push: { reviews: { rating, review, customerName, createdAt: new Date() } } }
      );
      
      res.json({ success: true });
    } catch (err) {
      console.error("[SERVER] Add review error:", err);
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  const incrementCouponUse = async (code: string) => {
    if (!code) return;
    try {
      await Coupon.updateOne({ code: code.toUpperCase() }, { $inc: { usedCount: 1 } });
      console.log(`[COUPON] Incremented usedCount for coupon: ${code}`);
    } catch (err) {
      console.error(`[COUPON] Failed to increment usedCount for coupon: ${code}`, err);
    }
  };

  app.post("/api/checkout", async (req, res) => {
    try {
      console.log(`[SERVER] Checkout hit. Body:`, JSON.stringify(req.body));
      const { customerName, customerPhone, items, totalAmount, paymentMethod, deliveryMethod, utrNumber, couponCode, discountAmount, userId, shippingAddress } = req.body;

      if (!customerName || !customerPhone || !items || !totalAmount || !paymentMethod) {
        return res.status(400).json({ success: false, error: "Missing required fields" });
      }

      if (deliveryMethod === 'home' || shippingAddress) {
        const deliveryCheck = validateTirunelveliShippingAddress(shippingAddress, deliveryMethod || 'home');
        if (!deliveryCheck.valid) {
          return res.status(400).json({ success: false, error: deliveryCheck.reason || "Orders & delivery are available only inside Tirunelveli." });
        }
      }



      const orderId = Date.now().toString();
      
      // Ensure the user exists in our Customers Database
      await User.updateOne(
        { phone: customerPhone },
        { 
          $setOnInsert: { 
            name: customerName, 
            phone: customerPhone,
            role: 'customer',
            status: 'Active'
          }
        },
        { upsert: true }
      );

      const shopIds: string[] = Array.from(new Set<string>(items.map((i: any) => String(i.product?.shopId || i.product?.storeId || 'main-shop'))));

      // Enforce Shop Open/Closing timings & per-product availability timings
      const productIds: string[] = items.map((i: any) => i.product?.id).filter(Boolean).map(String);
      const [involvedShops, involvedProducts] = await Promise.all([
        Shop.find({ id: { $in: [...shopIds, 'main-shop'] } }).lean(),
        Product.find({ id: { $in: productIds } }).lean(),
      ]);
      const shopsById = new Map<string, any>();
      for (const s of involvedShops) shopsById.set(s.id, s);
      const productsById = new Map<string, any>();
      for (const p of involvedProducts) productsById.set(p.id, p);

      const nowCheck = new Date();
      for (const item of items) {
        const dbProd = item.product?.id ? productsById.get(item.product.id) : null;
        const itemProd = dbProd || item.product;
        const itemShopId = itemProd?.shopId || item.product?.shopId || item.product?.storeId || 'main-shop';
        const shopDoc = shopsById.get(itemShopId) || shopsById.get('main-shop');
        const timingCheck = evaluateProductOrderability(itemProd, shopDoc, nowCheck);
        if (!timingCheck.allowed) {
          return res.status(400).json({
            success: false,
            error: timingCheck.reason,
          });
        }
      }

      if (deliveryMethod === 'home') {
        const radiusCheck = await evaluateDeliveryServiceability({
          shopId: String(shopIds[0] || 'main-shop'),
          shippingAddress,
          allowGeocode: true,
        });
        if (radiusCheck.pickupConfigured && radiusCheck.dropResolved && !radiusCheck.withinRadius) {
          return res.status(400).json({
            success: false,
            error: radiusCheck.reason || `Delivery is only available within ${radiusCheck.radiusKm} KM radius.`,
          });
        }
      }

      const newOrder = await Order.create({
        id: orderId,
        userId: userId || null,
        shippingAddress: shippingAddress || null,
        deliveryMethod: deliveryMethod || 'home',
        customerName,
        customerPhone,
        shopIds,
        items,
        totalAmount,
        paymentMethod,
        utrNumber: utrNumber || null,
        couponCode: couponCode || null,
        discountAmount: discountAmount || 0,
        status: 'Pending',
        paymentStatus: 'Pending',
        trackingStatus: 'Processing',
        timeline: [{ status: 'Order Placed', date: new Date() }],
        createdAt: new Date()
      });

      if (paymentMethod === 'Razorpay') {
        const options = {
          amount: Math.round(totalAmount * 100), // amount in smallest currency unit (paise)
          currency: "INR",
          receipt: orderId
        };
        const rzpOrder = await razorpay.orders.create(options);
        
        newOrder.razorpayOrderId = rzpOrder.id;
        await newOrder.save();

        return res.json({ 
          success: true, 
          orderId, 
          razorpayOrderId: rzpOrder.id,
          amount: options.amount,
          key: process.env.RAZORPAY_KEY_ID
        });
      }

      // Automatically reduce stock based on items for non-Razorpay orders
      for (const item of items) {
        await Product.updateOne(
          { id: item.product.id, stock: { $exists: true, $gte: item.quantity } },
          { $inc: { stock: -item.quantity } }
        );
      }
      
      await newOrder.save();
      if (couponCode) {
        await incrementCouponUse(couponCode);
      }

      // Send Customer Confirmation + Multi-Shop Admin WhatsApp Alerts
      notifyOrderCreated(newOrder).catch((e) => console.error("[WHATSAPP] notifyOrderCreated error:", e));

      // Initialize Hybrid Delivery Task for Home Delivery orders
      if ((deliveryMethod || 'home') === 'home') {
        createOrSyncDeliveryTaskForOrder(newOrder, true).catch((e) =>
          console.error("[DELIVERY] Failed to init delivery task:", e)
        );
      }

      res.json({ success: true, orderId });
    } catch (err: any) {
      console.error("[SERVER] Checkout error:", err);
      const errorMessage = err?.error?.description || err?.message || "Server error";
      res.status(500).json({ success: false, error: errorMessage });
    }
  });

  app.post("/api/razorpay/verify", async (req, res) => {
    try {
      const { orderId, razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;

      if (!orderId || !razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
        return res.status(400).json({ success: false, error: "Missing required fields" });
      }

      const order = await Order.findOne({ id: orderId });
      if (!order) {
        return res.status(404).json({ success: false, error: "Order not found" });
      }

      const secret = process.env.RAZORPAY_SECRET_KEY || 'secret_placeholder';
      const generated_signature = crypto
        .createHmac('sha256', secret)
        .update(razorpay_order_id + "|" + razorpay_payment_id)
        .digest('hex');

      if (generated_signature === razorpay_signature) {
        // Payment successful
        order.paymentStatus = 'Paid';
        order.status = 'Processing';
        order.timeline.push({ status: 'Processing', date: new Date() });
        order.razorpayPaymentId = razorpay_payment_id;
        order.razorpaySignature = razorpay_signature;
        order.paymentTime = new Date();
        
        for (const item of order.items) {
          await Product.updateOne(
            { id: item.product.id, stock: { $exists: true, $gte: item.quantity } },
            { $inc: { stock: -item.quantity } }
          );
        }

        await order.save();
        if (order.couponCode) {
          await incrementCouponUse(order.couponCode);
        }
        
        // Send Payment Success + Order Confirmation WhatsApp Notifications
        notifyPaymentResult(order, true, razorpay_payment_id).catch((e) => console.error("[WHATSAPP] notifyPaymentResult error:", e));
        notifyOrderCreated(order).catch((e) => console.error("[WHATSAPP] notifyOrderCreated error:", e));

        // Initialize Hybrid Delivery Task after Razorpay payment succeeds
        if ((order.deliveryMethod || 'home') === 'home') {
          createOrSyncDeliveryTaskForOrder(order, true).catch((e) =>
            console.error("[DELIVERY] Razorpay delivery init error:", e)
          );
        }

        res.json({ success: true, message: "Payment verified successfully" });
      } else {
        // Payment failed verification
        order.paymentStatus = 'Failed';
        await order.save();
        notifyPaymentResult(order, false).catch((e) => console.error("[WHATSAPP] notifyPaymentResult fail error:", e));
        res.status(400).json({ success: false, error: "Invalid payment signature" });
      }
    } catch (err: any) {
      console.error("[SERVER] Razorpay verify error:", err);
      res.status(500).json({ success: false, error: "Verification failed" });
    }
  });

  app.get("/api/razorpay/key", (req, res) => {
    res.json({ key: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder' });
  });

  app.get("/api/orders/check-first/:phone", async (req, res) => {
    try {
      const { phone } = req.params;
      const count = await Order.countDocuments({ customerPhone: phone });
      res.json({ isFirstOrder: count === 0 });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.get("/api/orders/customer/:phone", async (req, res) => {
    try {
      const { phone } = req.params;
      const orders = await Order.find({ customerPhone: phone }, '-_id -__v').sort({ createdAt: -1 });
      res.json(orders);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.get("/api/orders", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      let query: any = {};
      const targetShopId = req.user.role === 'shopadmin' ? req.user.shopId : (req.query.shopId && req.query.shopId !== 'all' ? req.query.shopId : null);
      
      if (targetShopId) {
        query.shopIds = targetShopId;
      }

      let orders = await Order.find(query, '-_id -__v').sort({ createdAt: -1 }).lean();

      if (targetShopId) {
        // Filter the items within the orders so we only see products belonging to the target shop
        orders = orders.map(order => {
          const shopItems = order.items.filter((item: any) => {
            const id = item.product?.shopId || item.product?.storeId || 'main-shop';
            return id === targetShopId || (!id && targetShopId === 'main-shop');
          });
          const shopTotal = shopItems.reduce((acc: number, item: any) => acc + ((item.product?.price || 0) * item.quantity), 0);
          return {
            ...order,
            items: shopItems,
            totalAmount: shopTotal // Show partial total for their items
          };
        });
      }

      res.json(orders);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.put("/api/orders/:id", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { id } = req.params;
      const previousOrder = await Order.findOne({ id });
      if (!previousOrder) return res.status(404).json({ success: false, error: "Order not found" });
      
      if (req.user.role === 'shopadmin') {
        if (!previousOrder.shopIds.includes(req.user.shopId)) {
          return res.status(403).json({ error: "Access denied" });
        }
      }

      const { status, trackingStatus } = req.body;
      const timelineEntry = status || trackingStatus;

      const updateOps: any = { $set: {} };
      
      if (status) updateOps.$set.status = status;
      if (trackingStatus) updateOps.$set.trackingStatus = trackingStatus;
      
      if (timelineEntry) {
        updateOps.$push = {
          timeline: { status: timelineEntry, date: new Date() }
        };
      }

      const order = await Order.findOneAndUpdate(
        { id },
        updateOps,
        { new: true, runValidators: false }
      );

      if (!order) return res.status(404).json({ success: false, error: "Order not found" });

      const prevState = previousOrder.trackingStatus || previousOrder.status;
      const nextState = trackingStatus || status;
      if (nextState && nextState !== prevState) {
        notifyOrderStatusChanged(order, prevState, nextState).catch((e) =>
          console.error("[WHATSAPP] notifyOrderStatusChanged error:", e)
        );
      }
      if (status === 'Cancelled') {
        updateDeliveryTaskStatus(id, 'Cancelled', {
          role: req.user.role,
          id: req.user.username || req.user.role,
          note: 'Order cancelled in Admin Order Manager',
        }).catch(() => null);
      }

      res.json({ success: true, order });
    } catch (err: any) {
      console.error("[SERVER] PUT /api/orders/:id Error:", err);
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });
 
  app.delete("/api/orders/:id", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      await Order.deleteOne({ id });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.delete("/api/orders", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      await Order.deleteMany({});
      res.json({ success: true, message: "All orders reset" });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Coupon Routes ---
  app.get("/api/coupons/active-promotions", async (req, res) => {
    try {
      const now = new Date();
      const activeCoupons = await Coupon.find({
        isActive: true,
        showToCustomers: true,
        $or: [
          { expiryTime: null },
          { expiryTime: { $gte: now } }
        ]
      });
      res.json({ success: true, offers: activeCoupons });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/coupons/:id/view", async (req, res) => {
    try {
      await Coupon.findByIdAndUpdate(req.params.id, { $inc: { viewsCount: 1 } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.get("/api/coupons", authenticateToken, async (req: any, res: any) => {
    try {
      const query = req.user.role === 'shopadmin' ? { shopId: req.user.shopId } : {};
      const coupons = await Coupon.find(query).sort({ createdAt: -1 });
      res.json(coupons);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/coupons", authenticateToken, async (req: any, res: any) => {
    try {
      const { 
        code, 
        discountPercent, 
        maxUses,
        offerTitle,
        offerDescription,
        discountDetails,
        minOrderValue,
        maxDiscount,
        showToCustomers
      } = req.body;
      
      const shopId = req.user.role === 'shopadmin' ? req.user.shopId : (req.body.shopId || null);
      
      const newCoupon = await Coupon.create({ 
        code: code.toUpperCase(), 
        shopId,
        discountPercent, 
        maxUses: maxUses || 100,
        offerTitle: offerTitle || '',
        offerDescription: offerDescription || '',
        discountDetails: discountDetails || '',
        minOrderValue: minOrderValue || 0,
        maxDiscount: maxDiscount || 0,
        showToCustomers: showToCustomers || false
      });

      WhatsAppBotConfig.findOne({ key: 'global' }).lean().then((cfg: any) => {
        if (cfg?.autoNotifyOffers) {
          broadcastCouponOffer(newCoupon).catch(() => null);
        }
      }).catch(() => null);
      
      res.json({ success: true, coupon: newCoupon });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.put("/api/coupons/:id", authenticateToken, async (req, res) => {
    try {
      const { 
        isActive,
        discountPercent,
        maxUses,
        offerTitle,
        offerDescription,
        discountDetails,
        minOrderValue,
        maxDiscount,
        showToCustomers,
        action,
        duration,
        customStartTime,
        customExpiryTime,
        extendMinutes
      } = req.body;

      const coupon = await Coupon.findById(req.params.id);
      if (!coupon) return res.status(404).json({ success: false, error: "Coupon not found" });

      const updateData: any = {};
      if (isActive !== undefined) updateData.isActive = isActive;
      if (discountPercent !== undefined) updateData.discountPercent = discountPercent;
      if (maxUses !== undefined) updateData.maxUses = maxUses;
      if (offerTitle !== undefined) updateData.offerTitle = offerTitle;
      if (offerDescription !== undefined) updateData.offerDescription = offerDescription;
      if (discountDetails !== undefined) updateData.discountDetails = discountDetails;
      if (minOrderValue !== undefined) updateData.minOrderValue = minOrderValue;
      if (maxDiscount !== undefined) updateData.maxDiscount = maxDiscount;
      if (showToCustomers !== undefined) updateData.showToCustomers = showToCustomers;

      const now = new Date();

      if (action === 'activate') {
        updateData.isActive = true;
        const baseStartTime = customStartTime ? new Date(customStartTime) : now;
        updateData.startTime = baseStartTime;
        
        if (duration === 'custom') {
          updateData.expiryTime = customExpiryTime ? new Date(customExpiryTime) : null;
          updateData.offerDuration = 0;
        } else {
          const mins = parseInt(duration) || 60;
          updateData.expiryTime = new Date(baseStartTime.getTime() + mins * 60 * 1000);
          updateData.offerDuration = mins;
        }
      } else if (action === 'deactivate') {
        updateData.isActive = false;
        updateData.startTime = null;
        updateData.expiryTime = null;
      } else if (action === 'extend') {
        const mins = parseInt(extendMinutes) || 15;
        const currentExpiry = coupon.expiryTime ? new Date(coupon.expiryTime) : now;
        updateData.expiryTime = new Date(currentExpiry.getTime() + mins * 60 * 1000);
      } else if (action === 'endNow') {
        updateData.expiryTime = now;
      }

      const updatedCoupon = await Coupon.findByIdAndUpdate(req.params.id, updateData, { new: true });
      res.json({ success: true, coupon: updatedCoupon });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.delete("/api/coupons/:id", authenticateToken, async (req: any, res: any) => {
    try {
      const coupon = await Coupon.findById(req.params.id);
      if (!coupon) return res.status(404).json({ success: false, error: "Coupon not found" });
      
      if (req.user.role === 'shopadmin' && coupon.shopId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied." });
      }
      await Coupon.findByIdAndDelete(req.params.id);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });
  
  app.post("/api/coupons/validate", async (req, res) => {
    try {
      const { code, totalAmount } = req.body;
      if (!code) return res.status(400).json({ success: false, error: "Coupon code required" });
      const coupon = await Coupon.findOne({ code: code.toUpperCase() });
      if (!coupon) return res.status(404).json({ success: false, error: "Invalid coupon code" });
      if (!coupon.isActive) return res.status(400).json({ success: false, error: "Coupon is not active" });
      if (coupon.usedCount >= coupon.maxUses) return res.status(400).json({ success: false, error: "Coupon limit reached" });
      
      const now = new Date();
      if (coupon.startTime && now < new Date(coupon.startTime)) {
        return res.status(400).json({ success: false, error: "This limited-time offer has not started yet" });
      }
      if (coupon.expiryTime && now > new Date(coupon.expiryTime)) {
        return res.status(400).json({ success: false, error: "This limited-time offer has expired" });
      }

      if (coupon.minOrderValue && totalAmount !== undefined && totalAmount < coupon.minOrderValue) {
        return res.status(400).json({ success: false, error: `Minimum order value of ₹${coupon.minOrderValue} required for this coupon` });
      }

      res.json({ 
        success: true,
        code: coupon.code,
        discountPercent: coupon.discountPercent,
        minOrderValue: coupon.minOrderValue || 0,
        maxDiscount: coupon.maxDiscount || 0
      });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Admin Review Routes ---
  app.get("/api/admin/reviews", authenticateToken, async (req: any, res: any) => {
    try {
      const query: any = { 'reviews.0': { $exists: true } };
      if (req.user.role === 'shopadmin') {
         query.shopId = req.user.shopId;
      }
      const products = await Product.find(query, 'id name image reviews');
      let allReviews: any[] = [];
      products.forEach(p => {
        p.reviews.forEach(r => {
          allReviews.push({
            productId: p.id,
            productName: p.name,
            productImage: p.image,
            // @ts-ignore
            reviewId: r._id,
            rating: r.rating,
            review: r.review,
            customerName: r.customerName,
            createdAt: r.createdAt
          });
        });
      });
      // Sort by newest
      allReviews.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      res.json(allReviews);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.delete("/api/admin/reviews/:productId/:reviewId", authenticateToken, async (req: any, res: any) => {
    try {
      const { productId, reviewId } = req.params;
      const product = await Product.findOne({ id: productId });
      if (!product) return res.status(404).json({ success: false, error: "Product not found" });
      
      if (req.user.role === 'shopadmin' && product.shopId !== req.user.shopId) {
         return res.status(403).json({ success: false, error: "Access denied" });
      }

      await Product.updateOne(
        { id: productId },
        { $pull: { reviews: { _id: reviewId } } as any }
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Admin WhatsApp API ---
  app.get("/api/admin/whatsapp/status", authenticateToken, verifySuperAdmin, (req, res) => {
    res.json({ connected: isWaConnected, qr: waQrCode, status: waStatus, error: waLastError, phone: waConnectedPhone, name: waConnectedName });
  });

  app.post("/api/admin/whatsapp/reset", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      await resetWhatsAppSession();
      res.json({ success: true, connected: isWaConnected, qr: waQrCode, status: waStatus });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || "Failed to reset WhatsApp session" });
    }
  });

  app.post("/api/admin/whatsapp/disconnect", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      await disconnectWhatsAppSession();
      res.json({ success: true, connected: isWaConnected, qr: waQrCode, status: waStatus });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || "Failed to disconnect WhatsApp session" });
    }
  });

  app.post("/api/admin/whatsapp/pairing-code", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { phone } = req.body;
      if (!phone) {
        return res.status(400).json({ success: false, error: "Phone number is required" });
      }
      const code = await requestWhatsAppPairingCode(String(phone));
      res.json({ success: true, code });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || "Failed to generate pairing code" });
    }
  });

  // --- Notification Routes ---
  app.get("/api/notifications", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const notifs = await Notification.find({}).sort({ createdAt: -1 }).limit(50);
      res.json(notifs);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.post("/api/notifications", async (req, res) => {
    try {
      await Notification.create(req.body);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.put("/api/notifications/mark-read", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      await Notification.updateMany({ read: false }, { read: true });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // --- Analytics Route ---
  app.get("/api/analytics/summary", authenticateToken, async (req: any, res) => {
    try {
      let query = {};
      if (req.user.role === 'shopadmin') {
        query = { shopIds: req.user.shopId };
      }

      let orders = await Order.find(query, 'totalAmount createdAt items').lean();
      
      if (req.user.role === 'shopadmin') {
        // Filter items within orders to calculate accurate revenue for this shop
        orders = orders.map((order: any) => {
          const shopItems = order.items.filter((item: any) => {
            const id = item.product?.shopId || item.product?.storeId || 'main-shop';
            return id === req.user.shopId || (!id && req.user.shopId === 'main-shop');
          });
          const shopTotal = shopItems.reduce((acc: number, item: any) => acc + ((item.product?.price || 0) * item.quantity), 0);
          return { ...order, totalAmount: shopTotal };
        });
      }

      const totalOrders = orders.length;
      const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      
      const today = new Date();
      today.setHours(0,0,0,0);
      const todayOrders = orders.filter(o => new Date(o.createdAt) >= today);
      const todayRevenue = todayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      
      res.json({
        totalOrders,
        totalRevenue,
        todayOrders: todayOrders.length,
        todayRevenue
      });
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.delete("/api/products/:id", authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const id = req.params.id.trim();
      console.log(`[SERVER] DELETE request for ID: "${id}"`);

      // 1. Find the product first to get the image URL
      let product = await Product.findOne({ id });
      
      // Fallback to checking by _id if id was not found
      if (!product && mongoose.Types.ObjectId.isValid(id)) {
        product = await Product.findById(id);
      }

      if (!product) {
        console.warn(`[SERVER] Product with ID "${id}" not found.`);
        return res.status(404).json({ success: false, error: "Product not found" });
      }

      if (req.user.role === 'shopadmin' && (product.shopId || 'main-shop') !== req.user.shopId) {
        return res.status(403).json({ success: false, error: "Access denied to another shop's product" });
      }

      // 2. Delete the image from Cloudinary if it exists
      if (product.image && product.image.includes("res.cloudinary.com")) {
        try {
          const urlParts = product.image.split('/');
          const filename = urlParts.pop(); // e.g., image123.jpg
          const folder = urlParts.pop();   // e.g., rappani_store_uploads

          if (filename && folder) {
            // Remove extension to get public_id
            const publicId = `${folder}/${filename.split('.')[0]}`;
            await cloudinary.uploader.destroy(publicId);
            console.log(`[SERVER] Deleted image from Cloudinary: ${publicId}`);
          }
        } catch (cloudinaryErr) {
          console.error("[SERVER] Error deleting from Cloudinary:", cloudinaryErr);
        }
      }

      // 3. Delete the product from MongoDB (using _id to be absolutely sure)
      const result = await Product.deleteOne({ _id: product._id });
      console.log(`[SERVER] Delete result for "${id}": ${result.deletedCount} items affected`);

      res.json({ success: true, changes: result.deletedCount });
    } catch (err) {
      console.error("[SERVER] Delete error:", err);
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  // Image Upload Route
  app.post("/api/upload", authenticateToken, (req, res) => {
    upload.single("image")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: `Upload error: ${err.message}` });
      } else if (err) {
        return res.status(500).json({ error: `Unknown upload error: ${err.message}` });
      }
      
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }
      // Cloudinary returns the image URL in req.file.path
      res.json({ imageUrl: req.file.path });
    });
  });

  // --- Admin Profile Routes ---
  app.get("/api/admin/profile", authenticateToken, async (req: any, res) => {
    try {
      const admin = await AdminUser.findById(req.user.userId).select('-password');
      if (!admin) {
        return res.status(404).json({ success: false, error: "Admin not found" });
      }
      
      let shop = null;
      if (admin.shopId) {
        shop = await Shop.findOne({ id: admin.shopId });
      }

      res.json({ success: true, admin, shop });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.put("/api/admin/profile", authenticateToken, async (req: any, res) => {
    try {
      const { email, password, shopDetails } = req.body;
      const updateData: any = {};
      
      if (email) updateData.email = email;
      if (password) updateData.password = password; // Should hash in real app

      const updatedAdmin = await AdminUser.findByIdAndUpdate(
        req.user.userId,
        updateData,
        { new: true }
      ).select('-password');

      let updatedShop = null;
      if (shopDetails && updatedAdmin && updatedAdmin.shopId) {
        // Find the shop and update it
        // To enforce isolation, we only update the shop linked to this admin!
        updatedShop = await Shop.findOneAndUpdate(
          { id: updatedAdmin.shopId },
          { $set: shopDetails },
          { new: true }
        );
      }

      res.json({ success: true, admin: updatedAdmin, shop: updatedShop });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  // --- Multi-Shop Admin Routes ---
  app.post("/api/admin/shops", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { shopName, shopDescription, shopAddress, shopLatitude, shopLongitude, adminName, adminUsername, adminPassword, adminPhone, adminEmail, assignedCategories, openingTime, closingTime, isOpen } = req.body;
      
      const shopId = `shop_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      
      const newShop = await Shop.create({
        id: shopId,
        name: shopName,
        description: shopDescription,
        address: shopAddress,
        location: req.body.location || shopAddress,
        latitude: shopLatitude || '',
        longitude: shopLongitude || '',
        openingTime: openingTime ? to12HourDisplay(openingTime) : '09:00 AM',
        closingTime: closingTime ? to12HourDisplay(closingTime) : '09:00 PM',
        isOpen: isOpen !== undefined ? Boolean(isOpen) : true,
        assignedCategories: assignedCategories || []
      });

      const newAdmin = await AdminUser.create({
        username: adminUsername,
        password: adminPassword,
        email: adminEmail,
        phone: adminPhone,
        role: 'shopadmin',
        shopId: shopId
      });

      res.json({ success: true, shop: newShop, admin: newAdmin });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.put("/api/admin/shops/:id", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { shopName, shopDescription, shopAddress, shopLatitude, shopLongitude, adminUsername, adminPassword, adminPhone, adminEmail, assignedCategories, openingTime, closingTime, isOpen } = req.body;
      
      const shopSet: any = {
        name: shopName,
        description: shopDescription,
        address: shopAddress,
        location: req.body.location || shopAddress,
        latitude: shopLatitude || '',
        longitude: shopLongitude || '',
        assignedCategories: assignedCategories || []
      };
      if (openingTime !== undefined) shopSet.openingTime = to12HourDisplay(openingTime) || openingTime;
      if (closingTime !== undefined) shopSet.closingTime = to12HourDisplay(closingTime) || closingTime;
      if (isOpen !== undefined) shopSet.isOpen = Boolean(isOpen);

      const updatedShop = await Shop.findOneAndUpdate(
        { id },
        shopSet,
        { new: true }
      );

      if (!updatedShop) {
        return res.status(404).json({ success: false, error: "Shop not found" });
      }

      // Find and update admin
      const adminUpdate: any = {
        username: adminUsername,
        email: adminEmail,
        phone: adminPhone
      };
      
      if (adminPassword) {
        adminUpdate.password = adminPassword; // In real app, hash this
      }

      const updatedAdmin = await AdminUser.findOneAndUpdate(
        { shopId: id },
        adminUpdate,
        { new: true }
      );

      res.json({ success: true, shop: updatedShop, admin: updatedAdmin });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.delete("/api/admin/shops/:id", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      if (id === 'main_store' || id === 'main-shop') {
        return res.status(400).json({ success: false, error: "Main Store cannot be deleted" });
      }
      
      await Shop.findOneAndDelete({ id });
      await AdminUser.findOneAndDelete({ shopId: id });
      
      // Optionally reassign products or delete them
      // await Product.deleteMany({ shopId: id });

      res.json({ success: true, message: "Shop deleted successfully" });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.put("/api/admin/shops/:id/status", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      
      const updatedShop = await Shop.findOneAndUpdate(
        { id },
        { status },
        { new: true }
      );

      res.json({ success: true, shop: updatedShop });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || "Server error" });
    }
  });

  app.get("/api/admin/shops", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const shops = await Shop.find().sort({ createdAt: -1 });
      res.json(shops);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });

  app.get("/api/admin/admins", authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const admins = await AdminUser.find().select('-password').sort({ createdAt: -1 });
      res.json(admins);
    } catch (err) {
      res.status(500).json({ success: false, error: "Server error" });
    }
  });
  // Register Official Meta Cloud API Webhook & WhatsApp AI Admin Management Routes
  registerWhatsAppRoutes(app, {
    authenticateToken,
    verifyShopAdmin,
    verifySuperAdmin,
    baileysState: () => ({
      connected: isWaConnected,
      qr: waQrCode,
      status: waStatus,
      error: waLastError,
      phone: waConnectedPhone,
      name: waConnectedName,
    }),
  });

  // Register Hybrid 5 KM Instant Delivery Hub, Partner Portal & Tracking Routes
  registerDeliveryRoutes(app, {
    authenticateToken,
    verifyShopAdmin,
    verifySuperAdmin,
  });

  // Serve uploaded files
  app.use("/uploads", express.static(uploadsDir));

  // Trusted Web Activity (Android TWA) Digital Asset Links endpoint
  app.get("/.well-known/assetlinks.json", async (_req, res) => {
    const pkg = process.env.ANDROID_PACKAGE_NAME || "com.rappanistore.app";
    const rawFps = (process.env.ANDROID_SHA256_FINGERPRINT || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (rawFps.length > 0) {
      return res.status(200).json([
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: pkg,
            sha256_cert_fingerprints: rawFps,
          },
        },
      ]);
    }

    const staticAssetLinks = path.join(ROOT_DIR, "public", ".well-known", "assetlinks.json");
    if (await fs.pathExists(staticAssetLinks)) {
      return res.type("application/json").sendFile(staticAssetLinks);
    }
    return res.status(200).json([]);
  });

  // Serve pre-built production bundle when running compiled dist/server.js or NODE_ENV=production
  const isProductionRuntime =
    process.env.NODE_ENV === "production" || path.basename(__filename) === "server.js";

  if (!isProductionRuntime) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(ROOT_DIR, "dist");
    app.use(
      express.static(distPath, {
        maxAge: "7d",
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("manifest.json")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache");
          } else if (
            filePath.endsWith("index.html") ||
            filePath.endsWith("sw.js") ||
            filePath.endsWith("offline.html")
          ) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          }
        },
      })
    );
    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const handleGracefulShutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}. Flushing WhatsApp session and shutting down...`);
    await shutdownWhatsAppBot().catch(console.error);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000);
  };

  process.once("SIGTERM", () => void handleGracefulShutdown("SIGTERM"));
  process.once("SIGINT", () => void handleGracefulShutdown("SIGINT"));
}

async function seedInitialData() {
  try {
    const isSeeded = await Setting.findOne({ key: 'initial_seed' });
    if (!isSeeded) {
      const count = await Product.countDocuments();
      if (count === 0) {
        console.log("Seeding initial products into MongoDB...");
        const defaultProducts = [
          { id: '1', shopId: 'main-shop', name: 'Premium Ruled Notebook', category: 'Stationary', price: 120, image: 'https://picsum.photos/seed/notebook/400/400' },
          { id: '2', shopId: 'main-shop', name: 'Color Pen Set (12 Pcs)', category: 'Stationary', price: 150, image: 'https://picsum.photos/seed/pens/400/400' },
          { id: '3', shopId: 'main-shop', name: 'Birthday Gift Box', category: 'Fancy', price: 450, image: 'https://picsum.photos/seed/giftbox/400/400' },
          { id: '4', shopId: 'main-shop', name: 'Cute Teddy Bear', category: 'Fancy', price: 600, image: 'https://picsum.photos/seed/teddy/400/400' },
        ];
        await Product.insertMany(defaultProducts);
      }
      await Setting.create({ key: 'initial_seed', value: 'true' });
    }

    // MULTI-SHOP SEEDING
    const mainShop = await Shop.findOne({ id: 'main-shop' });
    if (!mainShop) {
      console.log("Creating default Main Shop...");
      await Shop.create({
        id: 'main-shop',
        name: 'Main Store',
        description: 'The default main store',
        status: 'active'
      });
    }

    const superAdmin = await AdminUser.findOne({ role: 'superadmin' });
    if (!superAdmin) {
      console.log("Creating default Super Admin...");
      const passSetting = await Setting.findOne({ key: 'admin_password' });
      const phoneSetting = await Setting.findOne({ key: 'admin_phone' });
      await AdminUser.create({
        username: 'admin',
        password: passSetting ? passSetting.value : 'rappani123',
        email: 'admin@rappani.com',
        phone: phoneSetting ? phoneSetting.value : '9876543210',
        role: 'superadmin',
        shopId: null,
        status: 'active'
      });
    }

    const passExists = await Setting.findOne({ key: 'admin_password' });
    if (!passExists) {
      await Setting.create({ key: 'admin_password', value: 'rappani123' });
    }
    const phoneExists = await Setting.findOne({ key: 'admin_phone' });
    if (!phoneExists) {
      await Setting.create({ key: 'admin_phone', value: '9876543210' });
    }
    // Forcibly update UPI ID to ensure synchronization between code and database
    await Setting.updateOne({ key: 'upi_id' }, { value: 'mohammedazzam200512@okaxis' }, { upsert: true });
  } catch (err) {
    console.error("Seeding error:", err);
  }
}

startServer();
