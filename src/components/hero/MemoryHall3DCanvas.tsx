import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as THREE from 'three';
import {
  drawMemoryFolioToCanvas,
  MemoryFolio,
} from '../../data/memoryHall';
import {
  buildHallFramesMeta,
  CameraPose,
  FOCUS_GLIDE_SECONDS,
  getFocusPose,
  getMinimapRingState,
  getScrollWallAngle,
  getWalkOffset,
  getWalkPose,
  HallFrameMeta,
  INNER_RADIUS,
  interpolateFocusPose,
  OUTER_RADIUS,
  PRINT_HEIGHT,
  PRINT_WIDTH,
  PRINT_Y,
  shortestAngleAround,
  SLOT_STEP,
  stepSlotTarget,
  stepWalkAngle,
  WALL_HEIGHT,
} from '../../lib/memoryHallMotion';

export interface HallSceneSwitches {
  daylight: boolean;
  lanterns: boolean;
  pins: boolean;
  graphLinks: boolean;
}

export interface VisiblePinProjection {
  frameId: string;
  folio: MemoryFolio;
  x: number;
  y: number;
  visible: boolean;
}

export interface MemoryHall3DHandle {
  stepSlot: (deltaSlots: number) => void;
  jumpToAngle: (angle: number) => void;
  focusFolio: (folioIndex: number) => void;
  stepBack: () => void;
}

interface MemoryHall3DCanvasProps {
  folios: MemoryFolio[];
  switches: HallSceneSwitches;
  reducedMotion: boolean;
  scrollProgressRef: React.MutableRefObject<number>;
  onSceneReady: () => void;
  onFocusChange: (focused: { frameId: string; folio: MemoryFolio } | null) => void;
  onOpenFolio: (folio: MemoryFolio) => void;
  onMinimapUpdate: (state: {
    cx: number;
    cy: number;
    coneDeg: number;
    activeFolioIndex: number;
  }) => void;
  onPinsProject: (pins: VisiblePinProjection[]) => void;
  onUserWalkInteract: () => void;
}

const SMALL_SCREEN_QUERY =
  '(max-width: 819px), (orientation: portrait) and (max-width: 1100px), (orientation: landscape) and (max-height: 500px)';

function createVerticalGradientTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  if (ctx) {
    const innerR = (512 * INNER_RADIUS) / OUTER_RADIUS;
    const grad = ctx.createRadialGradient(512, 512, innerR, 512, 512, 512);
    grad.addColorStop(0, '#CBBAA0');
    grad.addColorStop(0.55, '#EADDC2');
    grad.addColorStop(1, '#CFC0A7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHaloTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Elliptical radial gradient centered just above the frame top edge
    ctx.save();
    ctx.translate(128, 186);
    ctx.scale(1, 1.3);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255, 198, 120, 0.96)');
    grad.addColorStop(0.32, 'rgba(255, 196, 120, 0.59)');
    grad.addColorStop(0.66, 'rgba(255, 190, 115, 0.19)');
    grad.addColorStop(1, 'rgba(255, 190, 115, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-128, -186, w, h);
    ctx.restore();

    // Vertical mask: pour light down from above and fade out cleanly by 90%
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createLinearGradient(0, 0, 0, h);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.4, 'rgba(0,0,0,1)');
    mask.addColorStop(0.7, 'rgba(0,0,0,0.16)');
    mask.addColorStop(0.9, 'rgba(0,0,0,0)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 16, 64, 64, 64);
    grad.addColorStop(0, 'rgba(34, 21, 12, 0.45)');
    grad.addColorStop(0.25, 'rgba(34, 21, 12, 0.36)');
    grad.addColorStop(1, 'rgba(34, 21, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallLabelTexture(folio: MemoryFolio, daylight: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 260;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 640, 260);
    const primary = daylight ? '#2A1C12' : '#FBF4E2';
    const secondary = daylight ? 'rgba(42, 28, 18, 0.72)' : 'rgba(251, 244, 226, 0.74)';

    ctx.fillStyle = primary;
    ctx.font = '500 54px "Newsreader", Georgia, serif';
    ctx.fillText(folio.category, 30, 82);

    ctx.font = 'italic 400 50px "Newsreader", Georgia, serif';
    ctx.fillText(folio.title, 30, 150);

    ctx.fillStyle = secondary;
    ctx.font = '400 28px "DM Mono", monospace';
    ctx.fillText(`${folio.date.toUpperCase()} · ${folio.code}`, 30, 214);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurvedGlowGeometry(
  width: number,
  height: number,
  radius: number,
  sign: 1 | -1
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 32, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const zCurve = sign * (radius - Math.sqrt(Math.max(0.01, radius * radius - x * x)));
    pos.setZ(i, zCurve);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export const MemoryHall3DCanvas = forwardRef<MemoryHall3DHandle, MemoryHall3DCanvasProps>(
  function MemoryHall3DCanvas(
    {
      folios,
      switches,
      reducedMotion,
      scrollProgressRef,
      onSceneReady,
      onFocusChange,
      onOpenFolio,
      onMinimapUpdate,
      onPinsProject,
      onUserWalkInteract,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const pillRef = useRef<HTMLDivElement | null>(null);

    const foliosRef = useRef(folios);
    foliosRef.current = folios;
    const syncFoliosFnRef = useRef<((next: MemoryFolio[]) => void) | null>(null);

    const switchesRef = useRef(switches);
    switchesRef.current = switches;

    const callbacksRef = useRef({
      onSceneReady,
      onFocusChange,
      onOpenFolio,
      onMinimapUpdate,
      onPinsProject,
      onUserWalkInteract,
    });
    callbacksRef.current = {
      onSceneReady,
      onFocusChange,
      onOpenFolio,
      onMinimapUpdate,
      onPinsProject,
      onUserWalkInteract,
    };

    const controlsRef = useRef<MemoryHall3DHandle | null>(null);

    useImperativeHandle(ref, () => ({
      stepSlot: (d) => controlsRef.current?.stepSlot(d),
      jumpToAngle: (a) => controlsRef.current?.jumpToAngle(a),
      focusFolio: (idx) => controlsRef.current?.focusFolio(idx),
      stepBack: () => controlsRef.current?.stepBack(),
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return undefined;

      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const duskBg = new THREE.Color('#4B3C36');
      const sunlitBg = new THREE.Color('#EAE0C8');
      const activeBg = duskBg.clone();
      scene.background = activeBg;
      const fog = new THREE.Fog(activeBg.clone(), 12, 48);
      scene.fog = fog;

      const camera = new THREE.PerspectiveCamera(56, 1, 0.05, 100);

      // Ambient/hemisphere preserved per Lanterns architecture
      scene.add(new THREE.HemisphereLight(0xfffdf6, 0xe9cfa6, 1.55));
      scene.add(new THREE.AmbientLight(0xfff6e6, 0.55));

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

      // Base warm limestone textures tinted dynamically via material.color for instant smooth Dusk <-> Daylight blend
      const outerTex = createVerticalGradientTexture([
        [0, '#C8B9A0'],
        [0.2, '#EBE0C8'],
        [0.6, '#EBE0C8'],
        [0.86, '#DED0B5'],
        [1, '#BFA98B'],
      ]);
      const innerTex = createVerticalGradientTexture([
        [0, '#CFC0A7'],
        [0.3, '#F2E8D2'],
        [0.8, '#E6D8BC'],
        [1, '#C4B193'],
      ]);
      const floorTex = createFloorTexture();

      const outerMat = new THREE.MeshBasicMaterial({
        map: outerTex,
        side: THREE.BackSide,
        color: new THREE.Color('#4E403B'),
      });
      const outerGeo = new THREE.CylinderGeometry(OUTER_RADIUS, OUTER_RADIUS, WALL_HEIGHT, 160, 1, true);
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.position.y = WALL_HEIGHT * 0.5;
      scene.add(outerMesh);

      const innerMat = new THREE.MeshBasicMaterial({
        map: innerTex,
        side: THREE.FrontSide,
        color: new THREE.Color('#564741'),
      });
      const innerGeo = new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, WALL_HEIGHT, 120, 1, true);
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.position.y = WALL_HEIGHT * 0.5;
      scene.add(innerMesh);

      const floorMat = new THREE.MeshBasicMaterial({
        map: floorTex,
        color: new THREE.Color('#4B3D37'),
      });
      const floorGeo = new THREE.CircleGeometry(OUTER_RADIUS, 160);
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      scene.add(floorMesh);

      const ceilingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#342925'),
        side: THREE.BackSide,
      });
      const ceilingGeo = new THREE.CircleGeometry(OUTER_RADIUS, 160);
      const ceilingMesh = new THREE.Mesh(ceilingGeo, ceilingMat);
      ceilingMesh.rotation.x = -Math.PI / 2;
      ceilingMesh.position.y = WALL_HEIGHT;
      scene.add(ceilingMesh);

      const buildTexturesForFolios = (list: MemoryFolio[]) => {
        const fTex = list.map((folio) => {
          const c = document.createElement('canvas');
          drawMemoryFolioToCanvas(folio, c, 567, 763);
          const tex = new THREE.CanvasTexture(c);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAnisotropy;
          return tex;
        });
        const lDusk = list.map((f) => createWallLabelTexture(f, false));
        const lLight = list.map((f) => createWallLabelTexture(f, true));
        return { fTex, lDusk, lLight };
      };

      const initialBuilt = buildTexturesForFolios(foliosRef.current);
      let folioTextures = initialBuilt.fTex;
      let labelTexturesDusk = initialBuilt.lDusk;
      let labelTexturesLight = initialBuilt.lLight;

      const haloTex = createHaloTexture();
      const shadowTex = createShadowTexture();

      const outerHaloGeo = createCurvedGlowGeometry(
        PRINT_WIDTH * 1.75,
        PRINT_HEIGHT * 1.6,
        OUTER_RADIUS - 0.02,
        1
      );
      const innerHaloGeo = createCurvedGlowGeometry(
        PRINT_WIDTH * 1.75,
        PRINT_HEIGHT * 1.6,
        INNER_RADIUS + 0.02,
        -1
      );
      const shadowGeo = new THREE.PlaneGeometry(PRINT_WIDTH * 1.25, PRINT_HEIGHT * 1.18);
      const frameGeo = new THREE.BoxGeometry(PRINT_WIDTH + 0.08, PRINT_HEIGHT + 0.08, 0.06);
      const printGeo = new THREE.PlaneGeometry(PRINT_WIDTH, PRINT_HEIGHT);
      const labelGeo = new THREE.PlaneGeometry(0.92, (0.92 * 260) / 640);

      const frameMaterial = new THREE.MeshBasicMaterial({ color: 0xb8893e });
      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      });
      const haloMaterials: THREE.MeshBasicMaterial[] = [];
      const labelMaterials: THREE.MeshBasicMaterial[] = [];

      const framesMeta = buildHallFramesMeta();
      const printHitMeshes: THREE.Mesh[] = [];
      const frameGroupsById = new Map<
        string,
        { group: THREE.Group; meta: HallFrameMeta; folio: MemoryFolio; printMesh: THREE.Mesh }
      >();

      for (let i = 0; i < framesMeta.length; i++) {
        const meta = framesMeta[i];
        const fCount = Math.max(1, foliosRef.current.length);
        meta.folioIndex = (meta.wall === 'outer' ? i : i + 4) % fCount;
        const folio = foliosRef.current[meta.folioIndex];
        const group = new THREE.Group();

        const px = meta.radius * Math.cos(meta.angle);
        const pz = meta.radius * Math.sin(meta.angle);
        group.position.set(px, 0, pz);

        if (meta.wall === 'outer') {
          group.lookAt(0, 0, 0);
        } else {
          group.lookAt(px * 2, 0, pz * 2);
        }

        // 1. Curved top-down picture-light glow halo
        const haloMat = new THREE.MeshBasicMaterial({
          map: haloTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.92,
        });
        haloMaterials.push(haloMat);
        const haloMesh = new THREE.Mesh(
          meta.wall === 'outer' ? outerHaloGeo : innerHaloGeo,
          haloMat
        );
        haloMesh.position.set(0, PRINT_Y + 0.276 * PRINT_HEIGHT, 0.005);
        group.add(haloMesh);

        // 2. Soft drop shadow
        const shadowMesh = new THREE.Mesh(shadowGeo, shadowMaterial);
        shadowMesh.position.set(0.05, PRINT_Y - 0.06, 0.01);
        group.add(shadowMesh);

        // 3. Gilded brass frame (#B8893E)
        const frameMesh = new THREE.Mesh(frameGeo, frameMaterial);
        frameMesh.position.set(0, PRINT_Y, 0.045);
        group.add(frameMesh);

        // 4. Crisp folio plate
        const printMat = new THREE.MeshBasicMaterial({
          map: folioTextures[meta.folioIndex],
        });
        const printMesh = new THREE.Mesh(printGeo, printMat);
        printMesh.position.set(0, PRINT_Y, 0.077);
        printMesh.userData = { meta, folio };
        group.add(printMesh);
        printHitMeshes.push(printMesh);

        // 5. Editorial wall label
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTexturesDusk[meta.folioIndex],
          transparent: true,
          depthWrite: false,
        });
        labelMaterials.push(labelMat);
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.position.set(-PRINT_WIDTH / 2 + 0.46, PRINT_Y - PRINT_HEIGHT / 2 - 0.42, 0.02);
        labelMesh.userData = { folioIndex: meta.folioIndex };
        group.add(labelMesh);

        scene.add(group);
        frameGroupsById.set(meta.id, { group, meta, folio, printMesh });
      }

      // Golden Graph Connection Arcs across outer & inner frames (toggled by Graph Links switch)
      const connectionGroup = new THREE.Group();
      const arcMat = new THREE.LineBasicMaterial({
        color: 0xf3b562,
        transparent: true,
        opacity: 0.65,
      });
      const outerFrames = framesMeta.filter((m) => m.wall === 'outer');
      const innerFrames = framesMeta.filter((m) => m.wall === 'inner');
      for (let i = 0; i < 12; i++) {
        const oFrame = outerFrames[(i * 3) % outerFrames.length];
        const iFrame = innerFrames[(i * 2 + 1) % innerFrames.length];
        const p0 = new THREE.Vector3(
          oFrame.radius * Math.cos(oFrame.angle),
          PRINT_Y + PRINT_HEIGHT * 0.45,
          oFrame.radius * Math.sin(oFrame.angle)
        );
        const p2 = new THREE.Vector3(
          iFrame.radius * Math.cos(iFrame.angle),
          PRINT_Y + PRINT_HEIGHT * 0.45,
          iFrame.radius * Math.sin(iFrame.angle)
        );
        const midAngle = (oFrame.angle + iFrame.angle) * 0.5;
        const p1 = new THREE.Vector3(
          15.1 * Math.cos(midAngle),
          PRINT_Y + 1.85,
          15.1 * Math.sin(midAngle)
        );
        const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
        const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
        connectionGroup.add(new THREE.Line(arcGeo, arcMat));
      }
      scene.add(connectionGroup);

      // Update wall frames & labels dynamically whenever folios or fonts update
      let alive = true;
      const syncFolios = (nextFolios: MemoryFolio[]) => {
        if (!alive || nextFolios.length === 0) return;
        const prevFTex = folioTextures;
        const prevDusk = labelTexturesDusk;
        const prevLight = labelTexturesLight;

        const rebuilt = buildTexturesForFolios(nextFolios);
        folioTextures = rebuilt.fTex;
        labelTexturesDusk = rebuilt.lDusk;
        labelTexturesLight = rebuilt.lLight;

        const wantDay = switchesRef.current.daylight;
        let idx = 0;
        for (const entry of frameGroupsById.values()) {
          const fIdx = (entry.meta.wall === 'outer' ? idx : idx + 4) % nextFolios.length;
          entry.meta.folioIndex = fIdx;
          entry.folio = nextFolios[fIdx];
          entry.printMesh.userData = { meta: entry.meta, folio: entry.folio };
          const pMat = entry.printMesh.material as THREE.MeshBasicMaterial;
          pMat.map = folioTextures[fIdx];
          pMat.needsUpdate = true;

          labelMaterials[idx].map = wantDay ? labelTexturesLight[fIdx] : labelTexturesDusk[fIdx];
          labelMaterials[idx].needsUpdate = true;
          idx += 1;
        }

        prevFTex.forEach((t) => t.dispose());
        prevDusk.forEach((t) => t.dispose());
        prevLight.forEach((t) => t.dispose());
      };

      syncFoliosFnRef.current = syncFolios;

      document.fonts?.ready.then(() => {
        if (!alive) return;
        syncFolios(foliosRef.current);
      });

      // Camera state
      const smallMq = window.matchMedia(SMALL_SCREEN_QUERY);
      let isPortraitSmall = smallMq.matches && window.innerHeight > window.innerWidth;
      let walkOffset = getWalkOffset(isPortraitSmall);

      const walkEndPose = getWalkPose(walkOffset, isPortraitSmall);
      let pose: CameraPose = { ...walkEndPose };
      let manualOffset = 0;
      const getScrollAngle = () => getScrollWallAngle(scrollProgressRef.current);
      let lastScrollAngle = getScrollAngle();
      let thTarget = walkOffset + manualOffset + lastScrollAngle;
      let introElapsed = reducedMotion ? 1.4 : 0;
      const introDuration = reducedMotion ? 0 : 1.4;

      let focusState: {
        active: boolean;
        frameId: string | null;
        folio: MemoryFolio | null;
        from: CameraPose;
        to: CameraPose;
        elapsed: number;
        returningToWalk: boolean;
      } = {
        active: false,
        frameId: null,
        folio: null,
        from: { ...pose },
        to: { ...pose },
        elapsed: 0,
        returningToWalk: false,
      };

      const startFocusGlide = (meta: HallFrameMeta, folio: MemoryFolio) => {
        const to = getFocusPose(meta.wall, meta.angle, pose.th, isPortraitSmall);
        focusState = {
          active: true,
          frameId: meta.id,
          folio,
          from: { ...pose },
          to,
          elapsed: reducedMotion ? FOCUS_GLIDE_SECONDS : 0,
          returningToWalk: false,
        };
        callbacksRef.current.onFocusChange({ frameId: meta.id, folio });
      };

      const stepBackToWalk = () => {
        if (!focusState.active && !focusState.returningToWalk) return;
        const nextWalkTh = pose.th + walkOffset * 0.4;
        manualOffset = nextWalkTh - walkOffset - getScrollAngle();
        thTarget = nextWalkTh;
        const to = getWalkPose(nextWalkTh, isPortraitSmall);
        focusState = {
          active: false,
          frameId: null,
          folio: null,
          from: { ...pose },
          to,
          elapsed: reducedMotion ? FOCUS_GLIDE_SECONDS : 0,
          returningToWalk: true,
        };
        callbacksRef.current.onFocusChange(null);
      };

      controlsRef.current = {
        stepSlot: (deltaSlots: number) => {
          if (focusState.active) stepBackToWalk();
          const currentScrollAngle = getScrollAngle();
          const snapped = stepSlotTarget(walkOffset + manualOffset + currentScrollAngle, walkOffset, deltaSlots);
          manualOffset = snapped - walkOffset - currentScrollAngle;
          thTarget = snapped;
          callbacksRef.current.onUserWalkInteract();
        },
        jumpToAngle: (angle: number) => {
          if (focusState.active) stepBackToWalk();
          const currentScrollAngle = getScrollAngle();
          const target = shortestAngleAround(angle, pose.th);
          manualOffset = target - walkOffset - currentScrollAngle;
          thTarget = target;
          callbacksRef.current.onUserWalkInteract();
        },
        focusFolio: (folioIndex: number) => {
          const currentFolios = foliosRef.current;
          const targetIdx = ((folioIndex % currentFolios.length) + currentFolios.length) % currentFolios.length;
          const candidates = framesMeta.filter((m) => m.folioIndex === targetIdx && m.wall === 'outer');
          let best = candidates[0] ?? framesMeta[0];
          let bestDist = Infinity;
          for (const c of candidates) {
            const wrapped = shortestAngleAround(c.angle, pose.th);
            const dist = Math.abs(wrapped - pose.th);
            if (dist < bestDist) {
              bestDist = dist;
              best = c;
            }
          }
          startFocusGlide(best, currentFolios[best.folioIndex] ?? currentFolios[0]);
        },
        stepBack: () => {
          stepBackToWalk();
        },
      };

      // Resize handling
      let viewW = 1440;
      let viewH = 900;
      const resize = () => {
        viewW = container.clientWidth || window.innerWidth;
        viewH = container.clientHeight || window.innerHeight;
        isPortraitSmall = smallMq.matches && viewH > viewW;
        walkOffset = getWalkOffset(isPortraitSmall);

        camera.fov = viewW >= viewH ? 56 : 70;
        camera.aspect = viewW / Math.max(1, viewH);
        camera.updateProjectionMatrix();
        renderer.setSize(viewW, viewH, false);
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      // Pointer drag / click / raycast hover
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      let pointerDown = false;
      let dragging = false;
      let downX = 0;
      let downY = 0;
      let downManualOffset = manualOffset;

      const updatePill = (show: boolean, clientX?: number, clientY?: number) => {
        const pill = pillRef.current;
        if (!pill) return;
        if (!show) {
          pill.style.opacity = '0';
          return;
        }
        pill.style.opacity = '1';
        if (typeof clientX === 'number' && typeof clientY === 'number') {
          pill.style.left = `${clientX}px`;
          pill.style.top = `${clientY}px`;
          pill.style.transform = 'translate(-50%, -50%)';
        }
      };

      const pickFrame = (clientX: number, clientY: number): THREE.Intersection | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(printHitMeshes, false);
        return hits[0] ?? null;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        pointerDown = true;
        dragging = false;
        downX = e.clientX;
        downY = e.clientY;
        downManualOffset = manualOffset;
        renderer.domElement.setPointerCapture?.(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        if (pointerDown) {
          const dx = e.clientX - downX;
          const dy = e.clientY - downY;
          if (!dragging && Math.hypot(dx, dy) > 6) {
            dragging = true;
            if (focusState.active) stepBackToWalk();
            renderer.domElement.style.cursor = 'grabbing';
            updatePill(false);
            callbacksRef.current.onUserWalkInteract();
          }
          if (dragging) {
            const primaryDelta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
            const sensitivity = isPortraitSmall ? 0.0042 : 0.0022;
            manualOffset = downManualOffset + primaryDelta * sensitivity;
            thTarget = walkOffset + manualOffset + getScrollAngle();
          }
          return;
        }

        // Hover check
        const hit = pickFrame(e.clientX, e.clientY);
        if (hit && hit.distance < 24) {
          renderer.domElement.style.cursor = 'pointer';
          const hitMeta = hit.object.userData?.meta as HallFrameMeta | undefined;
          if (focusState.active && hitMeta?.id === focusState.frameId) {
            updatePill(true, e.clientX, e.clientY);
          } else {
            updatePill(false);
          }
        } else {
          renderer.domElement.style.cursor = 'grab';
          updatePill(false);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!pointerDown) return;
        pointerDown = false;
        renderer.domElement.style.cursor = 'grab';
        if (dragging) {
          dragging = false;
          return;
        }

        const hit = pickFrame(e.clientX, e.clientY);
        if (hit && hit.distance < 26) {
          const meta = hit.object.userData?.meta as HallFrameMeta | undefined;
          const folio = hit.object.userData?.folio as MemoryFolio | undefined;
          if (meta && folio) {
            if (focusState.active && focusState.frameId === meta.id) {
              callbacksRef.current.onOpenFolio(folio);
            } else {
              startFocusGlide(meta, folio);
            }
            return;
          }
        }

        if (focusState.active) {
          stepBackToWalk();
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if (e.key === 'Escape' && focusState.active) {
          stepBackToWalk();
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'w' || e.key === 'W') {
          if (e.key === 'ArrowRight') e.preventDefault();
          controlsRef.current?.stepSlot(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 's' || e.key === 'S') {
          if (e.key === 'ArrowLeft') e.preventDefault();
          controlsRef.current?.stepSlot(-1);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);

      // Signal ready for wipe loader
      callbacksRef.current.onSceneReady();

      // Smooth theme interpolation targets
      const duskOuterTint = new THREE.Color('#6B574E');
      const duskInnerTint = new THREE.Color('#776258');
      const duskFloorTint = new THREE.Color('#5E4D44');
      const duskCeilingTint = new THREE.Color('#473934');
      const sunlitTint = new THREE.Color('#FFFFFF');
      const sunlitCeilingTint = new THREE.Color('#EAE0C8');

      let daylightBlend = switchesRef.current.daylight ? 1 : 0;
      let lanternBlend = switchesRef.current.lanterns ? 1 : 0;
      let lastLabelDaylight = switchesRef.current.daylight;

      let lastTime = performance.now();
      let raf = 0;
      let frameTick = 0;

      const projVec = new THREE.Vector3();

      const animate = (now: number) => {
        if (!alive) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        // Smooth switch blending
        const targetDay = switchesRef.current.daylight ? 1 : 0;
        const targetLantern = switchesRef.current.lanterns ? 1 : 0;
        daylightBlend += (targetDay - daylightBlend) * (reducedMotion ? 1 : Math.min(1, dt * 6));
        lanternBlend += (targetLantern - lanternBlend) * (reducedMotion ? 1 : Math.min(1, dt * 7));

        activeBg.copy(duskBg).lerp(sunlitBg, daylightBlend);
        fog.color.copy(activeBg);
        fog.near = 12 + daylightBlend * 4;
        fog.far = 48 + daylightBlend * 8;

        outerMat.color.copy(duskOuterTint).lerp(sunlitTint, daylightBlend);
        innerMat.color.copy(duskInnerTint).lerp(sunlitTint, daylightBlend);
        floorMat.color.copy(duskFloorTint).lerp(sunlitTint, daylightBlend);
        ceilingMat.color.copy(duskCeilingTint).lerp(sunlitCeilingTint, daylightBlend);

        const haloOpacity = 0.08 + lanternBlend * 0.88;
        for (const hMat of haloMaterials) {
          hMat.opacity = haloOpacity * (1 - daylightBlend * 0.35);
        }

        connectionGroup.visible = switchesRef.current.graphLinks;
        arcMat.opacity = switchesRef.current.daylight ? 0.8 : 0.65;

        const wantDayLabel = daylightBlend > 0.55;
        if (wantDayLabel !== lastLabelDaylight) {
          lastLabelDaylight = wantDayLabel;
          for (let idx = 0; idx < labelMaterials.length; idx++) {
            const fIdx = framesMeta[idx].folioIndex;
            labelMaterials[idx].map = wantDayLabel ? labelTexturesLight[fIdx] : labelTexturesDusk[fIdx];
            labelMaterials[idx].needsUpdate = true;
          }
        }

        // Scroll-driven full 360-degree wall rotation across the sticky runway
        const currentScrollAngle = getScrollAngle();
        if (Math.abs(currentScrollAngle - lastScrollAngle) > 0.002) {
          lastScrollAngle = currentScrollAngle;
          if (focusState.active) {
            stepBackToWalk();
          }
        }
        if (!focusState.active && !focusState.returningToWalk) {
          thTarget = walkOffset + manualOffset + currentScrollAngle;
        }

        // Camera progression
        if (introElapsed < introDuration) {
          introElapsed = Math.min(introDuration, introElapsed + dt);
          const t = introElapsed / introDuration;
          const easeExpo = 1 - Math.pow(2, -10 * t);
          const wp = getWalkPose(thTarget, isPortraitSmall);
          pose = {
            th: wp.th + 0.16 * (1 - easeExpo),
            r: wp.r - 0.35 * (1 - easeExpo),
            yaw: wp.yaw,
            y: wp.y,
            pitch: wp.pitch,
          };
        } else if (focusState.active || focusState.returningToWalk) {
          focusState.elapsed = Math.min(FOCUS_GLIDE_SECONDS, focusState.elapsed + dt);
          const t = FOCUS_GLIDE_SECONDS > 0 ? focusState.elapsed / FOCUS_GLIDE_SECONDS : 1;
          pose = interpolateFocusPose(focusState.from, focusState.to, t);
          if (t >= 1 && focusState.returningToWalk) {
            focusState.returningToWalk = false;
            thTarget = pose.th;
          }
        } else {
          const wp = getWalkPose(thTarget, isPortraitSmall);
          const nextTh = reducedMotion ? wp.th : stepWalkAngle(pose.th, wp.th, dt);
          pose = { ...wp, th: nextTh };
        }

        // Apply pose to Three.js camera
        const camX = pose.r * Math.cos(pose.th);
        const camZ = pose.r * Math.sin(pose.th);
        camera.position.set(camX, pose.y, camZ);

        const tanX = Math.sin(pose.th);
        const tanZ = -Math.cos(pose.th);
        const normX = Math.cos(pose.th);
        const normZ = Math.sin(pose.th);

        const dirX = Math.cos(pose.yaw) * tanX + Math.sin(pose.yaw) * normX;
        const dirZ = Math.cos(pose.yaw) * tanZ + Math.sin(pose.yaw) * normZ;

        camera.lookAt(camX + dirX, pose.y + pose.pitch, camZ + dirZ);
        renderer.render(scene, camera);

        // Throttle React minimap + pin projections (~20fps is plenty and ultra smooth)
        frameTick += 1;
        if (frameTick % 3 === 0) {
          callbacksRef.current.onMinimapUpdate(
            getMinimapRingState(pose.th, pose.yaw, pose.r)
          );

          if (switchesRef.current.pins && !focusState.active) {
            const visiblePins: VisiblePinProjection[] = [];
            const seenFolios = new Set<number>();
            const candidates: Array<{ dist: number; pin: VisiblePinProjection }> = [];

            for (const entry of frameGroupsById.values()) {
              if (seenFolios.has(entry.folio.index)) continue;
              entry.printMesh.getWorldPosition(projVec);
              const dist = projVec.distanceTo(camera.position);
              if (dist < 2.2 || dist > 15) continue;

              const v = projVec.clone().project(camera);
              if (v.z > 1) continue;
              const sx = (v.x * 0.5 + 0.5) * viewW;
              const sy = (-v.y * 0.5 + 0.5) * viewH;
              if (sx < viewW * 0.14 || sx > viewW * 0.86 || sy < viewH * 0.16 || sy > viewH * 0.72) {
                continue;
              }
              seenFolios.add(entry.folio.index);
              candidates.push({
                dist,
                pin: {
                  frameId: entry.meta.id,
                  folio: entry.folio,
                  x: sx,
                  y: sy,
                  visible: true,
                },
              });
            }

            candidates.sort((a, b) => a.dist - b.dist);
            for (const item of candidates.slice(0, 3)) {
              visiblePins.push(item.pin);
            }
            callbacksRef.current.onPinsProject(visiblePins);
          } else {
            callbacksRef.current.onPinsProject([]);
          }
        }

        raf = requestAnimationFrame(animate);
      };

      raf = requestAnimationFrame(animate);

      return () => {
        alive = false;
        syncFoliosFnRef.current = null;
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);

        outerGeo.dispose();
        innerGeo.dispose();
        floorGeo.dispose();
        ceilingGeo.dispose();
        outerHaloGeo.dispose();
        innerHaloGeo.dispose();
        shadowGeo.dispose();
        frameGeo.dispose();
        printGeo.dispose();
        labelGeo.dispose();

        outerTex.dispose();
        innerTex.dispose();
        floorTex.dispose();
        haloTex.dispose();
        shadowTex.dispose();
        folioTextures.forEach((t) => t.dispose());
        labelTexturesDusk.forEach((t) => t.dispose());
        labelTexturesLight.forEach((t) => t.dispose());

        outerMat.dispose();
        innerMat.dispose();
        floorMat.dispose();
        ceilingMat.dispose();
        frameMaterial.dispose();
        shadowMaterial.dispose();
        arcMat.dispose();
        haloMaterials.forEach((m) => m.dispose());
        labelMaterials.forEach((m) => m.dispose());

        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [reducedMotion]);

    useEffect(() => {
      syncFoliosFnRef.current?.(folios);
    }, [folios]);

    return (
      <div
        ref={containerRef}
        className="relative h-full w-full select-none touch-none"
        aria-label="Interactive 3D curved gallery of Mindora context folios"
      >
        <div
          ref={pillRef}
          className="pointer-events-none fixed z-30 rounded-full border border-[#B8893E]/50 bg-[#FBF4E2] px-4 py-2 font-mono text-[11px] font-medium tracking-[0.14em] text-[#2A1C12] uppercase shadow-lg transition-opacity duration-150"
          style={{ opacity: 0 }}
        >
          Open Folio →
        </div>
      </div>
    );
  }
);
