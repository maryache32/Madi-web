"use client";

import { Suspense, useRef, useState, useEffect, useMemo, useCallback } from "react";
import { Canvas, useLoader, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment, ContactShadows, Html } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import * as THREE from "three";
import { motion, AnimatePresence } from "framer-motion";
import {
  ZoomIn,
  Maximize2,
  Box,
  Info,
  X,
  Home,
  Eye,
  Compass,
  Search,
  Layers,
  Navigation,
  ArrowRight,
  MapPin,
} from "lucide-react";

/* ═══════════════════════════════════════════════════════
   Room type colors — used for colored floors, highlights, legend
   ═══════════════════════════════════════════════════════ */

const ROOM_COLORS: Record<string, { fill: string; edge: string; label: string }> = {
  Аудитория:  { fill: "#3b82f6", edge: "#60a5fa", label: "Аудитория" },
  Лифт:       { fill: "#f59e0b", edge: "#fbbf24", label: "Лифт" },
  Лестница:   { fill: "#f97316", edge: "#fb923c", label: "Лестница" },
  Улица:      { fill: "#22c55e", edge: "#4ade80", label: "Улица" },
};

function getRoomCategory(name: string): string {
  if (name.startsWith("Аудитория")) return "Аудитория";
  if (name === "Лифт") return "Лифт";
  if (name === "Лестница") return "Лестница";
  if (name === "Улица" || name.startsWith("Улица")) return "Улица";
  return "Аудитория"; // fallback
}

function getRoomColor(name: string) {
  return ROOM_COLORS[getRoomCategory(name)] || ROOM_COLORS.Аудитория;
}

/* ═══════════════════════════════════════════════════════
   Navigation Graph & A* Pathfinding
   ═══════════════════════════════════════════════════════ */

interface NavNode { id: string; x: number; z: number }
interface NavResult { path: NavNode[]; directions: string[]; distance: number }

/* ═══════════════════════════════════════════════════════
   Navigation — grid-based A* with occupation map
   ═══════════════════════════════════════════════════════ */

interface NavGrid {
  walkable: Uint8Array;   // 0=blocked, 1=walkable corridor
  cols: number;
  rows: number;
  cellSize: number;
  bxMin: number; bzMin: number;
  roomDoors: Map<string, { x: number; z: number }>; // room name → door position
}

function isNavigableRoom(name: string): boolean {
  if (name === "Улица" || name === "Улица001") return false;
  if (name === "Аудитория") return false;
  return true;
}

/**
 * Manually-defined corridor zones based on floor plan analysis.
 * Each zone: [xMin, zMin, xMax, zMax] in world coordinates.
 * ONLY these zones are walkable — everything else is wall.
 */
const CORRIDOR_ZONES: [number, number, number, number][] = [
  // ═══ Main corridor (right side) — runs along building length ═══
  [0.165, -2.85, 0.395, -1.40],
  [0.165, -1.35, 0.395, 0.00],
  [0.165, 0.05, 0.395, 1.30],
  [0.165, 1.35, 0.395, 2.85],

  // ═══ Entrance hall (z: -2.85 to -1.91) ═══
  [-0.82, -2.85, -0.35, -1.91],
  [-0.35, -2.85, 0.165, -1.91],

  // ═══ Left labyrinth (z: -2.10 to 1.20) ═══
  // Central vertical passage
  [-0.09, -2.10, 0.165, -0.50],
  [-0.06, -0.50, 0.165, 1.20],

  // Far left vertical passage (128/132/133 area)
  [-0.76, -1.91, -0.29, -0.50],
  [-0.76, -0.50, -0.30, 1.20],

  // Middle vertical passage (129/131 area)
  [-0.29, -1.91, -0.06, -0.50],
  [-0.30, -0.50, -0.06, 1.20],

  // Horizontal connectors between vertical passages
  [-0.29, -1.63, -0.06, -1.41],
  [-0.76, -1.41, -0.06, -1.20],
  [-0.29, -1.20, -0.06, -0.50],
  [-0.76, -0.50, -0.06, -0.50],

  // ═══ Lobby / stairwell / elevator area ═══
  [-0.82, 1.20, 0.165, 1.54],
  [-0.82, 1.54, -0.33, 1.90],
  [-0.33, 1.54, 0.165, 2.30],

  // ═══ Left upper corridor (z: 1.54 to 2.85) ═══
  [-0.33, 2.30, 0.040, 2.56],
  [-0.33, 1.54, 0.165, 2.85],
];

/**
 * Build walkability grid using ONLY manually-defined corridor zones.
 */
function buildNavGrid(planes: FloorPlane[]): NavGrid {
  const BX_MIN = -0.85, BX_MAX = 0.85;
  const BZ_MIN = -2.90, BZ_MAX = 2.85;
  const CELL = 0.01;
  const COLS = Math.ceil((BX_MAX - BX_MIN) / CELL);
  const ROWS = Math.ceil((BZ_MAX - BZ_MIN) / CELL);

  const walkable = new Uint8Array(COLS * ROWS);

  // Mark corridor zones as walkable
  for (const [xMin, zMin, xMax, zMax] of CORRIDOR_ZONES) {
    const c1 = Math.max(0, Math.floor((xMin - BX_MIN) / CELL));
    const c2 = Math.min(COLS - 1, Math.ceil((xMax - BX_MIN) / CELL));
    const r1 = Math.max(0, Math.floor((zMin - BZ_MIN) / CELL));
    const r2 = Math.min(ROWS - 1, Math.ceil((zMax - BZ_MIN) / CELL));
    for (let row = r1; row <= r2; row++)
      for (let col = c1; col <= c2; col++)
        walkable[row * COLS + col] = 1;
  }

  // Cut out room interiors
  for (const p of planes) {
    if (p.name === "Улица" || p.name === "Улица001") continue;
    const l = Math.max(0, Math.floor((p.center.x - p.size.x / 2 - BX_MIN) / CELL));
    const r = Math.min(COLS - 1, Math.ceil((p.center.x + p.size.x / 2 - BX_MIN) / CELL));
    const t = Math.max(0, Math.floor((p.center.z - p.size.z / 2 - BZ_MIN) / CELL));
    const b = Math.min(ROWS - 1, Math.ceil((p.center.z + p.size.z / 2 - BZ_MIN) / CELL));
    for (let row = t; row <= b; row++)
      for (let col = l; col <= r; col++)
        walkable[row * COLS + col] = 0;
  }

  // Keep only largest connected component
  const comp = new Int32Array(COLS * ROWS).fill(-1);
  const compSizes: number[] = [];
  let compId = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const idx = row * COLS + col;
      if (!walkable[idx] || comp[idx] >= 0) continue;
      const queue: number[] = [idx]; comp[idx] = compId; let size = 0, qi = 0;
      while (qi < queue.length) {
        const ci = queue[qi++]; size++;
        const cr = (ci / COLS) | 0, cc = ci % COLS;
        for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nc = cc+dc, nr = cr+dr;
          if (nc<0||nc>=COLS||nr<0||nr>=ROWS) continue;
          const ni = nr*COLS+nc;
          if (!walkable[ni]||comp[ni]>=0) continue;
          comp[ni]=compId; queue.push(ni);
        }
      }
      compSizes.push(size); compId++;
    }
  }
  let mainComp = 0;
  for (let i = 1; i < compSizes.length; i++) if (compSizes[i] > compSizes[mainComp]) mainComp = i;
  for (let i = 0; i < COLS*ROWS; i++) {
    if (walkable[i] && comp[i] !== mainComp) walkable[i] = 0;
  }

  // Room door positions
  const roomDoors = new Map<string, { x: number; z: number }>();
  for (const p of planes) {
    if (!isNavigableRoom(p.name)) continue;
    if (p.center.x > 0.4) {
      roomDoors.set(p.name, { x: p.center.x - p.size.x / 2 + 0.01, z: p.center.z });
    } else {
      roomDoors.set(p.name, { x: p.center.x + p.size.x / 2 - 0.01, z: p.center.z });
    }
  }

  if (typeof window !== "undefined") {
    (window as any).__navGrid = { walkable, cols: COLS, rows: ROWS, cellSize: CELL, bxMin: BX_MIN, bzMin: BZ_MIN, compSizes, mainComp, roomDoors: Object.fromEntries(roomDoors) };
  }

  const walkCount = walkable.reduce((a, v) => a + v, 0);
  console.log(`[NavGrid] ${COLS}x${ROWS}, ${walkCount} walkable, ${compSizes.length} components`);

  return { walkable, cols: COLS, rows: ROWS, cellSize: CELL, bxMin: BX_MIN, bzMin: BZ_MIN, roomDoors };
}

/** Binary min-heap for efficient A* */
class MinHeap<T> {
  private h: { item: T; p: number }[] = [];
  push(item: T, priority: number) { this.h.push({ item: item, p: priority }); this._up(this.h.length - 1); }
  pop(): T | undefined {
    if (!this.h.length) return undefined;
    const top = this.h[0];
    const last = this.h.pop()!;
    if (this.h.length) { this.h[0] = last; this._down(0); }
    return top.item;
  }
  get size() { return this.h.length; }
  private _up(i: number) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.h[i].p >= this.h[p].p) break;
      [this.h[i], this.h[p]] = [this.h[p], this.h[i]]; i = p;
    }
  }
  private _down(i: number) {
    const n = this.h.length;
    while (true) {
      let s = i; const l = 2 * i + 1, r = 2 * i + 2;
      if (l < n && this.h[l].p < this.h[s].p) s = l;
      if (r < n && this.h[r].p < this.h[s].p) s = r;
      if (s === i) break;
      [this.h[i], this.h[s]] = [this.h[s], this.h[i]]; i = s;
    }
  }
}

/** Find nearest walkable cell to a world position */
function nearestWalkable(grid: NavGrid, wx: number, wz: number): [number, number] | null {
  const sc = Math.round((wx - grid.bxMin) / grid.cellSize);
  const sr = Math.round((wz - grid.bzMin) / grid.cellSize);
  // Search outward in expanding rings
  for (let rad = 0; rad < 50; rad++) {
    for (let dc = -rad; dc <= rad; dc++) {
      for (let dr = -rad; dr <= rad; dr++) {
        if (rad > 0 && Math.abs(dc) !== rad && Math.abs(dr) !== rad) continue;
        const c = sc + dc, r = sr + dr;
        if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) continue;
        if (grid.walkable[r * grid.cols + c]) return [c, r];
      }
    }
  }
  return null;
}

/** Run A* on the walkability grid */
function gridAStar(grid: NavGrid, startCell: [number, number], endCell: [number, number]): [number, number][] | null {
  const { walkable, cols, rows, cellSize, bxMin, bzMin } = grid;
  const si = startCell[1] * cols + startCell[0];
  const ei = endCell[1] * cols + endCell[0];

  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const cameFrom = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);

  gScore[si] = 0;
  const h = (idx: number) => {
    const c = idx % cols, r = (idx / cols) | 0;
    const ec = endCell[0], er = endCell[1];
    return Math.hypot(c - ec, r - er);
  };

  const open = new MinHeap<number>();
  open.push(si, h(si));

  const dirs: [number, number, number][] = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
  ];

  let iterations = 0;
  while (open.size > 0 && iterations < 500000) {
    iterations++;
    const ci = open.pop()!;
    if (ci === ei) {
      // Reconstruct path
      const path: [number, number][] = [];
      let n: number = ci;
      while (n >= 0) { path.unshift([n % cols, (n / cols) | 0]); n = cameFrom[n]; }
      return path;
    }
    if (closed[ci]) continue;
    closed[ci] = 1;

    const cr = (ci / cols) | 0, cc = ci % cols;
    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc, nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const ni = nr * cols + nc;
      if (!walkable[ni] || closed[ni]) continue;
      // For diagonal movement, check that both adjacent cells are walkable
      if (dc !== 0 && dr !== 0) {
        if (!walkable[cr * cols + (cc + dc)] || !walkable[(cr + dr) * cols + cc]) continue;
      }
      const ng = gScore[ci] + cost;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        cameFrom[ni] = ci;
        open.push(ni, ng + h(ni));
      }
    }
  }
  return null; // no path
}

/** Douglas-Peucker path simplification */
function simplifyPath(path: [number, number][], epsilon: number): [number, number][] {
  if (path.length <= 2) return path;
  let maxDist = 0, maxIdx = 0;
  const first = path[0], last = path[path.length - 1];
  for (let i = 1; i < path.length - 1; i++) {
    const d = pointLineDistance(path[i], first, last);
    if (d > maxDist) { maxDist = d; maxIdx = i; }
  }
  if (maxDist > epsilon) {
    const left = simplifyPath(path.slice(0, maxIdx + 1), epsilon);
    const right = simplifyPath(path.slice(maxIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function pointLineDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}

/** Grid cell to world coordinates */
function cellToWorld(grid: NavGrid, cell: [number, number]): { x: number; z: number } {
  return {
    x: grid.bxMin + (cell[0] + 0.5) * grid.cellSize,
    z: grid.bzMin + (cell[1] + 0.5) * grid.cellSize,
  };
}

/** Find route between two rooms using grid-based A* */
function findRoute(grid: NavGrid, fromRoom: string, toRoom: string): NavResult | null {
  const doorA = grid.roomDoors.get(fromRoom);
  const doorB = grid.roomDoors.get(toRoom);
  if (!doorA || !doorB) return null;

  // Find nearest walkable cells to each room's door
  const cellA = nearestWalkable(grid, doorA.x, doorA.z);
  const cellB = nearestWalkable(grid, doorB.x, doorB.z);
  if (!cellA || !cellB) {
    console.warn(`[NavGrid] No walkable cell near door for ${!cellA ? fromRoom : toRoom}`);
    return null;
  }

  // Run A* on the grid
  const gridPath = gridAStar(grid, cellA, cellB);
  if (!gridPath) {
    console.warn(`[NavGrid] No path from ${fromRoom} to ${toRoom}`);
    return null;
  }

  // Simplify path (epsilon = 3 cells = 3cm)
  const simplified = simplifyPath(gridPath, 3);

  // Convert to world coordinates and NavNode[]
  const path: NavNode[] = [
    { id: "start", x: doorA.x, z: doorA.z }, // Start at room center
    ...simplified.map((cell, i) => {
      const w = cellToWorld(grid, cell);
      return { id: `c${i}`, x: w.x, z: w.z };
    }),
    { id: "end", x: doorB.x, z: doorB.z }, // End at room center
  ];

  // Calculate distance
  let dist = 0;
  for (let i = 1; i < path.length; i++) {
    dist += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  }

  // Generate directions
  const dirs: string[] = [];
  dirs.push(`🚶 Выйдите из «${fromRoom}»`);

  const startRight = doorA.x > 0;
  const endRight = doorB.x > 0;

  if (startRight !== endRight) {
    dirs.push(`↔️ Перейдите на другую сторону коридора`);
  }

  const corridorDist = Math.abs(doorA.z - doorB.z);
  if (corridorDist > 0.3) {
    const goingDown = doorB.z < doorA.z;
    const meters = Math.round(corridorDist * 12);
    dirs.push(`${goingDown ? "⬇️" : "⬆️"} Идите по коридору ~${meters} м`);
  }

  if (endRight) dirs.push(`↪️ «${toRoom}» будет справа`);
  else dirs.push(`↩️ «${toRoom}» будет слева`);

  dirs.push(`📍 Вы пришли в «${toRoom}»`);

  return { path, directions: dirs, distance: dist };
}

/* ═══════════════════════════════════════════════════════
   Nav Debug Overlay — renders walkability grid on floor
   ═══════════════════════════════════════════════════════ */

function NavDebugOverlay() {
  const meshRef = useRef<THREE.Mesh>(null!);
  const { scene } = useThree();
  const [gridData, setGridData] = useState<any>(null);

  useEffect(() => {
    // Poll for grid data since it's set from outside React
    const iv = setInterval(() => {
      const data = (window as any).__navGrid;
      if (data) { setGridData(data); clearInterval(iv); }
    }, 100);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (!gridData || !meshRef.current) return;

    const { walkable, cols, rows, cellSize, bxMin, bzMin } = gridData;
    const canvas = document.createElement("canvas");
    const scale = 4;
    canvas.width = Math.ceil(cols / scale);
    canvas.height = Math.ceil(rows / scale);
    const ctx = canvas.getContext("2d")!;
    const imgData = ctx.createImageData(canvas.width, canvas.height);

    for (let py = 0; py < canvas.height; py++) {
      for (let px = 0; px < canvas.width; px++) {
        const gc = Math.floor(px * scale);
        const gr = Math.floor(py * scale);
        const idx = gr * cols + gc;
        const pi = (py * canvas.width + px) * 4;
        if (walkable[idx]) {
          imgData.data[pi] = 20; imgData.data[pi + 1] = 200; imgData.data[pi + 2] = 80; imgData.data[pi + 3] = 200;
        } else {
          imgData.data[pi] = 30; imgData.data[pi + 1] = 30; imgData.data[pi + 2] = 40; imgData.data[pi + 3] = 100;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;

    const mat = meshRef.current.material as THREE.MeshBasicMaterial;
    mat.map = texture;
    mat.needsUpdate = true;

    meshRef.current.position.set(
      bxMin + (cols * cellSize) / 2,
      0.018,
      bzMin + (rows * cellSize) / 2
    );
    meshRef.current.scale.set(cols * cellSize, 1, rows * cellSize);

    return () => { texture.dispose(); };
  }, [gridData, scene]);

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/* ═══════════════════════════════════════════════════════
   Types
   ═══════════════════════════════════════════════════════ */

type CameraPreset = "default" | "top" | "front" | "isometric";

interface PresetDef {
  position: [number, number, number];
  target: [number, number, number];
  label: string;
  icon: React.ReactNode;
}

const PRESETS: Record<CameraPreset, PresetDef> = {
  default:   { position: [3.08, 2.21, 1.73], target: [0, 0, 0],   label: "Обзор",     icon: <Home className="h-3.5 w-3.5" /> },
  top:       { position: [0, 10, 0.01],      target: [0, 0, 0],   label: "Сверху",    icon: <Compass className="h-3.5 w-3.5" /> },
  front:     { position: [0, 3, 8],          target: [0, 0.5, 0], label: "Спереди",  icon: <Eye className="h-3.5 w-3.5" /> },
  isometric: { position: [-7, 5, 5],         target: [0, 0.5, 0], label: "Изометрия", icon: <Box className="h-3.5 w-3.5" /> },
};

/** A floor-plane detected from a пол_* mesh in the GLB. */
export interface FloorPlane {
  name: string;
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  size: THREE.Vector3;   // width, height (z-extent), 0
}

/* ═══════════════════════════════════════════════════════
   Camera bridge — inside Canvas, writes camera to a ref
   so DOM-level code can use it for raycasting / projection
   ═══════════════════════════════════════════════════════ */

function CameraBridge({ target }: { target: React.RefObject<THREE.Camera | null> }) {
  const { camera } = useThree();
  useEffect(() => {
    (target as React.MutableRefObject<THREE.Camera | null>).current = camera;
  }, [camera, target]);
  return null;
}

/* ═══════════════════════════════════════════════════════
   Colored floor overlay — renders semi-transparent
   colored quads on each room's пол_* mesh
   ═══════════════════════════════════════════════════════ */

function ColoredFloors({ planes }: { planes: FloorPlane[] }) {
  const meshesRef = useRef<THREE.Group>(null!);

  const items = useMemo(() => {
    return planes.map((p) => {
      const cat = getRoomCategory(p.name);
      const colors = ROOM_COLORS[cat] || ROOM_COLORS.Аудитория;
      return { plane: p, colors, cat };
    });
  }, [planes]);

  return (
    <group ref={meshesRef}>
      {items.map(({ plane, colors }, i) => {
        const y = plane.center.y + 0.005;
        return (
          <mesh
            key={i}
            position={[plane.center.x, y, plane.center.z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[plane.size.x - 0.02, plane.size.z - 0.02]} />
            <meshStandardMaterial
              color={colors.fill}
              transparent
              opacity={0.12}
              depthWrite={false}
              side={THREE.DoubleSide}
              roughness={0.8}
              metalness={0.1}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   GLB Model — loads, scales, detects пол_* floor planes
   ═══════════════════════════════════════════════════════ */

function Model({
  url,
  onLoaded,
  onFloorPlanesDetected,
}: {
  url: string;
  onLoaded?: () => void;
  onFloorPlanesDetected?: (planes: FloorPlane[]) => void;
}) {
  const gltf = useLoader(GLTFLoader, url, (loader) => {
    const draco = new DRACOLoader();
    draco.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
    loader.setDRACOLoader(draco);
  });

  const group = useRef<THREE.Group>(null!);

  useEffect(() => {
    if (!group.current) return;

    // Auto-scale to fit ~5 units
    const box = new THREE.Box3().setFromObject(group.current);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = maxDim > 0 ? 5 / maxDim : 1;

    group.current.position.sub(center.multiplyScalar(scale));
    group.current.scale.setScalar(scale);

    // After scale, detect пол_* floor planes
    if (onFloorPlanesDetected) {
      requestAnimationFrame(() => {
        group.current.updateMatrixWorld(true);
        const planes: FloorPlane[] = [];

        group.current.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const name = child.name || "";
          if (!/^пол_/i.test(name)) return;

          // Make mesh invisible but keep it raycastable
          child.material = new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: THREE.DoubleSide,
          });

          const bbox = new THREE.Box3().setFromObject(child);
          const fpCenter = bbox.getCenter(new THREE.Vector3());
          const fpSize = bbox.getSize(new THREE.Vector3());

          const rawName = name.replace(/^пол_/i, "");
          const audMatch = rawName.match(/аудитория[\s_]*(\d+\S*)/i);
          let displayName: string;
          if (audMatch && /л/i.test(audMatch[1])) {
            // Only keep number if it contains "л" (e.g. "101л", "128л")
            displayName = `Аудитория ${audMatch[1]}`;
          } else if (/аудитория/i.test(rawName)) {
            displayName = "Аудитория";
          } else if (/^лифт\d*$/i.test(rawName)) {
            displayName = "Лифт";
          } else if (/^лестница\d*$/i.test(rawName)) {
            displayName = "Лестница";
          } else {
            displayName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
          }
          planes.push({
            name: displayName,
            mesh: child,
            center: fpCenter,
            size: fpSize,
          });
        });

        // Fallback: if no пол_* planes, try empties
        if (planes.length === 0) {
          group.current.traverse((child) => {
            const name = child.name || "";
            if (!/аудитория/i.test(name)) return;
            const wp = new THREE.Vector3();
            child.getWorldPosition(wp);
            const displayName = name.replace(/[\s_]*аудитория$/i, "").trim();
            planes.push({
              name: displayName,
              mesh: null as any,
              center: wp,
              size: new THREE.Vector3(0.6, 0, 0.6),
            });
          });
        }

        if (planes.length > 0) {
          console.log(`[ModelViewer] Detected ${planes.length} floor planes:`, planes.map(p => p.name));
          console.table(planes.map(p => ({ name: p.name, x: +p.center.x.toFixed(2), z: +p.center.z.toFixed(2), w: +p.size.x.toFixed(2), d: +p.size.z.toFixed(2) })));
          if (typeof window !== "undefined") (window as any).__planes = planes;

          // Dump ALL mesh geometry for corridor analysis
          if (typeof window !== "undefined") {
            const allMeshes: any[] = [];
            group.current.traverse((child) => {
              if (!(child instanceof THREE.Mesh)) return;
              const box = new THREE.Box3().setFromObject(child);
              const sz = new THREE.Vector3(); box.getSize(sz);
              const ct = new THREE.Vector3(); box.getCenter(ct);
              allMeshes.push({
                name: child.name,
                cx: +ct.x.toFixed(3), cy: +ct.y.toFixed(3), cz: +ct.z.toFixed(3),
                w: +sz.x.toFixed(3), h: +sz.y.toFixed(3), d: +sz.z.toFixed(3),
                floor: ct.y < 0.05 && sz.y < 0.5,
              });
            });
            (window as any).__allMeshes = allMeshes;
          }

          onFloorPlanesDetected(planes);
        } else {
          const names: string[] = [];
          group.current.traverse((child) => {
            const type = child.type || "unknown";
            const name = child.name || "(unnamed)";
            const isMesh = child instanceof THREE.Mesh;
            names.push(`${type}: "${name}"${isMesh ? " [MESH]" : ""}`);
          });
          console.log(`[ModelViewer] No floor planes found. All objects:`, names);
          if (typeof window !== "undefined") (window as any).__modelDebug = names;
          onFloorPlanesDetected([]);
        }
      });
    }

    onLoaded?.();
  }, [gltf, onLoaded, onFloorPlanesDetected]);

  // Improve materials on non-floor-plane meshes
  useEffect(() => {
    if (!group.current) return;
    group.current.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (/^пол_/i.test(child.name || "")) return;

      child.castShadow = true;
      child.receiveShadow = true;

      // Upgrade materials to MeshStandardMaterial if they're basic
      const mat = child.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.roughness = Math.max(mat.roughness, 0.6);
        mat.metalness = Math.min(mat.metalness, 0.15);
      } else if (mat instanceof THREE.MeshLambertMaterial || mat instanceof THREE.MeshPhongMaterial || mat instanceof THREE.MeshBasicMaterial) {
        const oldColor = (mat as any).color ? (mat as any).color.clone() : new THREE.Color(0xcccccc);
        child.material = new THREE.MeshStandardMaterial({
          color: oldColor,
          roughness: 0.7,
          metalness: 0.05,
          side: (mat as any).side || THREE.FrontSide,
        });
      }
    });
  }, [gltf]);

  return (
    <group ref={group}>
      <primitive object={gltf.scene} />
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   Room hover hook (DOM-level, outside Canvas)
   ═══════════════════════════════════════════════════════ */

function useRoomHover(
  cameraRef: React.RefObject<THREE.Camera | null>,
  floorPlanes: FloorPlane[],
): FloorPlane | null {
  const [hovered, setHovered] = useState<FloorPlane | null>(null);
  const planesRef = useRef(floorPlanes);
  const hoveredRef = useRef(hovered);
  planesRef.current = floorPlanes;
  hoveredRef.current = hovered;

  useEffect(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) return;

    const raycaster = new THREE.Raycaster();

    const onMove = (e: PointerEvent) => {
      const cam = cameraRef.current;
      if (!cam) return;
      if (planesRef.current.length === 0) return;

      const rect = canvas.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        cam,
      );

      const meshPlanes = planesRef.current.filter(p => p.mesh);
      if (meshPlanes.length > 0) {
        const meshes = meshPlanes.map(p => p.mesh);
        const intersects = raycaster.intersectObjects(meshes, false);

        if (intersects.length > 0) {
          const hitMesh = intersects[0].object as THREE.Mesh;
          const plane = meshPlanes.find(p => p.mesh === hitMesh) || null;
          if (plane !== hoveredRef.current) {
            setHovered(plane);
            canvas.style.cursor = plane ? "pointer" : "";
          }
          return;
        }
      }

      const emptyPlanes = planesRef.current.filter(p => !p.mesh);
      if (emptyPlanes.length > 0) {
        const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const hit = new THREE.Vector3();
        if (!raycaster.ray.intersectPlane(ground, hit)) {
          if (hoveredRef.current) setHovered(null);
          return;
        }

        let nearest: FloorPlane | null = null;
        let best = Infinity;
        for (const p of emptyPlanes) {
          const d = Math.hypot(hit.x - p.center.x, hit.z - p.center.z);
          if (d < 0.6 && d < best) {
            nearest = p;
            best = d;
          }
        }

        if (nearest !== hoveredRef.current) {
          setHovered(nearest);
          canvas.style.cursor = nearest ? "pointer" : "";
        }
        return;
      }

      if (hoveredRef.current) {
        setHovered(null);
        canvas.style.cursor = "";
      }
    };

    const onLeave = () => {
      if (hoveredRef.current) {
        setHovered(null);
        canvas.style.cursor = "";
      }
    };

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [cameraRef]);

  return hovered;
}

/* ═══════════════════════════════════════════════════════
   Room highlight — precise rectangular glow with
   pulsating fill + bright edges + outer glow ring
   ═══════════════════════════════════════════════════════ */

function RoomHighlight({ plane, visible }: { plane: FloorPlane | null; visible: boolean }) {
  const fillRef = useRef<THREE.Mesh>(null!);
  const colors = plane ? getRoomColor(plane.name) : ROOM_COLORS.Аудитория;
  const edgeGeo = useMemo(() => {
    if (!plane) return null;
    return new THREE.EdgesGeometry(new THREE.PlaneGeometry(plane.size.x + 0.02, plane.size.z + 0.02));
  }, [plane]);

  useFrame(() => {
    if (!fillRef.current || !visible) return;
    const t = Date.now() * 0.003;
    const mat = fillRef.current.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.25 + Math.sin(t) * 0.1;
  });

  if (!plane || !edgeGeo) return null;

  const { center, size } = plane;
  const y = center.y + 0.012;

  return (
    <group visible={visible}>
      {/* Main fill — pulsating */}
      <mesh ref={fillRef} position={[center.x, y, center.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size.x, size.z]} />
        <meshBasicMaterial color={colors.fill} transparent opacity={0.25} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {/* Edge border — bright */}
      <lineSegments position={[center.x, y + 0.003, center.z]} rotation={[-Math.PI / 2, 0, 0]} geometry={edgeGeo}>
        <lineBasicMaterial color={colors.edge} transparent opacity={1} linewidth={2} />
      </lineSegments>
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   Smooth camera with preset transitions
   ═══════════════════════════════════════════════════════ */

function SmoothCamera({ preset, controlsRef }: { preset: CameraPreset; controlsRef: React.RefObject<any> }) {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(...PRESETS[preset].position));
  const targetLook = useRef(new THREE.Vector3(...PRESETS[preset].target));
  const isAnimating = useRef(false);
  // Detect user interaction to stop animation
  const userInteracted = useRef(false);

  useEffect(() => {
    targetPos.current.set(...PRESETS[preset].position);
    targetLook.current.set(...PRESETS[preset].target);
    userInteracted.current = false;
    isAnimating.current = true;
  }, [preset]);

  // Listen for user-driven control changes (rotate / pan / zoom)
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const onStart = () => { userInteracted.current = true; };
    ctrl.addEventListener("start", onStart);
    return () => ctrl.removeEventListener("start", onStart);
  }, []);

  useFrame(() => {
    if (!controlsRef.current) return;
    if (!isAnimating.current) return;
    if (userInteracted.current) {
      // User grabbed controls — stop animation, let OrbitControls take over
      isAnimating.current = false;
      return;
    }
    camera.position.lerp(targetPos.current, 0.08);
    controlsRef.current.target.lerp(targetLook.current, 0.08);
    if (camera.position.distanceTo(targetPos.current) < 0.03) isAnimating.current = false;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      maxPolarAngle={Math.PI / 2.05}
      minPolarAngle={0.1}
      maxDistance={4.86}
      minDistance={1.5}
      enableDamping
      dampingFactor={0.08}
      enablePan
      panSpeed={0.8}
      rotateSpeed={0.6}
      zoomSpeed={1.0}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
    />
  );
}

/* ═══════════════════════════════════════════════════════
   Map overlay — renders 2D floor plan as texture
   ═══════════════════════════════════════════════════════ */

function MapOverlay({ planes, visible }: { planes: FloorPlane[]; visible: boolean }) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!visible || planes.length === 0) return;
    const loader = new THREE.TextureLoader();
    loader.load(
      "/map-overlay.png",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        setTexture(tex);
      },
      undefined,
      () => { /* ignore load error */ }
    );
  }, [visible, planes.length]);

  // Compute bounding box from planes to size the overlay
  const { width, depth, offsetX, offsetZ } = useMemo(() => {
    if (planes.length === 0) return { width: 1, depth: 1, offsetX: 0, offsetZ: 0 };
    const minX = Math.min(...planes.map(p => p.center.x - p.size.x / 2));
    const maxX = Math.max(...planes.map(p => p.center.x + p.size.x / 2));
    const minZ = Math.min(...planes.map(p => p.center.z - p.size.z / 2));
    const maxZ = Math.max(...planes.map(p => p.center.z + p.size.z / 2));
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const offsetX = (minX + maxX) / 2;
    const offsetZ = (minZ + maxZ) / 2;
    return { width: width || 1, depth: depth || 1, offsetX, offsetZ };
  }, [planes]);

  if (!texture || !visible) return null;

  // Determine orientation — check if model is wider along X or Z
  // The 2D map has the long corridor horizontal; align accordingly
  const y = -0.48;
  const pad = 0.5;

  return (
    <mesh position={[offsetX, y, offsetZ]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[width + pad, depth + pad]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={0.85}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function CameraCoords({ cameraRef, targetRef, anglesRef }: {
  cameraRef: React.RefObject<THREE.Camera | null>;
  targetRef: React.RefObject<THREE.Vector3>;
  anglesRef: React.RefObject<{ azimuth: number; polar: number; distance: number }>;
}) {
  const _sph = useMemo(() => new THREE.Spherical(), []);
  const _vec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const cam = cameraRef.current;
    if (cam) {
      const p = cam.position;
      targetRef.current.set(p.x, p.y, p.z);
      _vec.set(p.x, p.y, p.z);
      _sph.setFromVector3(_vec);
      anglesRef.current = {
        azimuth: Math.round(THREE.MathUtils.radToDeg(_sph.theta) * 10) / 10,
        polar: Math.round(THREE.MathUtils.radToDeg(_sph.phi) * 10) / 10,
        distance: Math.round(_sph.radius * 100) / 100,
      };
    }
  });
  return null;
}

/* ═══════════════════════════════════════════════════════
   Nav Path Visual — renders route on the floor inside Canvas
   ═══════════════════════════════════════════════════════ */

function NavPathVisual({ waypoints }: { waypoints: THREE.Vector3[] }) {
  const groupRef = useRef<THREE.Group>(null!);
  const markerRef = useRef<THREE.Mesh>(null!);

  // Build polyline from waypoints
  const { lineGeo, dotsGeo } = useMemo(() => {
    if (waypoints.length < 2) return { lineGeo: null, dotsGeo: null };
    const pts = waypoints.map(p => new THREE.Vector3(p.x, 0.015, p.z));

    // Line geometry
    const vertices: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      vertices.push(pts[i].x, 0.015, pts[i].z, pts[i + 1].x, 0.015, pts[i + 1].z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));

    // Dot markers at each waypoint
    const dg = new THREE.BufferGeometry();
    const dotVerts: number[] = [];
    for (const p of pts) dotVerts.push(p.x, 0.02, p.z);
    dg.setAttribute("position", new THREE.Float32BufferAttribute(dotVerts, 3));

    return { lineGeo: lg, dotsGeo: dg };
  }, [waypoints]);

  useFrame(() => {
    if (markerRef.current) {
      const m = markerRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.65 + Math.sin(Date.now() * 0.004) * 0.25;
    }
  });

  if (!lineGeo || waypoints.length < 2) return null;

  const start = waypoints[0];
  const end = waypoints[waypoints.length - 1];

  return (
    <group ref={groupRef}>
      {/* Path line */}
      <lineSegments geometry={lineGeo}>
        <lineBasicMaterial color="#ef4444" linewidth={2} />
      </lineSegments>
      {/* Animated dot at end */}
      <mesh ref={markerRef} position={[end.x, 0.02, end.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.04, 16]} />
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {/* Start marker (green ring) */}
      <mesh position={[start.x, 0.025, start.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.05, 0.08, 20]} />
        <meshBasicMaterial color="#22c55e" transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {/* End marker (red ring) */}
      <mesh position={[end.x, 0.025, end.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.05, 0.08, 20]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   Scene (inside Canvas)
   ═══════════════════════════════════════════════════════ */

function Scene({
  url,
  cameraPreset,
  cameraRef,
  onLoaded,
  onFloorPlanesDetected,
  hoveredPlane,
  detectedPlanes,
  loaded,
  cameraPositionRef,
  cameraAnglesRef,
  navPath,
  showDebug,
}: {
  url: string;
  cameraPreset: CameraPreset;
  cameraRef: React.RefObject<THREE.Camera | null>;
  onLoaded?: () => void;
  onFloorPlanesDetected?: (planes: FloorPlane[]) => void;
  hoveredPlane: FloorPlane | null;
  detectedPlanes: FloorPlane[];
  loaded: boolean;
  cameraPositionRef: React.RefObject<THREE.Vector3>;
  cameraAnglesRef: React.RefObject<{ azimuth: number; polar: number; distance: number }>;
  navPath: THREE.Vector3[] | null;
  showDebug: boolean;
}) {
  const orbitControlsRef = useRef<any>(null);
  return (
    <>
      <color attach="background" args={["#070b14"]} />
      <Environment preset="city" environmentIntensity={0.3} />

      {/* Lighting — warm key + cool fill + rim */}
      <ambientLight intensity={0.4} color="#4466aa" />
      <hemisphereLight args={["#8899cc", "#332211", 0.4]} />
      <directionalLight
        position={[8, 12, 6]} intensity={2.5} color="#ffeedd" castShadow
        shadow-mapSize-width={1024} shadow-mapSize-height={1024}
        shadow-camera-far={50} shadow-camera-left={-15} shadow-camera-right={15}
        shadow-camera-top={15} shadow-camera-bottom={-15}
        shadow-bias={-0.001}
      />
      <directionalLight position={[-6, 8, -4]} intensity={0.6} color="#8899ff" />
      <directionalLight position={[0, 6, -10]} intensity={0.4} color="#ffccaa" />

      <Suspense fallback={
        <Html center>
          <div className="flex flex-col items-center gap-3 text-white/50">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-blue-400" />
            <p className="text-sm">Загрузка модели...</p>
          </div>
        </Html>
      }>
        <Model url={url} onLoaded={onLoaded} onFloorPlanesDetected={onFloorPlanesDetected} />
        <ColoredFloors planes={detectedPlanes} />
      </Suspense>

      <CameraBridge target={cameraRef} />
      <CameraCoords cameraRef={cameraRef} targetRef={cameraPositionRef} anglesRef={cameraAnglesRef} />
      <RoomHighlight plane={hoveredPlane} visible={hoveredPlane !== null} />
      {/* gridHelper args={[20, 20, "#1a2a3a", "#0f1520"]} position={[0, -0.49, 0]} /> */}
      <SmoothCamera preset={cameraPreset} controlsRef={orbitControlsRef} />
      {navPath && navPath.length > 1 && <NavPathVisual waypoints={navPath} />}
      {showDebug && <NavDebugOverlay />}
    </>
  );
}

/* ═══════════════════════════════════════════════════════
   Room label — 2D overlay with category color
   ═══════════════════════════════════════════════════════ */

function RoomLabel({
  plane,
  cameraRef,
}: {
  plane: FloorPlane | null;
  cameraRef: React.RefObject<THREE.Camera | null>;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!plane || !cameraRef.current) { setPos(null); return; }

    const canvas = document.querySelector("canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    cam.updateMatrixWorld();

    const v = plane.center.clone().project(cam);
    setPos({
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
    });
  }, [plane, cameraRef]);

  if (!plane || !pos) return null;

  const colors = getRoomColor(plane.name);

  return (
    <motion.div
      initial={{ opacity: 0, y: 5, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.15 }}
      className="pointer-events-none absolute z-20"
      style={{ left: pos.x, top: pos.y - 44, transform: "translateX(-50%)" }}
    >
      <div
        className="rounded-lg border px-3 py-1.5 text-sm font-bold text-white backdrop-blur-md whitespace-nowrap shadow-lg"
        style={{
          borderColor: colors.edge + "66",
          backgroundColor: colors.fill + "33",
          boxShadow: `0 4px 20px ${colors.fill}33, 0 0 0 1px ${colors.fill}11`,
        }}
      >
        {plane.name}
      </div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   Minimap — 2D top-down overview of rooms
   ═══════════════════════════════════════════════════════ */

function Minimap({
  planes,
  hovered,
  onRoomClick,
}: {
  planes: FloorPlane[];
  hovered: FloorPlane | null;
  onRoomClick?: (plane: FloorPlane) => void;
}) {
  if (planes.length === 0) return null;

  // Compute bounding box of all planes
  const minX = Math.min(...planes.map(p => p.center.x - p.size.x / 2));
  const maxX = Math.max(...planes.map(p => p.center.x + p.size.x / 2));
  const minZ = Math.min(...planes.map(p => p.center.z - p.size.z / 2));
  const maxZ = Math.max(...planes.map(p => p.center.z + p.size.z / 2));
  const rangeX = maxX - minX || 1;
  const rangeZ = maxZ - minZ || 1;
  const size = 160;
  const pad = 8;
  const scaleX = (size - pad * 2) / rangeX;
  const scaleZ = (size - pad * 2) / rangeZ;
  const scale = Math.min(scaleX, scaleZ);
  const offsetX = (size - rangeX * scale) / 2 - minX * scale;
  const offsetZ = (size - rangeZ * scale) / 2 - minZ * scale;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="rounded-xl border border-white/[0.08] bg-[#0d1117]/90 backdrop-blur-sm"
      style={{ flexShrink: 0 }}
    >
      {planes.map((p, i) => {
        const colors = getRoomColor(p.name);
        const x = p.center.x * scale + offsetX;
        const z = p.center.z * scale + offsetZ;
        const w = p.size.x * scale;
        const h = p.size.z * scale;
        const isHovered = hovered === p;
        return (
          <rect
            key={i}
            x={x - w / 2}
            y={z - h / 2}
            width={w}
            height={h}
            rx={2}
            fill={isHovered ? colors.fill : colors.fill + "44"}
            stroke={isHovered ? colors.edge : colors.fill + "88"}
            strokeWidth={isHovered ? 2 : 0.5}
            opacity={isHovered ? 1 : 0.7}
            className="cursor-pointer transition-all duration-100"
            onClick={() => onRoomClick?.(p)}
          />
        );
      })}
    </svg>
  );
}

/* ═══════════════════════════════════════════════════════
   Legend — color key for room types
   ═══════════════════════════════════════════════════════ */

function Legend() {
  return (
    <div className="space-y-1">
      {Object.entries(ROOM_COLORS).map(([key, { fill, label }]) => (
        <div key={key} className="flex items-center gap-2 text-[11px]">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: fill }}
          />
          <span className="text-white/50">{label}</span>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   Room search bar
   ═══════════════════════════════════════════════════════ */

function RoomSearch({
  planes,
  onSelect,
}: {
  planes: FloorPlane[];
  onSelect: (plane: FloorPlane | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return planes.filter(p => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [query, planes]);

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5">
        <Search className="h-3.5 w-3.5 text-white/30" />
        <input
          type="text"
          placeholder="Поиск помещения..."
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          className="w-32 bg-transparent text-xs text-white/70 outline-none placeholder:text-white/25"
        />
      </div>
      <AnimatePresence>
        {open && filtered.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.1 }}
            className="absolute left-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#161e2e] shadow-2xl"
            style={{ minWidth: 200 }}
          >
            {filtered.map((p, i) => {
              const colors = getRoomColor(p.name);
              return (
                <button
                  key={i}
                  onMouseDown={() => { onSelect(p); setQuery(p.name); setOpen(false); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-white/60 hover:bg-white/[0.06] hover:text-white transition-colors"
                >
                  <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: colors.fill }} />
                  {p.name}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   Main component
   ═══════════════════════════════════════════════════════ */

export default function ModelViewer() {
  const [showInfo, setShowInfo] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("default");
  const [showPresets, setShowPresets] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [detectedPlanes, setDetectedPlanes] = useState<FloorPlane[]>([]);
  const [selectedPlane, setSelectedPlane] = useState<FloorPlane | null>(null);
  const [navFrom, setNavFrom] = useState("");
  const [navTo, setNavTo] = useState("");
  const [navFromQuery, setNavFromQuery] = useState("");
  const [navToQuery, setNavToQuery] = useState("");
  const [navFromDropdown, setNavFromDropdown] = useState(false);
  const [navToDropdown, setNavToDropdown] = useState(false);
  const [navResult, setNavResult] = useState<NavResult | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const navGridRef = useRef<NavGrid | null>(null);
  const [navPath, setNavPath] = useState<THREE.Vector3[] | null>(null);

  const navigablePlanes = useMemo(() => detectedPlanes.filter(p => isNavigableRoom(p.name)), [detectedPlanes]);

  // Close nav dropdowns on outside click
  useEffect(() => {
    const handler = () => { setNavFromDropdown(false); setNavToDropdown(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const cameraPositionRef = useRef(new THREE.Vector3(3.08, 2.21, 1.73));
  const cameraAnglesRef = useRef({ azimuth: 0, polar: 0, distance: 0 });
  const [camCoords, setCamCoords] = useState({ x: 3.08, y: 2.21, z: 1.73 });
  const [camAngles, setCamAngles] = useState({ azimuth: 0, polar: 0, distance: 0 });

  // Poll camera position for display
  useEffect(() => {
    const interval = setInterval(() => {
      const v = cameraPositionRef.current;
      setCamCoords({ x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) });
      const a = cameraAnglesRef.current;
      setCamAngles({ azimuth: a.azimuth, polar: a.polar, distance: a.distance });
    }, 200);
    return () => clearInterval(interval);
  }, []);

  const modelUrl = useMemo(() => `/floor1.glb?v=${Date.now()}`, []);

  const hoveredPlane = useRoomHover(cameraRef, detectedPlanes);

  // Merge selected + hovered for highlight
  const activePlane = hoveredPlane || selectedPlane;

  const handleLoaded = useCallback(() => setLoaded(true), []);
  const handleFloorPlanesDetected = useCallback((planes: FloorPlane[]) => {
    setDetectedPlanes(planes);
    navGridRef.current = buildNavGrid(planes);
  }, []);

  const handleNavigate = useCallback(() => {
    const g = navGridRef.current;
    if (!g || !navFrom || !navTo) return;
    const result = findRoute(g, navFrom, navTo);
    setNavResult(result);
    if (result) {
      setNavPath(result.path.map(n => new THREE.Vector3(n.x, 0.015, n.z)));
    } else {
      setNavPath(null);
    }
  }, [navFrom, navTo]);

  const handleNavClear = useCallback(() => {
    setNavFrom("");
    setNavTo("");
    setNavFromQuery("");
    setNavToQuery("");
    setNavResult(null);
    setNavPath(null);
  }, []);

  const handleSearchSelect = useCallback((plane: FloorPlane | null) => {
    setSelectedPlane(plane);
    // Auto-clear after 3 seconds
    if (plane) setTimeout(() => setSelectedPlane(null), 3000);
  }, []);

  // Count rooms by category
  const stats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of detectedPlanes) {
      const cat = getRoomCategory(p.name);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [detectedPlanes]);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#070b14]">
      {/* ── Header ── */}
      <div className="flex items-center gap-3 border-b border-white/[0.06] bg-[#070b14]/95 px-4 py-2.5 backdrop-blur-md z-20">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2">
          <Box className="h-4 w-4 text-blue-400" />
          <div>
            <span className="text-sm font-medium text-white/80">3D Модель</span>
            <span className="ml-2 text-xs text-white/30">1 этаж</span>
          </div>
        </div>

        <RoomSearch planes={detectedPlanes} onSelect={handleSearchSelect} />

        {!loaded && (
          <div className="flex items-center gap-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 px-2.5 py-1.5">
            <div className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
            <span className="text-[11px] text-blue-300">Загрузка...</span>
          </div>
        )}

        {loaded && detectedPlanes.length > 0 && (
          <div className="flex items-center gap-2">
            {Object.entries(stats).map(([cat, count]) => {
              const colors = ROOM_COLORS[cat];
              return (
                <div
                  key={cat}
                  className="flex items-center gap-1 rounded-lg border px-2 py-1"
                  style={{
                    borderColor: colors.fill + "33",
                    backgroundColor: colors.fill + "11",
                  }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colors.fill }} />
                  <span className="text-[11px]" style={{ color: colors.fill }}>{count} {cat.toLowerCase() + (count > 1 && cat !== "Улица" ? "" : "")}</span>
                </div>
              );
            })}
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setShowPresets(v => !v)}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/50 transition-all hover:bg-white/[0.08] hover:text-white/70"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Камера
            </button>

            <AnimatePresence>
              {showPresets && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-full z-50 mt-1 w-44 overflow-hidden rounded-xl border border-white/[0.08] bg-[#161e2e] shadow-2xl"
                >
                  {(Object.entries(PRESETS) as [CameraPreset, PresetDef][]).map(([key, p]) => (
                    <button
                      key={key}
                      onClick={() => { setCameraPreset(key); setShowPresets(false); }}
                      className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-sm transition-colors ${
                        cameraPreset === key ? "bg-blue-500/15 text-blue-300" : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      {p.icon} {p.label}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            onClick={() => setShowInfo(v => !v)}
            className="flex items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2 text-white/50 transition-all hover:bg-white/[0.08] hover:text-white/70"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setShowDebug(v => !v)}
            className={`flex items-center justify-center rounded-xl border px-2.5 py-2 text-xs transition-all ${showDebug ? 'border-green-500/40 bg-green-500/10 text-green-400' : 'border-white/[0.08] bg-white/[0.04] text-white/50 hover:bg-white/[0.08]'}`}
          >
           (DBG)
          </button>
        </div>
      </div>

      {/* ── 3D Canvas + side panel ── */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Canvas */}
        <div className="relative flex-1 touch-none">
          <Canvas
            shadows="percentage"
            dpr={[1, 1]}
            gl={{ antialias: false, powerPreference: 'high-performance', stencil: false, depth: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.3 }}
            camera={{ position: [3.08, 2.21, 1.73], fov: 50 }}
          >
            <Scene
              url={modelUrl}
              cameraPreset={cameraPreset}
              cameraRef={cameraRef}
              onLoaded={handleLoaded}
              onFloorPlanesDetected={handleFloorPlanesDetected}
              hoveredPlane={activePlane}
              detectedPlanes={detectedPlanes}
              loaded={loaded}
              cameraPositionRef={cameraPositionRef}
              cameraAnglesRef={cameraAnglesRef}
              navPath={navPath}
              showDebug={showDebug}
            />
          </Canvas>

          <RoomLabel plane={activePlane} cameraRef={cameraRef} />

          {/* Top: Navigation search bar */}
          <div className="absolute top-4 left-1/2 z-10 -translate-x-1/2 w-full max-w-xl px-3">
            <div className="relative">
              {/* Glow border */}
              <div className="absolute z-[-1] inset-0 overflow-hidden rounded-xl blur-[3px] group
                          before:absolute before:content-[''] before:z-[-2] before:w-[999px] before:h-[999px]
                          before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-60
                          before:bg-[conic-gradient(#000,#402fb5_5%,#000_38%,#000_50%,#cf30aa_60%,#000_87%)]
                          before:transition-all before:duration-[2000ms]
                          group-hover:before:rotate-[-120deg]
                          group-focus-within:before:rotate-[420deg] group-focus-within:before:duration-[4000ms]" />
              <div className="absolute z-[-1] inset-[1px] overflow-hidden rounded-xl blur-[3px]
                          before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                          before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-[82deg]
                          before:bg-[conic-gradient(rgba(0,0,0,0),#18116a,rgba(0,0,0,0)_10%,rgba(0,0,0,0)_50%,#6e1b60,rgba(0,0,0,0)_60%)]
                          before:transition-all before:duration-[2000ms]
                          group-hover:before:rotate-[-98deg]
                          group-focus-within:before:rotate-[442deg] group-focus-within:before:duration-[4000ms]" />
              <div className="absolute z-[-1] inset-[5px] overflow-hidden rounded-xl blur-[0.5px]
                          before:absolute before:content-[''] before:z-[-2] before:w-[600px] before:h-[600px]
                          before:bg-no-repeat before:top-1/2 before:left-1/2 before:-translate-x-1/2 before:-translate-y-1/2 before:rotate-70
                          before:bg-[conic-gradient(#1c191c,#402fb5_5%,#1c191c_14%,#1c191c_50%,#cf30aa_60%,#1c191c_64%)]
                          before:brightness-[1.3] before:transition-all before:duration-[2000ms]
                          group-hover:before:rotate-[-110deg]
                          group-focus-within:before:rotate-[430deg] group-focus-within:before:duration-[4000ms]" />

              <div className="relative flex items-center gap-2 rounded-lg bg-[#010201] px-2 py-2">
                {/* From field */}
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={navFromQuery}
                    onChange={e => { setNavFromQuery(e.target.value); setNavFromDropdown(true); setNavTo(""); }}
                    onFocus={() => { setNavFromDropdown(true); setNavToDropdown(false); }}
                    placeholder="Откуда"
                    className="w-full h-10 rounded-md bg-white/[0.04] border border-white/[0.08] pl-10 pr-8
                               text-sm text-white placeholder:text-white/25 outline-none focus:border-[#6C5CE7]/50
                               transition-colors"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-white/30">
                    <Navigation className="h-4 w-4" />
                  </div>
                  {navFrom && (
                    <button
                      onClick={() => { setNavFrom(""); setNavFromQuery(""); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/70 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {/* Dropdown */}
                  <AnimatePresence>
                    {navFromDropdown && !navFrom && navFromQuery.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.12 }}
                        className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-white/[0.08]
                                   bg-[#16182A] shadow-xl z-50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      >
                        {navigablePlanes
                          .filter(p => p.name.toLowerCase().includes(navFromQuery.toLowerCase()))
                          .map(p => (
                            <button
                              key={p.name}
                              onClick={() => { setNavFrom(p.name); setNavFromQuery(p.name.replace("Аудитория ", "")); setNavFromDropdown(false); }}
                              className="w-full px-3 py-2 text-left text-sm text-white/70 hover:bg-white/[0.06] hover:text-white transition-colors"
                            >
                              {p.name.replace("Аудитория ", "")}
                            </button>
                          ))
                        }
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Arrow separator */}
                <ArrowRight className="h-4 w-4 text-white/20 shrink-0" />

                {/* To field */}
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={navToQuery}
                    onChange={e => { setNavToQuery(e.target.value); setNavToDropdown(true); }}
                    onFocus={() => { setNavToDropdown(true); setNavFromDropdown(false); }}
                    placeholder="Куда"
                    className="w-full h-10 rounded-md bg-white/[0.04] border border-white/[0.08] pl-10 pr-8
                               text-sm text-white placeholder:text-white/25 outline-none focus:border-[#6C5CE7]/50
                               transition-colors"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-white/30">
                    <MapPin className="h-4 w-4" />
                  </div>
                  {navTo && (
                    <button
                      onClick={() => { setNavTo(""); setNavToQuery(""); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/70 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {/* Dropdown */}
                  <AnimatePresence>
                    {navToDropdown && !navTo && navToQuery.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.12 }}
                        className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-white/[0.08]
                                   bg-[#16182A] shadow-xl z-50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      >
                        {navigablePlanes
                          .filter(p => p.name.toLowerCase().includes(navToQuery.toLowerCase()))
                          .map(p => (
                            <button
                              key={p.name}
                              onClick={() => { setNavTo(p.name); setNavToQuery(p.name.replace("Аудитория ", "")); setNavToDropdown(false); }}
                              className="w-full px-3 py-2 text-left text-sm text-white/70 hover:bg-white/[0.06] hover:text-white transition-colors"
                            >
                              {p.name.replace("Аудитория ", "")}
                            </button>
                          ))
                        }
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Search button */}
                <button
                  onClick={handleNavigate}
                  disabled={!navFrom || !navTo}
                  className="h-10 w-10 shrink-0 rounded-md bg-[#6C5CE7]/20 text-[#a29bfe]
                             transition-all hover:bg-[#6C5CE7]/30 disabled:opacity-25 disabled:cursor-not-allowed
                             flex items-center justify-center"
                >
                  <Search className="h-4 w-4" />
                </button>

                {/* Clear route */}
                {navResult && (
                  <button
                    onClick={handleNavClear}
                    className="h-10 w-10 shrink-0 rounded-md bg-white/[0.04] text-white/30
                               hover:bg-white/[0.08] hover:text-white/60 transition-all
                               flex items-center justify-center"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Directions */}
            <AnimatePresence>
              {navResult && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="mt-2 rounded-xl border border-white/[0.06] bg-[#0d1520]/90 px-4 py-3 backdrop-blur-md"
                >
                  {navResult.directions.map((d, i) => (
                    <div key={i} className="text-[11px] text-white/60 leading-relaxed">{d}</div>
                  ))}
                  <div className="mt-1 text-[10px] text-white/25">~{Math.round(navResult.distance * 12)} м</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom-left: camera coords + angles */}
          <div className="absolute bottom-3 left-3 z-10 rounded-lg border border-white/[0.06] bg-[#0d1520]/80 px-3 py-2 text-[11px] font-mono text-white/50 backdrop-blur-sm">
            <div className="text-white/30 mb-1 text-[10px] font-sans">Камера</div>
            <div>x: <span className="text-blue-400">{camCoords.x}</span> y: <span className="text-green-400">{camCoords.y}</span> z: <span className="text-amber-400">{camCoords.z}</span></div>
            <div className="mt-1 text-white/30 text-[10px] font-sans">Градусы</div>
            <div>az: <span className="text-cyan-400">{camAngles.azimuth}°</span> el: <span className="text-purple-400">{camAngles.polar}°</span></div>
            <div>dist: <span className="text-white/30">{camAngles.distance}</span></div>
          </div>
        </div>

      </div>

      {/* ── Info panel ── */}
      <AnimatePresence>
        {showInfo && (
          <motion.div
            initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }} transition={{ duration: 0.2 }}
            className="absolute top-14 right-[195px] z-30 w-72 rounded-2xl border border-white/[0.08] bg-[#161e2e]/95 px-5 py-4 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white/80">Информация</h3>
              <button onClick={() => setShowInfo(false)} className="text-white/30 hover:text-white/60"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-white/40">Файл</span>
                <span className="text-white/60 font-mono">floor1.glb</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/40">Этаж</span>
                <span className="text-white/60">1</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/40">Помещений</span>
                <span className="text-white/60">{detectedPlanes.length}</span>
              </div>
            </div>
            <div className="mt-3 space-y-1">
              {Object.entries(stats).map(([cat, count]) => {
                const colors = ROOM_COLORS[cat];
                return (
                  <div key={cat} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-white/50">
                      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: colors.fill }} />
                      {cat}
                    </span>
                    <span className="text-white/40">{count}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-white/25 leading-relaxed">
              Наведите на помещение для подсветки. Используйте поиск для быстрого поиска аудитории.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {showPresets && <div className="fixed inset-0 z-10" onClick={() => setShowPresets(false)} />}
    </div>
  );
}
