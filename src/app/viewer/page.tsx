"use client";

import { Suspense, useRef, useState, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Environment } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/* ═══════════════════════════════════════════════════════
   Parse room type from object name (Russian keywords)
   ═══════════════════════════════════════════════════════ */

const TYPE_KEYWORDS: Record<string, string[]> = {
  room:      ["аудитория", "ауд.", "лекционная", "лаб.", "кабинет", "компьютерный"],
  corridor:  ["коридор", "переход"],
  stairs:    ["лестница", "лестн.", "лест."],
  elevator:  ["лифт"],
  restroom:  ["туалет", "wc", "санузел", "сан."],
  entrance:  ["вход", "дверь", "выход"],
  column:    ["колонна", "кол.", "столб", "пилон"],
  wall:      ["стена", "перегородка"],
};

const TYPE_COLORS: Record<string, string> = {
  room:      "#58a6ff",
  corridor:  "#8b949e",
  stairs:    "#f0883e",
  elevator:  "#bc8cff",
  restroom:  "#79c0ff",
  entrance:  "#3fb950",
  column:    "#ffa657",
  wall:      "#6e7681",
  unknown:   "#f85149",
};

function parseRoomType(name: string): string {
  const lower = name.toLowerCase();
  for (const [type, keywords] of Object.entries(TYPE_KEYWORDS)) {
    if (keywords.some(kw => lower.includes(kw))) return type;
  }
  return "unknown";
}

function parseRoomId(name: string): string {
  // Try to extract a room number from the beginning: "117л аудитория" -> "117л"
  const match = name.match(/^(\S+)/);
  return match ? match[1] : name;
}

/* ═══════════════════════════════════════════════════════
   Scene — loads GLB and creates markers
   ═══════════════════════════════════════════════════════ */

interface MarkerData {
  name: string;
  roomId: string;
  roomType: string;
  color: string;
  position: THREE.Vector3;
}

function Scene({ glbUrl, onMarkers }: { glbUrl: string; onMarkers: (m: MarkerData[]) => void }) {
  const { scene } = useThree();
  const markersRef = useRef<MarkerData[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const loader = new GLTFLoader();

    loader.load(
      glbUrl,
      (gltf) => {
        const root = gltf.scene;

        // Traverse and collect empty markers + their data
        const markers: MarkerData[] = [];

        root.traverse((child) => {
          if (child.name && child.name !== "Scene" && !(child as THREE.Mesh).isMesh) {
            const roomType = parseRoomType(child.name);
            const roomId = parseRoomId(child.name);
            const color = TYPE_COLORS[roomType] || TYPE_COLORS.unknown;

            markers.push({
              name: child.name,
              roomId,
              roomType,
              color,
              position: child.position.clone(),
            });
          }
        });

        markersRef.current = markers;
        onMarkers(markers);

        // Make empties visible as small spheres
        markers.forEach((m) => {
          const geo = new THREE.SphereGeometry(0.02, 16, 16);
          const mat = new THREE.MeshStandardMaterial({
            color: m.color,
            emissive: m.color,
            emissiveIntensity: 0.5,
          });
          const sphere = new THREE.Mesh(geo, mat);
          sphere.position.copy(m.position);
          sphere.userData = { isMarker: true, markerData: m };
          scene.add(sphere);

          // Add a vertical line (pin)
          const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(m.position.x, 0, m.position.z),
            m.position,
          ]);
          const lineMat = new THREE.LineBasicMaterial({ color: m.color, transparent: true, opacity: 0.4 });
          const line = new THREE.Line(lineGeo, lineMat);
          scene.add(line);

          // Add text label
          const canvas = document.createElement("canvas");
          canvas.width = 256;
          canvas.height = 64;
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#0d1117dd";
          ctx.beginPath();
          ctx.roundRect(0, 0, 256, 64, 8);
          ctx.fill();
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(0, 0, 256, 64, 8);
          ctx.stroke();
          ctx.fillStyle = m.color;
          ctx.font = "bold 28px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(m.roomId, 128, 32);

          const texture = new THREE.CanvasTexture(canvas);
          texture.minFilter = THREE.LinearFilter;
          const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0.9 });
          const sprite = new THREE.Sprite(spriteMat);
          sprite.position.copy(m.position);
          sprite.position.y += 0.04;
          sprite.scale.set(0.12, 0.03, 1);
          sprite.userData = { isLabel: true, markerData: m };
          scene.add(sprite);
        });

        scene.add(root);
        setLoaded(true);
        console.log(`Loaded GLB: ${markers.length} markers found`);
      },
      undefined,
      (error) => {
        console.error("GLB load error:", error);
      }
    );

    return () => {
      // Cleanup
      while (scene.children.length > 0) {
        scene.remove(scene.children[0]);
      }
    };
  }, [glbUrl]);

  return null;
}

/* ═══════════════════════════════════════════════════════
   Page
   ═══════════════════════════════════════════════════════ */

export default function Viewer3D() {
  const [markers, setMarkers] = useState<MarkerData[]>([]);
  const [hovered, setHovered] = useState<MarkerData | null>(null);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#0d1117", display: "flex" }}>
      {/* 3D Canvas */}
      <div style={{ flex: 1, position: "relative" }}>
        <Canvas
          camera={{ position: [0, 2, 2], fov: 50 }}
          onPointerMissed={() => setHovered(null)}
          style={{ cursor: hovered ? "pointer" : "grab" }}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[5, 10, 5]} intensity={1} />
          <Suspense fallback={null}>
            <Scene glbUrl="/building.glb" onMarkers={setMarkers} />
          </Suspense>
          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.1}
            minDistance={0.3}
            maxDistance={10}
            target={[0, 0, 0]}
          />
          <gridHelper args={[10, 20, "#30363d", "#21262d"]} />
        </Canvas>

        {/* Hover tooltip */}
        {hovered && (
          <div style={{
            position: "absolute",
            top: 16,
            left: 16,
            background: "#161b22ee",
            border: `1px solid ${hovered.color}`,
            borderRadius: 10,
            padding: "12px 16px",
            backdropFilter: "blur(8px)",
            color: "#c9d1d9",
            fontSize: 14,
          }}>
            <div style={{ color: hovered.color, fontWeight: 700, fontSize: 18 }}>{hovered.roomId}</div>
            <div style={{ color: "#8b949e", fontSize: 12 }}>{hovered.name}</div>
            <div style={{ marginTop: 4 }}>
              <span style={{
                display: "inline-block",
                padding: "2px 8px",
                borderRadius: 4,
                fontSize: 11,
                background: hovered.color + "22",
                color: hovered.color,
                fontWeight: 600,
              }}>
                {hovered.roomType}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Side panel */}
      <div style={{
        width: 260,
        background: "#161b22",
        borderLeft: "1px solid #30363d",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}>
        <div style={{ padding: "16px", borderBottom: "1px solid #30363d" }}>
          <h1 style={{ fontSize: 14, fontWeight: 700, color: "#f0f6fc", margin: 0 }}>
            🏛 Просмотр GLB
          </h1>
          <p style={{ fontSize: 11, color: "#8b949e", margin: "4px 0 0" }}>
            Объекты: {markers.length}
          </p>
        </div>

        {/* Legend */}
        <div style={{ padding: "8px 16px", borderBottom: "1px solid #30363d" }}>
          {Object.entries(TYPE_COLORS).map(([type, color]) => (
            <div key={type} style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "2px 0", fontSize: 11, color: "#8b949e",
            }}>
              <span style={{
                width: 8, height: 8, borderRadius: "50%",
                background: color, flexShrink: 0,
              }} />
              {type}
            </div>
          ))}
        </div>

        {/* Marker list */}
        <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
          {markers.map((m, i) => (
            <div
              key={i}
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                border: `1px solid ${hovered === m ? m.color : "transparent"}`,
                background: hovered === m ? m.color + "11" : "transparent",
                cursor: "pointer",
                marginBottom: 2,
                transition: "all 0.1s",
              }}
              onMouseEnter={() => setHovered(m)}
              onMouseLeave={() => setHovered(null)}
            >
              <div style={{
                display: "flex", alignItems: "center", gap: 6,
              }}>
                <span style={{
                  width: 8, height: 8, borderRadius: "50%",
                  background: m.color, flexShrink: 0,
                }} />
                <span style={{ fontWeight: 700, color: "#58a6ff", fontSize: 13 }}>
                  {m.roomId}
                </span>
              </div>
              <div style={{ fontSize: 10, color: "#8b949e", marginLeft: 14, marginTop: 2 }}>
                {m.roomType} · ({m.position.x.toFixed(2)}, {m.position.z.toFixed(2)})
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
