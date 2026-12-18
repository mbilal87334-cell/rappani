import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  ChevronRight,
  Compass,
  DoorOpen,
  Eye,
  Footprints,
  Grid,
  Home,
  Layers,
  Lightbulb,
  MapPin,
  Moon,
  Navigation,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { CartItem, Product } from '../../App';
import {
  buildStoreScene,
  InteractiveTarget,
  SceneSwitchState,
  StoreSceneHandles,
} from './buildStoreScene';
import {
  DepartmentDef,
  planMegaMallLayout,
} from './departmentConfig';
import { ProductModal3D } from './ProductModal3D';

export type CameraViewMode = 'overview' | 'explore';

interface Storefront3DExperienceProps {
  products: Product[];
  apiCategories: any[];
  publicShops: any[];
  cart: CartItem[];
  favorites?: string[];
  requestedModeSignal: { mode: CameraViewMode; deptId?: string | null; nonce: number };
  getOptimizedImageUrl: (url: string, width?: number) => string;
  getProductOrderability: (product: Product) => { allowed: boolean; reason: string };
  onToggleFavorite?: (productId: string) => void;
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
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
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
  favorites = [],
  requestedModeSignal,
  getOptimizedImageUrl,
  getProductOrderability,
  onToggleFavorite,
  onAddQuantityToCart,
  onOpenFullProductDetails,
  onOpenBagDrawer,
  onSwitchTo2DStore,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglSupported] = useState(() => detectWebGLSupport());
  const [useAccessible2DFallback, setUseAccessible2DFallback] = useState(
    () => !detectWebGLSupport()
  );
  const [sceneReady, setSceneReady] = useState(false);
  const [streamProgress, setStreamProgress] = useState({ loaded: 0, total: 0 });

  const [viewMode, setViewMode] = useState<CameraViewMode>('overview');
  const [activeDeptId, setActiveDeptId] = useState<string | null>(null);
  const [selectedProduct3D, setSelectedProduct3D] = useState<Product | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false);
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

  // Live dynamic mall layout calculated from ALL real database categories & products
  const mallPlan = useMemo(
    () => planMegaMallLayout(products, apiCategories),
    [products, apiCategories]
  );
  const mallPlanRef = useRef(mallPlan);
  mallPlanRef.current = mallPlan;

  // Live player state for top-down Store Map
  const [playerMini, setPlayerMini] = useState<{ x: number; z: number; yaw: number }>({
    x: 0,
    z: mallPlan.bounds.entranceZ - 2,
    yaw: 0,
  });

  const isLowEndDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as any).deviceMemory || 4;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    return isMobile && (cores <= 4 || mem <= 3);
  }, []);

  const switchesRef = useRef(switches);
  useEffect(() => {
    switchesRef.current = switches;
  }, [switches]);

  const viewModeRef = useRef<CameraViewMode>(viewMode);
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const activeDeptIdRef = useRef<string | null>(activeDeptId);
  useEffect(() => {
    activeDeptIdRef.current = activeDeptId;
  }, [activeDeptId]);

  const cameraCtrlRef = useRef({
    orbitTheta: 0.48,
    orbitPhi: 0.82,
    orbitDist: 42,
    orbitTarget: new THREE.Vector3(0, 0.8, 0),
    fpPos: new THREE.Vector3(0, mallPlan.bounds.eyeHeight, mallPlan.bounds.entranceZ - 2),
    fpYaw: 0,
    fpPitch: -0.04,
    transitionActive: false,
    transitionEndPos: new THREE.Vector3(20, 29, 34),
    transitionEndLook: new THREE.Vector3(0, 0.8, 0),
    currentLook: new THREE.Vector3(0, 0.8, 0),
  });

  const sceneHandlesRef = useRef<StoreSceneHandles | null>(null);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const dpadStateRef = useRef({ forward: false, back: false, left: false, right: false });

  const enterOverview = () => {
    const { bounds } = mallPlanRef.current;
    const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
    setViewMode('overview');
    setActiveDeptId(null);
    const ctrl = cameraCtrlRef.current;
    ctrl.orbitTheta = 0.46;
    ctrl.orbitPhi = 0.82;
    ctrl.orbitDist = Math.min(72, Math.max(38, span * 1.12));
    ctrl.orbitTarget.set(0, 0.8, 0);
    ctrl.transitionActive = true;
  };

  const enterEntrance = () => {
    const { bounds } = mallPlanRef.current;
    setSwitches((prev) => ({ ...prev, doorOpen: true }));
    setViewMode('explore');
    setActiveDeptId(null);
    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(0, bounds.eyeHeight, bounds.entranceZ + 1.8);
    ctrl.fpYaw = 0; // Looking North straight down Main Boulevard into the lit Mega Mall
    ctrl.fpPitch = -0.03;
    ctrl.transitionEndPos.copy(ctrl.fpPos);
    ctrl.transitionEndLook.set(0, 2.0, bounds.minZ + 6);
    ctrl.transitionActive = true;
    setIsDirectoryOpen(false);
  };

  const enterExploreFree = () => {
    const { bounds } = mallPlanRef.current;
    setSwitches((prev) => ({ ...prev, doorOpen: true }));
    setViewMode('explore');
    setActiveDeptId(null);
    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(0, bounds.eyeHeight, bounds.entranceZ - 5.2);
    ctrl.fpYaw = 0;
    ctrl.fpPitch = -0.04;
    ctrl.transitionEndPos.copy(ctrl.fpPos);
    ctrl.transitionEndLook.set(0, 1.5, 0);
    ctrl.transitionActive = true;
  };

  const enterDepartment = (deptId: string) => {
    const dept = mallPlanRef.current.departments.find((d) => d.id === deptId);
    if (!dept) return;
    setSwitches((prev) => ({ ...prev, doorOpen: true }));
    setViewMode('explore');
    setActiveDeptId(dept.id);
    setIsDirectoryOpen(false);

    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(dept.viewPos[0], dept.viewPos[1], dept.viewPos[2]);
    const dx = dept.lookAt[0] - dept.viewPos[0];
    const dy = dept.lookAt[1] - dept.viewPos[1];
    const dz = dept.lookAt[2] - dept.viewPos[2];
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    ctrl.fpYaw = Math.atan2(-dx, -dz);
    ctrl.fpPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.45, 0.45);
    ctrl.transitionEndPos.copy(ctrl.fpPos);
    ctrl.transitionEndLook.set(dept.lookAt[0], dept.lookAt[1], dept.lookAt[2]);
    ctrl.transitionActive = true;
  };

  const teleportToProductIn3D = (product: Product) => {
    const slot = mallPlanRef.current.productSlotById.get(product.id);
    if (!slot) {
      // Fall back cleanly to inspecting product even if catalogue exceeded max physical 3D slots
      setSelectedProduct3D(product);
      setIsSearchOpen(false);
      return;
    }
    const { bounds } = mallPlanRef.current;
    const faceDirX = Math.sin(slot.rotationY);
    const faceDirZ = Math.cos(slot.rotationY);
    const standX = THREE.MathUtils.clamp(
      slot.position[0] + faceDirX * 1.9,
      bounds.minX + 1.2,
      bounds.maxX - 1.2
    );
    const standZ = THREE.MathUtils.clamp(
      slot.position[2] + faceDirZ * 1.9,
      bounds.minZ + 1.2,
      bounds.maxZ + 2.5
    );

    setViewMode('explore');
    setActiveDeptId(slot.departmentId);
    setIsSearchOpen(false);
    setSwitches((prev) => ({ ...prev, doorOpen: true }));

    const ctrl = cameraCtrlRef.current;
    ctrl.fpPos.set(standX, bounds.eyeHeight, standZ);
    const dx = slot.position[0] - standX;
    const dy = slot.position[1] - bounds.eyeHeight;
    const dz = slot.position[2] - standZ;
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    ctrl.fpYaw = Math.atan2(-dx, -dz);
    ctrl.fpPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.45, 0.45);
    ctrl.transitionEndPos.copy(ctrl.fpPos);
    ctrl.transitionEndLook.set(slot.position[0], slot.position[1], slot.position[2]);
    ctrl.transitionActive = true;
  };

  // Sync external navigation triggers from Top Nav
  useEffect(() => {
    if (requestedModeSignal.nonce === 0) return;
    if (requestedModeSignal.mode === 'overview') {
      enterOverview();
    } else if (requestedModeSignal.deptId) {
      enterDepartment(requestedModeSignal.deptId);
    } else {
      enterExploreFree();
    }
  }, [requestedModeSignal]);

  // Search Matches & Highlighting inside 3D Scene
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => {
        if (p.isVisible === false) return false;
        const hay = `${p.name || ''} ${p.category || ''} ${p.brand || ''} ${
          p.description || ''
        }`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 24);
  }, [products, searchQuery]);

  useEffect(() => {
    const ids = new Set(searchResults.map((p) => p.id));
    sceneHandlesRef.current?.setHighlightedProductIds(ids);
  }, [searchResults, sceneReady]);

  // WebGL Renderer & Scene Setup
  useEffect(() => {
    if (useAccessible2DFallback) return;
    const container = containerRef.current;
    if (!container) return;

    setSceneReady(false);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLowEndDevice,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLowEndDevice ? 1.25 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isLowEndDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EFE6D5');
    scene.fog = new THREE.FogExp2('#EFE6D5', 0.0045);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      190
    );

    const ctrlInit = cameraCtrlRef.current;
    const span = Math.max(
      mallPlan.bounds.maxX - mallPlan.bounds.minX,
      mallPlan.bounds.maxZ - mallPlan.bounds.minZ
    );
    ctrlInit.orbitDist = Math.min(72, Math.max(38, span * 1.12));

    const initR = ctrlInit.orbitDist;
    camera.position.set(
      initR * Math.sin(ctrlInit.orbitPhi) * Math.sin(ctrlInit.orbitTheta),
      initR * Math.cos(ctrlInit.orbitPhi),
      initR * Math.sin(ctrlInit.orbitPhi) * Math.cos(ctrlInit.orbitTheta)
    );
    camera.lookAt(ctrlInit.orbitTarget);

    const storeHandles = buildStoreScene(scene, mallPlan, getOptimizedImageUrl, isLowEndDevice);
    sceneHandlesRef.current = storeHandles;

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const clickableMeshes = storeHandles.interactiveTargets.map((t) => t.mesh);

    let isDragging = false;
    let isPanning = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPointerPos = { x: 0, y: 0 };
    let pinchDist = 0;

    const pickTargetAt = (clientX: number, clientY: number): InteractiveTarget | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length === 0) return null;
      const hitMesh = hits[0].object;
      return storeHandles.interactiveTargets.find((t) => t.mesh === hitMesh) || null;
    };

    const handleCanvasClick = (clientX: number, clientY: number) => {
      const target = pickTargetAt(clientX, clientY);
      if (!target) return;
      if (target.kind === 'product' && target.product) {
        setSelectedProduct3D(target.product);
      } else if (target.kind === 'department') {
        enterDepartment(target.departmentId);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      isPanning = e.button === 2 || e.shiftKey;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointerPos = { x: e.clientX, y: e.clientY };
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onPointerMove = (e: PointerEvent) => {
      const dx = e.clientX - lastPointerPos.x;
      const dy = e.clientY - lastPointerPos.y;
      lastPointerPos = { x: e.clientX, y: e.clientY };

      if (isDragging) {
        const ctrl = cameraCtrlRef.current;
        if (viewModeRef.current === 'overview') {
          if (isPanning) {
            const forward = new THREE.Vector3();
            camera.getWorldDirection(forward);
            forward.y = 0;
            forward.normalize();
            const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
            ctrl.orbitTarget.addScaledVector(right, -dx * 0.05);
            ctrl.orbitTarget.addScaledVector(forward, dy * 0.05);
            ctrl.orbitTarget.x = THREE.MathUtils.clamp(ctrl.orbitTarget.x, mallPlan.bounds.minX, mallPlan.bounds.maxX);
            ctrl.orbitTarget.z = THREE.MathUtils.clamp(ctrl.orbitTarget.z, mallPlan.bounds.minZ, mallPlan.bounds.maxZ);
          } else {
            ctrl.orbitTheta -= dx * 0.0065;
            ctrl.orbitPhi = THREE.MathUtils.clamp(ctrl.orbitPhi - dy * 0.0055, 0.28, 1.32);
          }
        } else {
          ctrl.transitionActive = false;
          ctrl.fpYaw -= dx * 0.0045;
          ctrl.fpPitch = THREE.MathUtils.clamp(ctrl.fpPitch - dy * 0.0038, -0.75, 0.65);
        }
        setHoveredInfo(null);
        return;
      }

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
          const dept = mallPlanRef.current.departments.find((d) => d.id === target.departmentId);
          setHoveredInfo({
            x: e.clientX,
            y: e.clientY,
            label: dept?.name || target.departmentId,
            sublabel: `${dept?.products.length || 0} Products • Click to Enter Aisle`,
          });
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredInfo(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      isDragging = false;
      isPanning = false;
      if (moved < 8 && e.button === 0) {
        handleCanvasClick(e.clientX, e.clientY);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctrl = cameraCtrlRef.current;
      if (viewModeRef.current === 'overview') {
        ctrl.orbitDist = THREE.MathUtils.clamp(ctrl.orbitDist + e.deltaY * 0.025, 16, 78);
      } else {
        ctrl.transitionActive = false;
        const forward = new THREE.Vector3(-Math.sin(ctrl.fpYaw), 0, -Math.cos(ctrl.fpYaw));
        ctrl.fpPos.addScaledVector(forward, -Math.sign(e.deltaY) * 1.15);
        ctrl.fpPos.x = THREE.MathUtils.clamp(
          ctrl.fpPos.x,
          mallPlan.bounds.minX + 1.0,
          mallPlan.bounds.maxX - 1.0
        );
        ctrl.fpPos.z = THREE.MathUtils.clamp(
          ctrl.fpPos.z,
          mallPlan.bounds.minZ + 1.0,
          mallPlan.bounds.entranceZ + 4.5
        );
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && viewModeRef.current === 'overview') {
        const nextDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        if (pinchDist > 0) {
          cameraCtrlRef.current.orbitDist = THREE.MathUtils.clamp(
            cameraCtrlRef.current.orbitDist - (nextDist - pinchDist) * 0.06,
            16,
            78
          );
        }
        pinchDist = nextDist;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keysPressedRef.current.add(k);
        if (viewModeRef.current === 'overview') {
          enterExploreFree();
        }
      }
      if (e.key === 'Escape') {
        setSelectedProduct3D(null);
        setIsSearchOpen(false);
        setIsDirectoryOpen(false);
        if (viewModeRef.current === 'explore') enterOverview();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('touchstart', onTouchStart, { passive: true });
    dom.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);

    const readyTimer = window.setTimeout(() => setSceneReady(true), 120);

    let rafId = 0;
    let lastTime = performance.now();
    let miniAccum = 0;
    let progressAccum = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const ctrl = cameraCtrlRef.current;
      const isOverview = viewModeRef.current === 'overview';
      const activeBounds = mallPlanRef.current.bounds;

      if (isOverview) {
        const targetPos = new THREE.Vector3(
          ctrl.orbitTarget.x +
            ctrl.orbitDist * Math.sin(ctrl.orbitPhi) * Math.sin(ctrl.orbitTheta),
          ctrl.orbitTarget.y + ctrl.orbitDist * Math.cos(ctrl.orbitPhi),
          ctrl.orbitTarget.z +
            ctrl.orbitDist * Math.sin(ctrl.orbitPhi) * Math.cos(ctrl.orbitTheta)
        );
        camera.position.lerp(targetPos, Math.min(1, dt * 6));
        ctrl.currentLook.lerp(ctrl.orbitTarget, Math.min(1, dt * 7));
        camera.lookAt(ctrl.currentLook);
      } else {
        const keys = keysPressedRef.current;
        const dpad = dpadStateRef.current;
        const moveF =
          (keys.has('w') || keys.has('arrowup') || dpad.forward ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') || dpad.back ? 1 : 0);
        const moveR =
          (keys.has('d') || keys.has('arrowright') || dpad.right ? 1 : 0) -
          (keys.has('a') || keys.has('arrowleft') || dpad.left ? 1 : 0);

        if (moveF !== 0 || moveR !== 0) {
          ctrl.transitionActive = false;
          const speed = 7.4 * dt;
          const forward = new THREE.Vector3(-Math.sin(ctrl.fpYaw), 0, -Math.cos(ctrl.fpYaw));
          const right = new THREE.Vector3(Math.cos(ctrl.fpYaw), 0, -Math.sin(ctrl.fpYaw));
          ctrl.fpPos.addScaledVector(forward, moveF * speed);
          ctrl.fpPos.addScaledVector(right, moveR * speed);
          ctrl.fpPos.x = THREE.MathUtils.clamp(
            ctrl.fpPos.x,
            activeBounds.minX + 1.0,
            activeBounds.maxX - 1.0
          );
          ctrl.fpPos.z = THREE.MathUtils.clamp(
            ctrl.fpPos.z,
            activeBounds.minZ + 1.0,
            activeBounds.entranceZ + 4.5
          );
        }

        if (ctrl.transitionActive) {
          camera.position.lerp(ctrl.transitionEndPos, Math.min(1, dt * 4.5));
          ctrl.currentLook.lerp(ctrl.transitionEndLook, Math.min(1, dt * 5));
          camera.lookAt(ctrl.currentLook);
          if (camera.position.distanceTo(ctrl.transitionEndPos) < 0.12) {
            ctrl.transitionActive = false;
          }
        } else {
          camera.position.lerp(ctrl.fpPos, Math.min(1, dt * 11));
          const lookDir = new THREE.Vector3(
            -Math.sin(ctrl.fpYaw) * Math.cos(ctrl.fpPitch),
            Math.sin(ctrl.fpPitch),
            -Math.cos(ctrl.fpYaw) * Math.cos(ctrl.fpPitch)
          );
          const targetLook = camera.position.clone().add(lookDir);
          ctrl.currentLook.lerp(targetLook, Math.min(1, dt * 14));
          camera.lookAt(ctrl.currentLook);
        }

        miniAccum += dt;
        if (miniAccum > 0.12) {
          miniAccum = 0;
          setPlayerMini({ x: ctrl.fpPos.x, z: ctrl.fpPos.z, yaw: ctrl.fpYaw });
        }
      }

      const streamStat = storeHandles.updateFrame(switchesRef.current, dt, {
        isOverview,
        cameraPos: camera.position,
        activeDeptId: activeDeptIdRef.current,
      });

      progressAccum += dt;
      if (progressAccum > 0.4) {
        progressAccum = 0;
        setStreamProgress((prev) =>
          prev.loaded === streamStat.loadedTextures && prev.total === streamStat.totalSlots
            ? prev
            : { loaded: streamStat.loadedTextures, total: streamStat.totalSlots }
        );
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      window.clearTimeout(readyTimer);
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('touchstart', onTouchStart);
      dom.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      storeHandles.dispose();
      sceneHandlesRef.current = null;
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [mallPlan, useAccessible2DFallback, isLowEndDevice, getOptimizedImageUrl]);

  const activeDepartment = useMemo<DepartmentDef | null>(
    () => mallPlan.departments.find((d) => d.id === activeDeptId) || null,
    [mallPlan.departments, activeDeptId]
  );

  const activeDeptProducts = useMemo(() => {
    if (!activeDepartment) return [];
    return activeDepartment.products;
  }, [activeDepartment]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  // Accessible / WebGL-Fallback View
  if (useAccessible2DFallback) {
    const fallbackDept = activeDepartment || mallPlan.departments[0];
    const fallbackItems = fallbackDept?.products || [];
    return (
      <div className="h-full overflow-y-auto bg-[#F7F1E5] text-[#2E1E16] p-4 sm:p-6 pb-24">
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="bg-[#2E1E16] text-[#FFFBF2] rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#F5C451]">
                Rappani Mega Mall • {mallPlan.departments.length} Live Departments •{' '}
                {mallPlan.totalRealProducts} Products
              </span>
              <h2 className="text-xl sm:text-2xl font-black mt-0.5">
                Interactive Mall Directory
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {webglSupported && (
                <button
                  type="button"
                  onClick={() => setUseAccessible2DFallback(false)}
                  className="px-4 py-2 rounded-full bg-[#D4AF37] text-[#2E1E16] text-xs font-extrabold cursor-pointer"
                >
                  Enable 3D Mall
                </button>
              )}
              <button
                type="button"
                onClick={() => onSwitchTo2DStore()}
                className="px-4 py-2 rounded-full bg-white/15 text-white text-xs font-bold cursor-pointer"
              >
                Classic Catalog
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {mallPlan.departments.map((dept) => {
              const isSelected = dept.id === fallbackDept?.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setActiveDeptId(dept.id)}
                  className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#2E1E16] text-[#F5C451] border-[#2E1E16]'
                      : 'bg-white text-[#2E1E16] border-[#D4AF37]/30 hover:border-[#D4AF37]'
                  }`}
                >
                  {dept.name} ({dept.products.length})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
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
                <div className="aspect-square bg-[#F3E9D8] rounded-xl p-2.5 mb-2 flex items-center justify-center">
                  <img
                    src={getOptimizedImageUrl(p.image, 360) || 'https://placehold.co/300x300'}
                    alt={p.name}
                    className="w-full h-full object-contain mix-blend-multiply"
                  />
                </div>
                <h4 className="font-bold text-xs line-clamp-2">{p.name}</h4>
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
          isFavorite={selectedProduct3D ? favorites.includes(selectedProduct3D.id) : false}
          onToggleFavorite={onToggleFavorite}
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
            Rappani Store 3D Mega Mall
          </h2>
          <p className="text-xs text-[#6D4C3D] mt-1 font-medium">
            Stocking {mallPlan.displayedIn3DCount} products across {mallPlan.departments.length} departments...
          </p>
          <div className="mt-4 w-48 h-1.5 bg-[#E6D8C0] rounded-full overflow-hidden">
            <div className="h-full w-2/3 bg-[#D4AF37] animate-pulse rounded-full" />
          </div>
        </div>
      )}

      {/* TOP LEFT HUD: Breadcrumbs, Controls, In-Mall Search & Dynamic Department Strip */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto z-20 flex flex-col gap-2 pointer-events-none max-w-[96vw] sm:max-w-2xl">
        {/* Breadcrumb Pill */}
        <div className="flex items-center flex-wrap gap-1 text-[10px] font-bold bg-[#FFFBF2]/90 backdrop-blur-md text-[#6D4C3D] px-3 py-1 rounded-full border border-[#D4AF37]/30 shadow-sm w-fit pointer-events-auto">
          <button
            type="button"
            onClick={enterOverview}
            className="hover:text-[#2E1E16] inline-flex items-center gap-1 cursor-pointer"
          >
            <Home className="w-3 h-3 text-[#C9A227]" />
            <span>Rappani Mall</span>
          </button>
          <ChevronRight className="w-3 h-3 opacity-50" />
          <button
            type="button"
            onClick={viewMode === 'overview' ? enterExploreFree : enterOverview}
            className="hover:text-[#2E1E16] cursor-pointer"
          >
            {viewMode === 'overview' ? 'Mall Overview' : 'Walk Floor'}
          </button>
          {activeDepartment && (
            <>
              <ChevronRight className="w-3 h-3 opacity-50" />
              <span className="text-[#2E1E16] font-extrabold">{activeDepartment.name}</span>
            </>
          )}
          {streamProgress.total > 0 && streamProgress.loaded < streamProgress.total && (
            <span className="ml-2 text-[9px] text-[#C9A227] font-black">
              • Loading shelves {Math.round((streamProgress.loaded / streamProgress.total) * 100)}%
            </span>
          )}
        </div>

        {/* Mode & Search Row */}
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
            onClick={enterEntrance}
            title="Return to Main Glass Entrance"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[#FFFBF2]/95 text-[#2E1E16] border border-[#D4AF37]/30 hover:bg-white shadow-md cursor-pointer"
          >
            <DoorOpen className="w-3.5 h-3.5 text-[#C9A227]" />
            <span className="hidden sm:inline">Entrance</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDirectoryOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[#FFFBF2]/95 text-[#2E1E16] border border-[#D4AF37]/30 hover:bg-white shadow-md cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#C9A227]" />
            <span>All Depts ({mallPlan.departments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchTo2DStore()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[#FFFBF2]/95 text-[#6D4C3D] border border-[#D4AF37]/30 hover:text-[#2E1E16] shadow-md cursor-pointer"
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

        {/* Live 3D Mall Product Search Bar */}
        <div className="relative w-full max-w-sm pointer-events-auto">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-[#6D4C3D]" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              placeholder={`Search ${mallPlan.totalRealProducts} products or jump to aisle...`}
              aria-label="Search products in 3D Mall"
              className="w-full pl-8 pr-8 py-1.5 rounded-full text-xs bg-[#FFFBF2]/95 text-[#2E1E16] placeholder-[#6D4C3D]/60 border border-[#D4AF37]/40 shadow-md focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear 3D search"
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchOpen(false);
                }}
                className="absolute right-2.5 text-[#6D4C3D] hover:text-[#2E1E16] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearchOpen && searchQuery.trim() && (
            <div className="mt-1.5 bg-[#FFFBF2] border border-[#D4AF37]/40 rounded-2xl shadow-2xl max-h-64 overflow-y-auto divide-y divide-[#E6D6BC]/60">
              {searchResults.length === 0 ? (
                <div className="p-3 text-xs text-[#6D4C3D]">
                  No products found matching &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                searchResults.map((prod) => (
                  <div
                    key={prod.id}
                    className="p-2 flex items-center justify-between gap-2 hover:bg-[#F7F1E5]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct3D(prod);
                        setIsSearchOpen(false);
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <img
                        src={getOptimizedImageUrl(prod.image, 80) || 'https://placehold.co/60x60'}
                        alt={prod.name}
                        className="w-8 h-8 rounded-lg object-contain bg-[#F3E9D8] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#2E1E16] truncate">{prod.name}</div>
                        <div className="text-[10px] text-[#6D4C3D]">
                          ₹{prod.price} • {prod.category || 'Store'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => teleportToProductIn3D(prod)}
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#2E1E16] text-[#F5C451] text-[10px] font-bold cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Go to Shelf</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* All Departments Directory Popover */}
        {isDirectoryOpen && (
          <div className="pointer-events-auto bg-[#FFFBF2]/95 backdrop-blur-md border border-[#D4AF37]/45 rounded-2xl p-3 shadow-2xl max-w-lg max-h-60 overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-black text-[#2E1E16]">
                Mall Store Directory ({mallPlan.departments.length} Departments)
              </span>
              <button
                type="button"
                onClick={() => setIsDirectoryOpen(false)}
                className="text-xs font-bold text-[#6D4C3D] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {mallPlan.departments.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => enterDepartment(d.id)}
                  className="text-left p-2 rounded-xl border border-[#D4AF37]/25 hover:border-[#2E1E16] bg-white transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: d.accentHex }}
                    />
                    <span className="text-[11px] font-extrabold text-[#2E1E16] truncate">
                      {d.name}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#6D4C3D] mt-0.5">
                    {d.products.length} products
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dynamic Department Quick Jump Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide max-w-full sm:max-w-xl pointer-events-auto">
          {mallPlan.departments.map((dept) => {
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
                {dept.shortLabel} ({dept.products.length})
              </button>
            );
          })}
        </div>

        {/* Active Department Info Card */}
        {activeDepartment && (
          <div className="max-w-sm bg-[#2E1E16]/90 backdrop-blur-md text-[#FFFBF2] rounded-2xl p-3 border border-[#D4AF37]/40 shadow-xl pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-widest font-bold text-[#F5C451]">
                {activeDepartment.tagline}
              </span>
              <span className="text-[10px] font-bold bg-white/10 px-2 py-0.5 rounded-full">
                {activeDeptProducts.length} Live Items
              </span>
            </div>
            <h3 className="text-sm font-black text-white mt-0.5">{activeDepartment.name}</h3>
            <p className="text-[11px] text-[#E6D6BC] mt-0.5 leading-snug line-clamp-2">
              {activeDepartment.description}
            </p>
          </div>
        )}
      </div>

      {/* TOP RIGHT HUD: Dynamic Top-Down Mall Store Map */}
      <div className="hidden sm:flex flex-col items-end gap-2 absolute top-3 right-3 z-20">
        <div className="bg-[#2E1E16]/90 backdrop-blur-md border border-[#D4AF37]/40 rounded-2xl p-2.5 shadow-xl text-[#FFFBF2] w-48">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#F5C451] mb-1.5">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3 h-3" /> Store Map
            </span>
            <span>{viewMode === 'overview' ? 'MALL ISO' : 'WALK 1ST'}</span>
          </div>
          <div className="relative w-full h-36 bg-[#F7F1E5]/10 rounded-xl border border-white/15 overflow-hidden">
            {/* Central Promenade Axis Indicator */}
            <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-5 bg-[#F5C451]/10 border-x border-[#F5C451]/20" />
            {/* Clickable dynamic departments scaled to exact mall bounds */}
            {mallPlan.departments.map((dept) => {
              const spanX = mallPlan.bounds.maxX - mallPlan.bounds.minX;
              const spanZ = mallPlan.bounds.maxZ - mallPlan.bounds.minZ;
              const leftPct = ((dept.bounds.minX - mallPlan.bounds.minX) / spanX) * 100;
              const widthPct = ((dept.bounds.maxX - dept.bounds.minX) / spanX) * 100;
              const topPct = ((dept.bounds.minZ - mallPlan.bounds.minZ) / spanZ) * 100;
              const heightPct = ((dept.bounds.maxZ - dept.bounds.minZ) / spanZ) * 100;
              const isAct = activeDeptId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  title={`${dept.name} (${dept.products.length})`}
                  onClick={() => enterDepartment(dept.id)}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    borderColor: dept.accentHex,
                  }}
                  className={`absolute rounded text-[7px] font-extrabold border flex items-center justify-center px-0.5 truncate transition-transform cursor-pointer ${
                    isAct
                      ? 'bg-[#F5C451] text-[#2E1E16] z-10 scale-[1.03]'
                      : 'bg-white/15 text-white hover:bg-white/30'
                  }`}
                >
                  {dept.shortLabel.slice(0, 7)}
                </button>
              );
            })}
            {/* Live Player Position & Heading Indicator */}
            {viewMode === 'explore' && (
              <div
                style={{
                  left: `${THREE.MathUtils.clamp(
                    ((playerMini.x - mallPlan.bounds.minX) /
                      (mallPlan.bounds.maxX - mallPlan.bounds.minX)) *
                      100,
                    4,
                    96
                  )}%`,
                  top: `${THREE.MathUtils.clamp(
                    ((playerMini.z - mallPlan.bounds.minZ) /
                      (mallPlan.bounds.maxZ - mallPlan.bounds.minZ)) *
                      100,
                    4,
                    96
                  )}%`,
                  transform: `translate(-50%, -50%) rotate(${-playerMini.yaw}rad)`,
                }}
                className="absolute w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white shadow z-20"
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
              Return to Mall Overview
            </button>
          ) : (
            <div className="mt-1.5 text-[9px] text-[#E6D6BC] text-center">
              {mallPlan.displayedIn3DCount} items on shelves • Click zone
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM LEFT: Interactive Environment Switches + Bag Quick Pill + Shelf Strip */}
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

        {/* Accessible Scrollable Department Products Shelf Strip */}
        {activeDepartment && activeDeptProducts.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide max-w-[90vw] sm:max-w-2xl">
            {activeDeptProducts.slice(0, 40).map((p) => (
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
            {activeDeptProducts.length > 40 && (
              <button
                type="button"
                onClick={() => onSwitchTo2DStore(activeDepartment.name)}
                className="shrink-0 bg-[#2E1E16] text-[#F5C451] rounded-xl px-3 py-2 text-[11px] font-bold shadow-md cursor-pointer"
              >
                +{activeDeptProducts.length - 40} More in Catalog
              </button>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM RIGHT: First-Person Navigation D-Pad & Controls */}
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
        isFavorite={selectedProduct3D ? favorites.includes(selectedProduct3D.id) : false}
        onToggleFavorite={onToggleFavorite}
        getOptimizedImageUrl={getOptimizedImageUrl}
        onClose={() => setSelectedProduct3D(null)}
        onAddQuantityToCart={onAddQuantityToCart}
        onOpenFullDetails={onOpenFullProductDetails}
      />
    </section>
  );
};
