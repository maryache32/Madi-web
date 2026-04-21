"use client";

import { useState, useMemo, useCallback, Suspense, useRef, useEffect } from "react";
import { Canvas, useThree, useFrame, ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Text, Html, OrthographicCamera, Line, Environment, Stars, Float } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Layers,
  X,
  Building2,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Box,
  Grid3x3,
  Move,
  Info,
  Eye,
  EyeOff,
} from "lucide-react";

import floorDataRaw from "@/data/floors.json";

/* ═══════════════════════════════════════════════════════
   Types
   ═══════════════════════════════════════════════════════ */

interface Room {
  id: string;
  floor: number;
  center: number[];
  bbox: number[];
  polygon: number[][];
}

interface FloorInfo {
  floor: number;
  rooms: Room[];
}

/* ═══════════════════════════════════════════════════════
   Constants
   ═══════════════════════════════════════════════════════ */

// Image pixel dimensions (source floor plans)
const IMG_W = 5800;
const IMG_H = 3900;

// Scale: image pixels → 3D world units
// Building should be ~20 units wide for nice framing
const S = 20 / IMG_W;

// Floor dimensions in world units
const BUILDING_W = IMG_W * S;
const BUILDING_D = IMG_H * S;

// Vertical spacing
const FLOOR_H = 3.0; // 3m per floor (realistic)
const SLAB_THICK = 0.3; // concrete slab
const WALL_H = FLOOR_H - SLAB_THICK; // wall height between slabs

// Visual
const WALL_COLOR = 0x4a6fa5;
const WALL_DARK = 0x3a5a8a;
const SLAB_COLOR = 0x8a9bb5;
const SLAB_TOP = 0x95a5be;
const GLASS_COLOR = 0x88bbdd;
const GLASS_EMISSIVE = 0x224466;
const ROOM_FLOOR_COLOR = 0x2a3a5a;
const ROOM_FLOOR_ALT = 0x253560;
const ACTIVE_ROOM = 0x5b8def;
const GROUND_COLOR = 0x1a2a3a;
const BG_COLOR = 0x0d1520;
const SHADOW_COLOR = 0x060a10;

const TOTAL_FLOORS = 10;

/* ═══════════════════════════════════════════════════════
   Geometry helpers
   ═══════════════════════════════════════════════════════ */

// Convert image pixel coords to world XZ (top-down)
function toWorld(px: number, py: number): [number, number] {
  const wx = (px - IMG_W / 2) * S;
  const wz = (py - IMG_H / 2) * S;
  return [wx, wz];
}

// Create THREE.Shape from pixel polygon
function makeShape(polygon: number[][]): THREE.Shape {
  const shape = new THREE.Shape();
  const pts = polygon.map(([x, y]) => toWorld(x, y));
  if (pts.length < 3) return shape;
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return shape;
}

// Get world position of room center
function toWorldCenter(cx: number, cy: number): [number, number] {
  return toWorld(cx, cy);
}

// Create extruded wall geometry from shape (walls go upward from floor slab top)
function createExtrudedWalls(shape: THREE.Shape, height: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: height,
    bevelEnabled: false,
  });
}

/* ═══════════════════════════════════════════════════════
   Building outer shell (facade)
   ═══════════════════════════════════════════════════════ */

function BuildingFacade({
  totalFloors,
  opacity,
}: {
  totalFloors: number;
  opacity: number;
}) {
  const buildingHeight = totalFloors * FLOOR_H;
  const hw = BUILDING_W / 2 + 0.3;
  const hd = BUILDING_D / 2 + 0.3;

  const wallMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: WALL_COLOR,
        roughness: 0.6,
        metalness: 0.15,
        transparent: opacity < 1,
        opacity: opacity,
        envMapIntensity: 0.5,
      }),
    [opacity]
  );

  return (
    <group>
      {/* Front wall */}
      <mesh position={[0, buildingHeight / 2, -hd]} material={wallMat}>
        <boxGeometry args={[BUILDING_W + 0.6, buildingHeight, 0.3]} />
      </mesh>
      {/* Back wall */}
      <mesh position={[0, buildingHeight / 2, hd]} material={wallMat}>
        <boxGeometry args={[BUILDING_W + 0.6, buildingHeight, 0.3]} />
      </mesh>
      {/* Left wall */}
      <mesh position={[-hw, buildingHeight / 2, 0]} material={wallMat}>
        <boxGeometry args={[0.3, buildingHeight, BUILDING_D + 0.6]} />
      </mesh>
      {/* Right wall */}
      <mesh position={[hw, buildingHeight / 2, 0]} material={wallMat}>
        <boxGeometry args={[0.3, buildingHeight, BUILDING_D + 0.6]} />
      </mesh>

      {/* Roof slab */}
      <mesh position={[0, buildingHeight + SLAB_THICK / 2, 0]}>
        <boxGeometry args={[BUILDING_W + 1.5, SLAB_THICK, BUILDING_D + 1.5]} />
        <meshStandardMaterial
          color={SLAB_COLOR}
          roughness={0.8}
          metalness={0.05}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   Floor slab + room floors
   ═══════════════════════════════════════════════════════ */

function FloorGroup({
  floorInfo,
  floorIndex,
  isSelected,
  onSelectRoom,
  onHoverRoom,
  hoveredRoomId,
  selectedRoomId,
  ghostMode,
  wallOpacity,
}: {
  floorInfo: FloorInfo;
  floorIndex: number; // 0-based
  isSelected: boolean;
  onSelectRoom: (room: Room) => void;
  onHoverRoom: (id: string | null) => void;
  hoveredRoomId: string | null;
  selectedRoomId: string | null;
  ghostMode: boolean;
  wallOpacity: number;
}) {
  const baseY = floorIndex * FLOOR_H;
  const alpha = ghostMode ? 0.08 : isSelected ? 1.0 : 0.5;

  // Room floor plates
  const rooms = floorInfo.rooms;
  const roomsGeo = useMemo(() => {
    return rooms.map((r) => makeShape(r.polygon));
  }, [rooms]);

  return (
    <group position={[0, baseY, 0]}>
      {/* Floor slab (bottom) */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[BUILDING_W + 0.8, SLAB_THICK, BUILDING_D + 0.8]} />
        <meshStandardMaterial
          color={SLAB_COLOR}
          roughness={0.85}
          transparent={ghostMode}
          opacity={alpha}
        />
      </mesh>

      {/* Room floor plates (colored tops of slab) */}
      {roomsGeo.map((geo, idx) => {
        const room = rooms[idx];
        const isHovered = hoveredRoomId === `${room.id}-${room.floor}`;
        const isActive =
          selectedRoomId === room.id && selectedRoomId
            ? selectedRoomId === room.id
            : false;

        let color = idx % 2 === 0 ? ROOM_FLOOR_COLOR : ROOM_FLOOR_ALT;
        if (isActive) color = ACTIVE_ROOM;
        else if (isHovered && isSelected) color = 0x4a7acc;

        return (
          <mesh
            key={`${room.id}-${room.floor}-${idx}`}
            position={[0, SLAB_THICK / 2 + 0.01, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (isSelected) onSelectRoom(room);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              if (isSelected) {
                onHoverRoom(`${room.id}-${room.floor}`);
                document.body.style.cursor = "pointer";
              }
            }}
            onPointerOut={() => {
              onHoverRoom(null);
              document.body.style.cursor = "default";
            }}
          >
            <shapeGeometry args={[geo]} />
            <meshStandardMaterial
              color={color}
              transparent
              opacity={alpha}
              roughness={0.9}
            />
          </mesh>
        );
      })}

      {/* Walls (only on selected floor) */}
      {isSelected &&
        roomsGeo.map((geo, idx) => {
          const room = rooms[idx];
          const isHovered =
            hoveredRoomId === `${room.id}-${room.floor}`;
          const isActive = selectedRoomId === room.id;

          return (
            <group key={`wall-${room.id}-${room.floor}-${idx}`}>
              {/* Extruded walls */}
              <mesh
                position={[0, SLAB_THICK + WALL_H / 2, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                geometry={createExtrudedWalls(geo, WALL_H)}
              >
                <meshStandardMaterial
                  color={isActive ? ACTIVE_ROOM : isHovered ? 0x5a7aaa : WALL_DARK}
                  roughness={0.65}
                  metalness={0.1}
                  transparent
                  opacity={(isActive ? 0.85 : 0.6) * wallOpacity}
                />
              </mesh>

              {/* Room number label */}
              <Text
                position={[
                  toWorldCenter(room.center[0], room.center[1])[0],
                  SLAB_THICK + 0.15,
                  toWorldCenter(room.center[0], room.center[1])[1],
                ]}
                rotation={[-Math.PI / 2, 0, 0]}
                fontSize={0.5}
                color={isActive || isHovered ? "#ffffff" : "#8899bb"}
                anchorX="center"
                anchorY="middle"
                fontWeight={700}
              >
                {room.id}
              </Text>
            </group>
          );
        })}

      {/* Top slab */}
      <mesh position={[0, SLAB_THICK + WALL_H + SLAB_THICK / 2, 0]}>
        <boxGeometry args={[BUILDING_W + 0.8, SLAB_THICK, BUILDING_D + 0.8]} />
        <meshStandardMaterial
          color={SLAB_TOP}
          roughness={0.8}
          transparent={ghostMode}
          opacity={alpha}
        />
      </mesh>
    </group>
  );
}

/* ═══════════════════════════════════════════════════════
   Camera animator — smooth flyTo between floors
   ═══════════════════════════════════════════════════════ */

function CameraTarget({ targetY }: { targetY: number }) {
  const controlsRef = useRef<any>(null);
  const currentY = useRef(targetY);
  const { camera } = useThree();

  useFrame(() => {
    if (!controlsRef.current) return;

    // Smooth lerp toward target Y
    currentY.current = THREE.MathUtils.lerp(currentY.current, targetY, 0.04);

    controlsRef.current.target.set(0, currentY.current, 0);

    // Also smoothly move camera height to keep framing
    const idealCameraY = currentY.current + 20;
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, idealCameraY, 0.04);

    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      maxPolarAngle={Math.PI / 2.2}
      minPolarAngle={Math.PI / 8}
      maxZoom={50}
      minZoom={6.5}
      enableRotate={true}
      enablePan={true}
      enableDamping
      dampingFactor={0.12}
      target={[0, targetY, 0]}
      // Touch gestures for mobile
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
    />
  );
}

/* ═══════════════════════════════════════════════════════
   Main 3D Scene
   ═══════════════════════════════════════════════════════ */

function Scene({
  activeFloor,
  showAll,
  selectedRoom,
  hoveredRoom,
  wallOpacity,
  onSelectRoom,
  onHoverRoom,
}: {
  activeFloor: number;
  showAll: boolean;
  selectedRoom: Room | null;
  hoveredRoom: string | null;
  wallOpacity: number;
  onSelectRoom: (room: Room) => void;
  onHoverRoom: (id: string | null) => void;
}) {
  const cameraY = (activeFloor - 1) * FLOOR_H + FLOOR_H / 2;

  return (
    <>
      {/* Orthographic camera for crisp 2.5D look */}
      <OrthographicCamera
        makeDefault
        zoom={33}
        position={[25, 35, 25]}
        near={0.1}
        far={200}
      />

      {/* Sky / background */}
      <color attach="background" args={[BG_COLOR]} />

      {/* HDRI Environment for realistic reflections */}
      <Environment
        files="https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr"
        background={false}
        environmentIntensity={0.4}
      />

      {/* Lighting — warm sunlight + cool fill */}
      <ambientLight intensity={0.5} color="#6688aa" />
      <directionalLight
        position={[20, 40, 15]}
        intensity={1.8}
        color="#ffeedd"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-far={100}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
      />
      <directionalLight position={[-10, 20, -10]} intensity={0.4} color="#88aaff" />
      {/* Warm rim light from behind */}
      <directionalLight position={[0, 15, -25]} intensity={0.3} color="#ffddbb" />

      {/* Controls */}
      <CameraTarget targetY={showAll ? (TOTAL_FLOORS * FLOOR_H) / 2 : cameraY} />

      {/* Ground plane with shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={GROUND_COLOR} roughness={1} />
      </mesh>

      {/* Subtle ground grid */}
      <gridHelper args={[60, 60, "#1a2a3a", "#111b28"]} position={[0, -0.49, 0]} />

      {/* Building shadow on ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[3, -0.48, 3]}>
        <planeGeometry args={[BUILDING_W + 4, BUILDING_D + 4]} />
        <meshStandardMaterial color={SHADOW_COLOR} transparent opacity={0.5} />
      </mesh>

      {/* Atmospheric fog */}
      <fog attach="fog" args={[BG_COLOR, 40, 90]} />

      {/* Building facade (outer walls + windows) */}
      <BuildingFacade
        totalFloors={TOTAL_FLOORS}
        opacity={showAll ? 0.9 : 0.35}
      />

      {/* Floor groups */}
      {(floorDataRaw as FloorInfo[]).map((floorInfo) => {
        const floorNum = floorInfo.floor;
        const floorIdx = floorNum - 1;
        const isActive = showAll || floorNum === activeFloor;

        return (
          <FloorGroup
            key={floorNum}
            floorInfo={floorInfo}
            floorIndex={floorIdx}
            isSelected={floorNum === activeFloor}
            ghostMode={!isActive}
            onSelectRoom={onSelectRoom}
            onHoverRoom={onHoverRoom}
            hoveredRoomId={hoveredRoom}
            selectedRoomId={selectedRoom?.id ?? null}
            wallOpacity={wallOpacity}
          />
        );
      })}

      {/* Post-processing effects */}
      <EffectComposer>
        <Bloom
          luminanceThreshold={0.8}
          luminanceSmoothing={0.4}
          intensity={0.3}
          radius={0.6}
        />
        <Vignette eskil={false} offset={0.1} darkness={0.6} />
      </EffectComposer>
    </>
  );
}

/* ═══════════════════════════════════════════════════════
   Loading
   ═══════════════════════════════════════════════════════ */

function Loader() {
  return (
    <Html center>
      <div className="flex flex-col items-center gap-3 text-white/50">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-blue-400" />
        <p className="text-sm">Загрузка здания...</p>
      </div>
    </Html>
  );
}

/* ═══════════════════════════════════════════════════════
   Main component
   ═══════════════════════════════════════════════════════ */

export default function Map2D5() {
  const [activeFloor, setActiveFloor] = useState(5);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [hoveredRoom, setHoveredRoom] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showFloorPicker, setShowFloorPicker] = useState(false);
  const [showAllFloors, setShowAllFloors] = useState(false);
  const [wallOpacity, setWallOpacity] = useState(0.3);

  const totalRooms = (floorDataRaw as FloorInfo[]).reduce(
    (s, f) => s + f.rooms.length,
    0
  );

  // Search
  const searchResults = useMemo(() => {
    if (searchQuery.length < 2) return [];
    return (floorDataRaw as FloorInfo[]).flatMap((f) =>
      f.rooms
        .filter((r) => r.id.includes(searchQuery))
        .map((r) => ({ ...r, sourceFloor: f.floor }))
    );
  }, [searchQuery]);

  const jumpToRoom = useCallback(
    (room: Room & { sourceFloor: number }) => {
      setActiveFloor(room.sourceFloor);
      setSelectedRoom(room);
      setSearchQuery("");
      setShowAllFloors(false);
    },
    []
  );

  const handleSelectRoom = useCallback((room: Room) => {
    setSelectedRoom((prev) => (prev?.id === room.id ? room : room));
  }, []);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#0d1520]">
      {/* ── Header bar ── */}
      <div className="flex items-center gap-3 border-b border-white/[0.06] bg-[#0d1520]/95 px-4 py-2.5 backdrop-blur-md z-20">
        {/* Floor selector */}
        <div className="relative">
          <button
            onClick={() => setShowFloorPicker(!showFloorPicker)}
            className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.08]"
          >
            <Layers className="h-4 w-4 text-blue-400" />
            <span>{showAllFloors ? "Все этажи" : `${activeFloor} этаж`}</span>
            <ChevronDown className="h-3.5 w-3.5 text-white/40" />
          </button>

          <AnimatePresence>
            {showFloorPicker && (
              <motion.div
                initial={{ opacity: 0, y: -4, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className="absolute left-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-white/[0.08] bg-[#161e2e] shadow-2xl"
              >
                <button
                  onClick={() => {
                    setShowAllFloors(true);
                    setShowFloorPicker(false);
                    setSelectedRoom(null);
                  }}
                  className={`flex w-full items-center gap-2 px-3.5 py-2.5 text-sm transition-colors ${
                    showAllFloors
                      ? "bg-blue-500/15 text-blue-300"
                      : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Все этажи
                  <span className="ml-auto text-[11px] text-white/30">
                    {totalRooms}
                  </span>
                </button>
                <div className="mx-2 h-px bg-white/[0.06]" />
                {(floorDataRaw as FloorInfo[])
                  .slice()
                  .reverse()
                  .map((f) => (
                    <button
                      key={f.floor}
                      onClick={() => {
                        setActiveFloor(f.floor);
                        setShowFloorPicker(false);
                        setShowAllFloors(false);
                        setSelectedRoom(null);
                      }}
                      className={`flex w-full items-center gap-2 px-3.5 py-2 text-sm transition-colors ${
                        !showAllFloors && f.floor === activeFloor
                          ? "bg-blue-500/15 text-blue-300"
                          : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <span>{f.floor} этаж</span>
                      <span className="ml-auto text-[11px] text-white/30">
                        {f.rooms.length}
                      </span>
                    </button>
                  ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Search */}
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/30" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Найти аудиторию..."
            className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-2 pl-9 pr-8 text-sm text-white placeholder:text-white/25 outline-none ring-1 ring-transparent transition-all focus:border-blue-500 focus:ring-blue-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <AnimatePresence>
            {searchQuery.length >= 2 && searchResults.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute left-0 top-full z-50 mt-1 w-56 max-h-48 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#161e2e] shadow-2xl"
              >
                {searchResults.slice(0, 20).map((r, i) => (
                  <button
                    key={`${r.id}-${r.sourceFloor}-${i}`}
                    onClick={() => jumpToRoom(r)}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-sm text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white"
                  >
                    <span className="font-mono text-blue-300">{r.id}</span>
                    <span className="text-white/30">{r.sourceFloor} эт.</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Wall transparency slider */}
        <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2">
          <span className="text-[11px] text-white/40 whitespace-nowrap">Стены</span>
          <input
            type="range"
            min={0}
            max={100}
            value={wallOpacity * 100}
            onChange={(e) => setWallOpacity(Number(e.target.value) / 100)}
            className="w-20 h-1 accent-blue-400 cursor-pointer"
          />
        </div>

        {/* Show all toggle */}
        <button
          onClick={() => {
            setShowAllFloors((v) => !v);
            setSelectedRoom(null);
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
            showAllFloors
              ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
              : "border-white/[0.08] bg-white/[0.04] text-white/50 hover:bg-white/[0.08]"
          }`}
        >
          {showAllFloors ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
          {showAllFloors ? "Скрыть этажи" : "Все этажи"}
        </button>
      </div>

      {/* ── 3D Canvas ── */}
      <div className="relative flex-1">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.1,
          }}
        >
          <Suspense fallback={<Loader />}>
            <Scene
              activeFloor={activeFloor}
              showAll={showAllFloors}
              selectedRoom={selectedRoom}
              hoveredRoom={hoveredRoom}
              onSelectRoom={handleSelectRoom}
              onHoverRoom={setHoveredRoom}
              wallOpacity={wallOpacity}
            />
          </Suspense>
        </Canvas>

        {/* Floor quick nav — right side */}
        <div className="absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1">
          <button
            onClick={() => {
              setActiveFloor((f) => Math.min(f + 1, TOTAL_FLOORS));
              setSelectedRoom(null);
            }}
            disabled={activeFloor >= TOTAL_FLOORS}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#161e2e]/80 text-white/50 backdrop-blur-sm transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-20"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <div className="flex flex-col items-center rounded-xl border border-white/[0.06] bg-[#161e2e]/80 px-3 py-2 backdrop-blur-sm">
            <span className="text-2xl font-bold text-white/80 leading-none">
              {activeFloor}
            </span>
            <span className="text-[9px] font-medium text-white/30 mt-0.5">
              ЭТАЖ
            </span>
          </div>

          <button
            onClick={() => {
              setActiveFloor((f) => Math.max(f - 1, 1));
              setSelectedRoom(null);
            }}
            disabled={activeFloor <= 1}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#161e2e]/80 text-white/50 backdrop-blur-sm transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-20"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Floor bar — vertical indicator */}
        <div className="absolute right-14 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-0.5">
          {Array.from({ length: TOTAL_FLOORS }, (_, i) => {
            const floorNum = TOTAL_FLOORS - i;
            const isActive = floorNum === activeFloor;
            return (
              <button
                key={floorNum}
                onClick={() => {
                  setActiveFloor(floorNum);
                  setShowAllFloors(false);
                  setSelectedRoom(null);
                }}
                className={`group flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-all ${
                  isActive ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"
                }`}
              >
                <div
                  className={`h-1.5 w-6 rounded-full transition-all ${
                    isActive
                      ? "bg-blue-400"
                      : "bg-white/10"
                  }`}
                />
                <span
                  className={`text-[10px] transition-colors ${
                    isActive
                      ? "font-semibold text-white/70"
                      : "text-white/15 opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {floorNum}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bottom info bar */}
        <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#161e2e]/60 px-2.5 py-1.5 text-[11px] text-white/30 backdrop-blur-sm">
          <span className="font-medium text-white/40">МАДИ</span>
          <span className="text-white/10">|</span>
          <span>Ленинградский пр-т 64</span>
          <span className="text-white/10">|</span>
          <span>10 этажей</span>
          <span className="text-white/10">|</span>
          <span>{totalRooms} аудиторий</span>
        </div>
      </div>

      {/* ── Room info card ── */}
      <AnimatePresence>
        {selectedRoom && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute bottom-4 left-1/2 z-30 w-80 -translate-x-1/2 rounded-2xl border border-white/[0.08] bg-[#161e2e]/95 px-5 py-4 shadow-2xl backdrop-blur-md"
          >
            <button
              onClick={() => setSelectedRoom(null)}
              className="absolute right-3 top-3 text-white/30 hover:text-white/60"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/20 to-blue-600/5 border border-blue-500/20">
                <span className="text-lg font-bold text-blue-300">
                  {selectedRoom.id}
                </span>
              </div>
              <div>
                <p className="text-lg font-bold text-white">
                  Аудитория {selectedRoom.id}
                </p>
                <p className="text-sm text-white/40">
                  {selectedRoom.floor} этаж &bull; Корпус МАДИ
                </p>
              </div>
            </div>

            <div className="mt-3 flex gap-2">
              <span className="inline-flex items-center rounded-lg bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 text-xs font-medium text-blue-300">
                Этаж {selectedRoom.floor}
              </span>
              <span className="inline-flex items-center rounded-lg bg-white/[0.04] border border-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/50">
                Учебная аудитория
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Click-away for floor picker */}
      {showFloorPicker && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setShowFloorPicker(false)}
        />
      )}
    </div>
  );
}
