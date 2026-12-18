import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Compass,
  DoorOpen,
  Eye,
  Footprints,
  Grid,
  Lightbulb,
  MapPin,
  Moon,
  ShoppingBag,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { CartItem, Product } from '../../App';
import { buildStoreScene, InteractiveTarget, SceneSwitchState, StoreSceneHandles } from './buildStoreScene';
import {
  DepartmentDef,
  groupProductsByDepartment,
  ROOM_BOUNDS,
  STORE_DEPARTMENTS,
} from './departmentConfig';
import { ProductModal3D } from './ProductModal3D';

export type CameraViewMode = 'overview' | 'explore';

interface Storefront3DExperienceProps {
  products: Product[];
  apiCategories: any[];
  publicShops: any[];
  cart: CartItem[];
  requestedModeSignal: { mode: CameraViewMode; deptId?: string | null; nonce: number };
  getOptimizedImageUrl: (url: string, width?: number) => string;
  getProductOrderability: (product: Product) => { allowed: boolean; reason: string };
  onAddQuantityToCart: (product: Product, qty: number) => boolean;
  onOpenFullProductDetails: (product: Product) => void;
  onOpenBagDrawer: () => void;
  onSwitchTo2DStore: (categoryOrShop?: string) => void;
}

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export const Storefront3DExperience: React.FC<Storefront3DExperienceProps> = ({
  products,
  apiCategories,
  publicShops,
  cart,
  requestedModeSignal,
  getOptimizedImageUrl,
  getProductOrderability,
  onAddQuantityToCart,
  onOpenFullProductDetails,
  onOpenBagDrawer,
  onSwitchTo2DStore,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglSupported] = useState(() => detectWebGLSupport());
  const [useAccessible2DFallback, setUseAccessible2DFallback] = useState(() => !detectWebGLSupport());
  const [sceneReady, setSceneReady] = useState(false);

  const [viewMode, setViewMode] = useState<CameraViewMode>('overview');
  const [activeDeptId, setActiveDeptId] = useState<string | null>(null);
  const [selectedProduct3D, setSelectedProduct3D] = useState<Product | null>(null);
  const [hoveredInfo, setHoveredInfo] = useState<{
    x: number;
    y: number;
    label: string;
    sublabel: string;
  } | null>(null);

  const [switches, setSwitches] = useState<SceneSwitchState>({
    interiorLights: true,
    exteriorLights: true,
    displayLights: true,
    doorOpen: true,
    isNight: false,
  });

  // Live player state for minimap rendering (throttled state updates)
  const [playerMini, setPlayerMini] = useState<{ x: number; z: number; yaw: number }>({
    x: 0,
    z: 4.5,
    yaw: 0,
  });

  const groupedProducts = useMemo(
    () => groupProductsByDepartment(products, apiCategories),
    [products, apiCategories]
  );

  const isLowEndDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as any).deviceMemory || 4;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    return isMobile && (cores <= 4 || mem <= 3);
  }, []);

  // Mutable refs read cleanly inside Three.js animation loop
  const switchesRef = useRef(switches);
  useEffect(() => {
    switchesRef.current = switches;
  }, [switches]);

  const viewModeRef = useRef<CameraViewMode>(viewMode);
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const cameraCtrlRef = useRef({
    // Isometric orbit coordinates
    orbitTheta: 0.62,
    orbitPhi: 0.72,
    orbitDist: 28,
    orbitTarget: new THREE.Vector3(0, 0.8, -0.5),
    // Smooth interpolation target vs active camera pose
    fpPos: new THREE.Vector3(0, ROOM_BOUNDS.eyeHeight, 5.2),
    fpYaw: 0, // 0 faces North (-Z)
    fpPitch: -0.06,
    transitionActive: false,
    transitionEndPos: new THREE.Vector3(16, 17.5, 21),
    transitionEndLook: new THREE.Vector3(0, 0.8, -0.5),
    currentLook: new THREE.Vector3(0, 0.8, -0.5),
  });

  const keysPressedRef = useRef<Set<string>>(new Set());
  const dpadStateRef = useRef({ forward: false, back: false, left: false, right: false });

  const enterOverview = () => {
    setViewMode('overview');
    setActiveDeptId(null);
    const ctrl = cameraCtrlRef.current;
    ctrl.orbitTheta = 0.62;
    ctrl.orbitPhi = 0.74;
    ctrl.orbitDist = 28;
    ctrl.orbitTarget.set(0, 0.8, -0.5);
    ctrl.transitionActive = true;
  };

  const enterExploreFree = () => {
    setSwitches((prev) => ({ ...prev, doorOpen: true }));
    setViewMode('explore');
    setActiveDeptId(null);
    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(0, ROOM_BOUNDS.eyeHeight, 5.2);
    ctrl.fpYaw = 0;
    ctrl.fpPitch = -0.06;
    ctrl.transitionActive = true;
  };

  const enterDepartment = (deptId: string) => {
    const dept = STORE_DEPARTMENTS.find((d) => d.id === deptId);
    if (!dept) return;
    setActiveDeptId(dept.id);
    setViewMode('explore');
    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(dept.viewPos[0], dept.viewPos[1], dept.viewPos[2]);
    // Compute yaw & pitch looking directly at department shelving target
    const dx = dept.lookAt[0] - dept.viewPos[0];
    const dy = dept.lookAt[1] - dept.viewPos[1];
    const dz = dept.lookAt[2] - dept.viewPos[2];
    const horiz = Math.hypot(dx, dz) || 1;
    ctrl.fpYaw = Math.atan2(-dx, -dz);
    ctrl.fpPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.6, 0.5);
    ctrl.transitionActive = true;
  };

  // Respond cleanly to Top Nav bar triggers from App.tsx
  useEffect(() => {
    if (requestedModeSignal.nonce === 0) return;
    if (requestedModeSignal.deptId) {
      enterDepartment(requestedModeSignal.deptId);
    } else if (requestedModeSignal.mode === 'explore') {
      enterExploreFree();
    } else {
      enterOverview();
    }
  }, [requestedModeSignal.nonce]);

  // ---------- MAIN THREE.JS RENDERER & INTERACTION LOOP ----------
  useEffect(() => {
    if (useAccessible2DFallback || !webglSupported || !containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight - 72;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EFE6D5');
    scene.fog = new THREE.FogExp2('#EFE6D5', 0.008);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.15, 140);
    camera.position.set(16, 17.5, 21);
    camera.lookAt(0, 0.8, -0.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowEndDevice,
      powerPreference: isLowEndDevice ? 'low-power' : 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLowEndDevice ? 1.25 : 1.75));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isLowEndDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const storeHandles: StoreSceneHandles = buildStoreScene(
      scene,
      groupedProducts,
      getOptimizedImageUrl,
      isLowEndDevice
    );

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const interactiveObjects = storeHandles.interactiveTargets.map((t) => t.mesh);

    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPointerPos = { x: 0, y: 0 };
    let lastPinchDist = 0;

    const pickTargetAt = (clientX: number, clientY: number): InteractiveTarget | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveObjects, false);
      if (hits.length === 0) return null;
      const hitMesh = hits[0].object;
      return storeHandles.interactiveTargets.find((t) => t.mesh === hitMesh) || null;
    };

    const handleTargetActivation = (target: InteractiveTarget) => {
      if (target.kind === 'product' && target.product) {
        setSelectedProduct3D(target.product);
      } else if (target.kind === 'department') {
        enterDepartment(target.departmentId);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointerPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const dx = e.clientX - lastPointerPos.x;
      const dy = e.clientY - lastPointerPos.y;
      lastPointerPos = { x: e.clientX, y: e.clientY };

      if (isDragging) {
        const ctrl = cameraCtrlRef.current;
        if (viewModeRef.current === 'overview') {
          ctrl.orbitTheta -= dx * 0.0065;
          ctrl.orbitPhi = THREE.MathUtils.clamp(ctrl.orbitPhi - dy * 0.0055, 0.35, 1.32);
        } else {
          ctrl.transitionActive = false;
          ctrl.fpYaw -= dx * 0.0045;
          ctrl.fpPitch = THREE.MathUtils.clamp(ctrl.fpPitch - dy * 0.0038, -0.75, 0.65);
        }
        setHoveredInfo(null);
        return;
      }

      // Desktop hover raycast feedback
      const target = pickTargetAt(e.clientX, e.clientY);
      storeHandles.setHoveredTarget(target);
      if (target) {
        renderer.domElement.style.cursor = 'pointer';
        if (target.kind === 'product' && target.product) {
          setHoveredInfo({
            x: e.clientX,
            y: e.clientY,
            label: target.product.name,
            sublabel: `₹${target.product.price} • Click to Inspect`,
          });
        } else {
          const dept = STORE_DEPARTMENTS.find((d) => d.id === target.departmentId);
          setHoveredInfo({
            x: e.clientX,
            y: e.clientY,
            label: dept?.name || target.departmentId,
            sublabel: 'Click to Enter Department',
          });
        }
      } else {
        renderer.domElement.style.cursor = isDragging ? 'grabbing' : 'grab';
        setHoveredInfo(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      isDragging = false;
      if (moved < 8) {
        const target = pickTargetAt(e.clientX, e.clientY);
        if (target) handleTargetActivation(target);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctrl = cameraCtrlRef.current;
      if (viewModeRef.current === 'overview') {
        ctrl.orbitDist = THREE.MathUtils.clamp(ctrl.orbitDist + e.deltaY * 0.015, 13, 38);
      } else {
        ctrl.transitionActive = false;
        const step = -Math.sign(e.deltaY) * 0.9;
        const nextX = ctrl.fpPos.x - Math.sin(ctrl.fpYaw) * step;
        const nextZ = ctrl.fpPos.z - Math.cos(ctrl.fpYaw) * step;
        ctrl.fpPos.x = THREE.MathUtils.clamp(nextX, ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX);
        ctrl.fpPos.z = THREE.MathUtils.clamp(nextZ, ROOM_BOUNDS.minZ, ROOM_BOUNDS.maxZ);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        lastPinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && viewModeRef.current === 'overview') {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const delta = lastPinchDist - dist;
        lastPinchDist = dist;
        cameraCtrlRef.current.orbitDist = THREE.MathUtils.clamp(
          cameraCtrlRef.current.orbitDist + delta * 0.05,
          13,
          38
        );
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const k = e.key.toLowerCase();
      keysPressedRef.current.add(k);
      if (k === 'escape') {
        if (selectedProduct3D) setSelectedProduct3D(null);
        else if (viewModeRef.current === 'explore') enterOverview();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };

    const onResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth || window.innerWidth;
      const h = containerRef.current.clientHeight || window.innerHeight - 72;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    domEl.addEventListener('touchstart', onTouchStart, { passive: true });
    domEl.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);

    let animId = 0;
    let prevTime = performance.now();
    let miniThrottle = 0;
    let markedReady = false;

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      const ctrl = cameraCtrlRef.current;

      // Update First-Person WASD / Arrow / D-Pad locomotion
      if (viewModeRef.current === 'explore') {
        const keys = keysPressedRef.current;
        const dpad = dpadStateRef.current;
        let moveFwd = 0;
        let moveSide = 0;
        if (keys.has('w') || keys.has('arrowup') || dpad.forward) moveFwd += 1;
        if (keys.has('s') || keys.has('arrowdown') || dpad.back) moveFwd -= 1;
        if (keys.has('a') || keys.has('arrowleft') || dpad.left) moveSide -= 1;
        if (keys.has('d') || keys.has('arrowright') || dpad.right) moveSide += 1;

        if (moveFwd !== 0 || moveSide !== 0) {
          ctrl.transitionActive = false;
          const speed = 5.4 * dt;
          const sinY = Math.sin(ctrl.fpYaw);
          const cosY = Math.cos(ctrl.fpYaw);
          const vx = (-sinY * moveFwd + cosY * moveSide) * speed;
          const vz = (-cosY * moveFwd - sinY * moveSide) * speed;
          ctrl.fpPos.x = THREE.MathUtils.clamp(ctrl.fpPos.x + vx, ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX);
          ctrl.fpPos.z = THREE.MathUtils.clamp(ctrl.fpPos.z + vz, ROOM_BOUNDS.minZ, ROOM_BOUNDS.maxZ);
        }
      }

      // Compute Desired Camera Pose
      if (viewModeRef.current === 'overview') {
        const sinP = Math.sin(ctrl.orbitPhi);
        const cosP = Math.cos(ctrl.orbitPhi);
        desiredPos.set(
          ctrl.orbitTarget.x + ctrl.orbitDist * sinP * Math.sin(ctrl.orbitTheta),
          ctrl.orbitTarget.y + ctrl.orbitDist * cosP,
          ctrl.orbitTarget.z + ctrl.orbitDist * sinP * Math.cos(ctrl.orbitTheta)
        );
        desiredLook.copy(ctrl.orbitTarget);
      } else {
        desiredPos.copy(ctrl.fpPos);
        const lookDist = 3.5;
        desiredLook.set(
          ctrl.fpPos.x - Math.sin(ctrl.fpYaw) * Math.cos(ctrl.fpPitch) * lookDist,
          ctrl.fpPos.y + Math.sin(ctrl.fpPitch) * lookDist,
          ctrl.fpPos.z - Math.cos(ctrl.fpYaw) * Math.cos(ctrl.fpPitch) * lookDist
        );
      }

      const camSmooth = Math.min(1, dt * (ctrl.transitionActive ? 5.2 : 10));
      camera.position.lerp(desiredPos, camSmooth);
      ctrl.currentLook.lerp(desiredLook, camSmooth);
      camera.lookAt(ctrl.currentLook);

      if (ctrl.transitionActive && camera.position.distanceTo(desiredPos) < 0.08) {
        ctrl.transitionActive = false;
      }

      // Apply Interactive Switches (Lights, Door Swing, Day/Night)
      storeHandles.updateSwitches(switchesRef.current, dt);

      renderer.render(scene, camera);

      if (!markedReady) {
        markedReady = true;
        setSceneReady(true);
      }

      // Update Minimap player marker ~8 times per second
      miniThrottle += dt;
      if (miniThrottle > 0.12) {
        miniThrottle = 0;
        setPlayerMini({ x: ctrl.fpPos.x, z: ctrl.fpPos.z, yaw: ctrl.fpYaw });
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('touchstart', onTouchStart);
      domEl.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      storeHandles.dispose();
      renderer.dispose();
    };
  }, [useAccessible2DFallback, webglSupported, groupedProducts, isLowEndDevice]);

  const activeDepartment: DepartmentDef | null = useMemo(
    () => STORE_DEPARTMENTS.find((d) => d.id === activeDeptId) || null,
    [activeDeptId]
  );

  const activeDeptProducts = useMemo(() => {
    if (!activeDepartment) return [];
    return groupedProducts[activeDepartment.id] || [];
  }, [activeDepartment, groupedProducts]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  // Accessible / WebGL-Fallback View for unsupported low-end devices
  if (useAccessible2DFallback) {
    const fallbackDept = activeDepartment || STORE_DEPARTMENTS[0];
    const fallbackItems = groupedProducts[fallbackDept.id] || [];
    return (
      <div className="h-full overflow-y-auto bg-[#F7F1E5] text-[#2E1E16] p-4 sm:p-6 pb-24">
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="bg-[#2E1E16] text-[#FFFBF2] rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5C451]">
                Rappani Store • Interactive Department Directory
              </span>
              <h2 className="text-xl sm:text-2xl font-black mt-0.5">Explore Departments</h2>
            </div>
            <div className="flex items-center gap-2">
              {webglSupported && (
                <button
                  type="button"
                  onClick={() => setUseAccessible2DFallback(false)}
                  className="px-4 py-2 rounded-full bg-[#D4AF37] text-[#2E1E16] text-xs font-extrabold cursor-pointer"
                >
                  Enable 3D View
                </button>
              )}
              <button
                type="button"
                onClick={() => onSwitchTo2DStore()}
                className="px-4 py-2 rounded-full bg-white/15 text-white text-xs font-bold cursor-pointer"
              >
                Classic Store
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {STORE_DEPARTMENTS.map((dept) => {
              const count = (groupedProducts[dept.id] || []).length;
              const isSelected = dept.id === fallbackDept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setActiveDeptId(dept.id)}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#2E1E16] text-[#F5C451] border-[#2E1E16] shadow-sm'
                      : 'bg-white text-[#2E1E16] border-[#D4AF37]/30 hover:border-[#2E1E16]'
                  }`}
                >
                  {dept.name} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {fallbackItems.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelectedProduct3D(p)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedProduct3D(p);
                }}
                className="bg-[#FFFBF2] rounded-2xl p-3 border border-[#D4AF37]/30 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col"
              >
                <div className="aspect-square bg-[#F3E9D8] rounded-xl p-3 mb-2.5 flex items-center justify-center">
                  <img
                    src={getOptimizedImageUrl(p.image, 360) || 'https://placehold.co/300x300'}
                    alt={p.name}
                    className="w-full h-full object-contain mix-blend-multiply"
                  />
                </div>
                <h4 className="font-bold text-xs sm:text-sm line-clamp-2">{p.name}</h4>
                <div className="mt-auto pt-2 flex items-center justify-between">
                  <span className="font-black text-sm">₹{p.price}</span>
                  <span className="text-[11px] font-bold text-[#6D4C3D] underline">Inspect</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <ProductModal3D
          product={selectedProduct3D}
          shopName={
            selectedProduct3D?.shopId
              ? publicShops.find((s) => s.id === selectedProduct3D.shopId)?.name
              : undefined
          }
          closedReason={
            selectedProduct3D && !getProductOrderability(selectedProduct3D).allowed
              ? getProductOrderability(selectedProduct3D).reason
              : undefined
          }
          cartQuantity={
            selectedProduct3D
              ? cart.find((c) => c.product.id === selectedProduct3D.id)?.quantity || 0
              : 0
          }
          getOptimizedImageUrl={getOptimizedImageUrl}
          onClose={() => setSelectedProduct3D(null)}
          onAddQuantityToCart={onAddQuantityToCart}
          onOpenFullDetails={onOpenFullProductDetails}
        />
      </div>
    );
  }

  return (
    <section
      aria-label="Rappani Store 3D Interactive Showroom"
      className="relative w-full h-full flex-1 min-h-[420px] overflow-hidden select-none bg-[#EFE6D5]"
    >
      {/* WebGL Canvas Mount */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Luxury Curtain Loader */}
      {!sceneReady && (
        <div className="absolute inset-0 z-40 bg-[#F7F1E5] flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#2E1E16] text-[#F5C451] flex items-center justify-center shadow-xl mb-4 animate-bounce">
            <Sparkles className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-[#2E1E16] tracking-tight">
            Rappani Store 3D Boutique
          </h2>
          <p className="text-xs text-[#6D4C3D] mt-1 font-medium">
            Loading interactive retail departments &amp; live shelves...
          </p>
          <div className="mt-4 w-44 h-1.5 bg-[#E6D8C0] rounded-full overflow-hidden">
            <div className="h-full w-2/3 bg-[#D4AF37] animate-pulse rounded-full" />
          </div>
        </div>
      )}

      {/* TOP LEFT HUD: Mode, Department Selector Pills & Classic 2D Link */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto z-20 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={enterOverview}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold shadow-md border transition-all cursor-pointer ${
              viewMode === 'overview'
                ? 'bg-[#2E1E16] text-[#F5C451] border-[#D4AF37]/50'
                : 'bg-[#FFFBF2]/95 text-[#2E1E16] border-[#D4AF37]/30 hover:bg-white'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Overview</span>
          </button>

          <button
            type="button"
            onClick={enterExploreFree}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold shadow-md border transition-all cursor-pointer ${
              viewMode === 'explore' && !activeDeptId
                ? 'bg-[#2E1E16] text-[#F5C451] border-[#D4AF37]/50'
                : 'bg-[#FFFBF2]/95 text-[#2E1E16] border-[#D4AF37]/30 hover:bg-white'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Walk Store</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchTo2DStore()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-[#FFFBF2]/95 text-[#6D4C3D] border border-[#D4AF37]/30 hover:text-[#2E1E16] shadow-md cursor-pointer"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>2D Catalog</span>
          </button>

          <button
            type="button"
            onClick={() => setUseAccessible2DFallback(true)}
            title="Switch to Low-Power / Accessible List Mode"
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#FFFBF2]/85 text-[#6D4C3D] border border-[#D4AF37]/25 hover:text-[#2E1E16] shadow-sm cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            <span>Lite Mode</span>
          </button>
        </div>

        {/* Dynamic Department Quick Jump Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide max-w-full sm:max-w-xl pointer-events-auto">
          {STORE_DEPARTMENTS.map((dept) => {
            const count = (groupedProducts[dept.id] || []).length;
            const active = activeDeptId === dept.id;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => enterDepartment(dept.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shadow-sm border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#2E1E16] border-[#2E1E16]'
                    : 'bg-[#FFFBF2]/90 text-[#2E1E16] border-[#D4AF37]/30 hover:bg-white'
                }`}
              >
                {dept.shortLabel} ({count})
              </button>
            );
          })}
        </div>

        {/* Active Department Info Card */}
        {activeDepartment && (
          <div className="max-w-sm bg-[#2E1E16]/90 backdrop-blur-md text-[#FFFBF2] rounded-2xl p-3.5 border border-[#D4AF37]/40 shadow-xl pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-widest font-bold text-[#F5C451]">
                {activeDepartment.tagline}
              </span>
              <span className="text-[10px] font-bold bg-white/10 px-2 py-0.5 rounded-full">
                {activeDeptProducts.length} Live Items
              </span>
            </div>
            <h3 className="text-base font-black text-white mt-0.5">{activeDepartment.name}</h3>
            <p className="text-[11px] text-[#E6D6BC] mt-0.5 leading-snug">
              {activeDepartment.description}
            </p>
          </div>
        )}
      </div>

      {/* TOP RIGHT HUD: Interactive Minimap */}
      <div className="hidden sm:flex flex-col items-end gap-2 absolute top-3 right-3 z-20">
        <div className="bg-[#2E1E16]/90 backdrop-blur-md border border-[#D4AF37]/40 rounded-2xl p-2.5 shadow-xl text-[#FFFBF2] w-44">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#F5C451] mb-1.5">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3 h-3" /> Store Map
            </span>
            <span>{viewMode === 'overview' ? 'ISO' : '1ST'}</span>
          </div>
          <div className="relative w-full h-28 bg-[#F7F1E5]/10 rounded-xl border border-white/15 overflow-hidden">
            {/* Clickable department dots inside Minimap */}
            {STORE_DEPARTMENTS.map((dept) => {
              const leftPct = ((dept.center[0] - ROOM_BOUNDS.minX) / (ROOM_BOUNDS.maxX - ROOM_BOUNDS.minX)) * 100;
              const topPct = ((dept.center[2] - ROOM_BOUNDS.minZ) / (ROOM_BOUNDS.maxZ - ROOM_BOUNDS.minZ)) * 100;
              const isAct = activeDeptId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  title={`Jump to ${dept.name}`}
                  onClick={() => enterDepartment(dept.id)}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className={`-translate-x-1/2 -translate-y-1/2 absolute px-1.5 py-0.5 rounded text-[8px] font-extrabold transition-transform cursor-pointer ${
                    isAct
                      ? 'bg-[#F5C451] text-[#2E1E16] scale-110 z-10'
                      : 'bg-white/20 text-white hover:bg-white/40'
                  }`}
                >
                  {dept.shortLabel.slice(0, 5)}
                </button>
              );
            })}
            {/* Live Player Position & Heading Indicator */}
            {viewMode === 'explore' && (
              <div
                style={{
                  left: `${((playerMini.x - ROOM_BOUNDS.minX) / (ROOM_BOUNDS.maxX - ROOM_BOUNDS.minX)) * 100}%`,
                  top: `${((playerMini.z - ROOM_BOUNDS.minZ) / (ROOM_BOUNDS.maxZ - ROOM_BOUNDS.minZ)) * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${-playerMini.yaw}rad)`,
                }}
                className="absolute w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white shadow"
              >
                <div className="w-1 h-2 bg-white mx-auto -mt-1.5 rounded-full" />
              </div>
            )}
          </div>
          {viewMode === 'explore' ? (
            <button
              type="button"
              onClick={enterOverview}
              className="mt-2 w-full py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-[#F5C451] cursor-pointer"
            >
              Return to Dollhouse Overview
            </button>
          ) : (
            <div className="mt-1.5 text-[9px] text-[#E6D6BC] text-center">
              Click any zone to step inside
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM LEFT: Interactive Environment Switches + Bag Quick Pill */}
      <div className="absolute bottom-3 lg:bottom-4 left-3 z-20 flex flex-col gap-2 max-w-[92vw]">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#2E1E16]/90 backdrop-blur-md p-1.5 rounded-2xl border border-[#D4AF37]/35 shadow-xl">
          <button
            type="button"
            onClick={() => setSwitches((s) => ({ ...s, interiorLights: !s.interiorLights }))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              switches.interiorLights ? 'bg-[#D4AF37] text-[#2E1E16]' : 'text-[#E6D6BC] hover:bg-white/10'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Interior</span>
          </button>

          <button
            type="button"
            onClick={() => setSwitches((s) => ({ ...s, exteriorLights: !s.exteriorLights }))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              switches.exteriorLights ? 'bg-[#D4AF37] text-[#2E1E16]' : 'text-[#E6D6BC] hover:bg-white/10'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exterior</span>
          </button>

          <button
            type="button"
            onClick={() => setSwitches((s) => ({ ...s, displayLights: !s.displayLights }))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              switches.displayLights ? 'bg-[#D4AF37] text-[#2E1E16]' : 'text-[#E6D6BC] hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Display</span>
          </button>

          <button
            type="button"
            onClick={() => setSwitches((s) => ({ ...s, doorOpen: !s.doorOpen }))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              switches.doorOpen ? 'bg-emerald-500 text-white' : 'text-[#E6D6BC] hover:bg-white/10'
            }`}
          >
            <DoorOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{switches.doorOpen ? 'Doors Open' : 'Doors Shut'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSwitches((s) => ({ ...s, isNight: !s.isNight }))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              switches.isNight ? 'bg-indigo-500 text-white' : 'bg-amber-100 text-[#2E1E16]'
            }`}
          >
            {switches.isNight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{switches.isNight ? 'Night' : 'Day'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenBagDrawer}
            className="px-3 py-1.5 rounded-xl text-[11px] font-black bg-[#F5C451] text-[#2E1E16] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bag ({cartCount})</span>
          </button>
        </div>

        {/* Accessible Scrollable Department Products Strip when inside a department */}
        {activeDepartment && activeDeptProducts.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide max-w-[90vw] sm:max-w-xl">
            {activeDeptProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProduct3D(p)}
                className="shrink-0 bg-[#FFFBF2]/95 hover:bg-white border border-[#D4AF37]/40 rounded-xl px-2.5 py-1.5 shadow-md flex items-center gap-2 cursor-pointer"
              >
                <img
                  src={getOptimizedImageUrl(p.image, 96) || 'https://placehold.co/60x60'}
                  alt={p.name}
                  className="w-7 h-7 rounded-md object-contain bg-[#F3E9D8]"
                />
                <div className="text-left">
                  <div className="text-[11px] font-bold text-[#2E1E16] max-w-[110px] truncate">
                    {p.name}
                  </div>
                  <div className="text-[10px] font-black text-[#6D4C3D]">₹{p.price}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* BOTTOM RIGHT: First-Person Navigation Controls (Touch D-Pad & Keyboard Hint) */}
      {viewMode === 'explore' && (
        <div className="absolute bottom-16 lg:bottom-4 right-3 z-20 flex flex-col items-end gap-2">
          <div className="bg-[#2E1E16]/85 backdrop-blur-md border border-[#D4AF37]/35 rounded-2xl p-2 shadow-xl grid grid-cols-3 gap-1 w-28">
            <div />
            <button
              type="button"
              aria-label="Move Forward"
              onPointerDown={() => (dpadStateRef.current.forward = true)}
              onPointerUp={() => (dpadStateRef.current.forward = false)}
              onPointerLeave={() => (dpadStateRef.current.forward = false)}
              className="h-8 rounded-lg bg-white/15 active:bg-[#D4AF37] active:text-[#2E1E16] text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div />
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={() => (dpadStateRef.current.left = true)}
              onPointerUp={() => (dpadStateRef.current.left = false)}
              onPointerLeave={() => (dpadStateRef.current.left = false)}
              className="h-8 rounded-lg bg-white/15 active:bg-[#D4AF37] active:text-[#2E1E16] text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Move Back"
              onPointerDown={() => (dpadStateRef.current.back = true)}
              onPointerUp={() => (dpadStateRef.current.back = false)}
              onPointerLeave={() => (dpadStateRef.current.back = false)}
              className="h-8 rounded-lg bg-white/15 active:bg-[#D4AF37] active:text-[#2E1E16] text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={() => (dpadStateRef.current.right = true)}
              onPointerUp={() => (dpadStateRef.current.right = false)}
              onPointerLeave={() => (dpadStateRef.current.right = false)}
              className="h-8 rounded-lg bg-white/15 active:bg-[#D4AF37] active:text-[#2E1E16] text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <span className="hidden md:inline-block text-[10px] font-semibold bg-[#2E1E16]/75 text-[#FFFBF2] px-2.5 py-1 rounded-full">
            WASD / Arrows Move • Drag to Look • Esc Overview
          </span>
        </div>
      )}

      {/* Floating 3D Product / Department Hover Card */}
      {hoveredInfo && !selectedProduct3D && (
        <div
          style={{ left: hoveredInfo.x + 14, top: hoveredInfo.y - 16 }}
          className="fixed z-30 pointer-events-none hidden md:block bg-[#2E1E16]/95 text-[#FFFBF2] px-3 py-2 rounded-xl border border-[#D4AF37]/50 shadow-xl"
        >
          <div className="text-xs font-extrabold">{hoveredInfo.label}</div>
          <div className="text-[10px] text-[#F5C451] font-semibold">{hoveredInfo.sublabel}</div>
        </div>
      )}

      {/* Interactive Product Detail Card */}
      <ProductModal3D
        product={selectedProduct3D}
        shopName={
          selectedProduct3D?.shopId
            ? publicShops.find((s) => s.id === selectedProduct3D.shopId)?.name
            : undefined
        }
        closedReason={
          selectedProduct3D && !getProductOrderability(selectedProduct3D).allowed
            ? getProductOrderability(selectedProduct3D).reason
            : undefined
        }
        cartQuantity={
          selectedProduct3D
            ? cart.find((c) => c.product.id === selectedProduct3D.id)?.quantity || 0
            : 0
        }
        getOptimizedImageUrl={getOptimizedImageUrl}
        onClose={() => setSelectedProduct3D(null)}
        onAddQuantityToCart={onAddQuantityToCart}
        onOpenFullDetails={onOpenFullProductDetails}
      />
    </section>
  );
};

export default Storefront3DExperience;
