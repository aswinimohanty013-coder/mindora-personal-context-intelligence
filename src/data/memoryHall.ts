import { WorkbenchTab } from '../types/mindora';

export interface MemoryFolio {
  index: number;
  id: string;
  code: string;
  title: string;
  category: string;
  date: string;
  status: string;
  summary: string;
  fullStory: string;
  highlightMetric: string;
  entities: string[];
  linkedIntention: string;
  privacyRule: string;
  linkedTab: WorkbenchTab;
  palette: {
    paperTop: string;
    paperBottom: string;
    ink: string;
    accent: string;
    secondary: string;
    wash: string;
  };
  pinHint: {
    title: string;
    text: string;
    badge: string;
  };
}

export const MEMORY_HALL_FOLIOS: MemoryFolio[] = [
  {
    index: 0,
    id: 'folio-python-app',
    code: 'FOLIO 01',
    title: '30-Day Python App',
    category: 'Intention',
    date: 'Nov 18',
    status: 'Stalled',
    summary: 'I want to learn Python and build my first working application within 30 days.',
    fullStory:
      'Captured on Nov 18 as a concrete execution milestone. Mindora links subsequent tutorial sessions and check-ins to reveal how passive study quietly replaced hands-on building.',
    highlightMetric: '14h Tutorials · 0 Scripts',
    entities: ['Python', '30-Day First App', 'CSV Parser'],
    linkedIntention: 'Ship first small utility within 30 days',
    privacyRule: 'Stored locally in browser ledger · Full edit & JSON export control',
    linkedTab: 'intentions',
    palette: {
      paperTop: '#FBF4E2',
      paperBottom: '#EFE1C0',
      ink: '#2A1C12',
      accent: '#C97B2E',
      secondary: '#5A3418',
      wash: 'rgba(243, 181, 98, 0.34)',
    },
    pinHint: {
      title: '30-Day Python App',
      text: 'Declared Nov 18. Linked to 2 study sessions and 1 stalled check-in.',
      badge: 'Intention',
    },
  },
  {
    index: 1,
    id: 'folio-tutorial-drift',
    code: 'FOLIO 02',
    codeShort: '02',
    title: 'Tutorial Drift Signal',
    category: 'Observation',
    date: 'Dec 08',
    status: 'Tension Detected',
    summary: 'Watched Python playlists for three evenings without opening a local project folder.',
    fullStory:
      'Mindora detects quiet behavioral drift by comparing daily activity logs against declared goals—separating factual study hours from inferred strategic alignment.',
    highlightMetric: '3 Evenings · Passive Loop',
    entities: ['Tutorial Study', 'Python', 'Execution Gap'],
    linkedIntention: 'Pivot toward 45-min starter script',
    privacyRule: 'Computed locally without cloud scraping or background tracking',
    linkedTab: 'ai',
    palette: {
      paperTop: '#F9F0DB',
      paperBottom: '#EBD7B1',
      ink: '#2A1C12',
      accent: '#B85D3B',
      secondary: '#6B4226',
      wash: 'rgba(205, 118, 72, 0.25)',
    },
    pinHint: {
      title: 'Tutorial Drift Signal',
      text: 'Mindora surfaced tension between video study and building.',
      badge: 'Signal',
    },
  } as MemoryFolio,
  {
    index: 2,
    id: 'folio-scope-lock',
    code: 'FOLIO 03',
    title: 'Mindora 0.1 Scope',
    category: 'Decision',
    date: 'Dec 04',
    status: 'Locked',
    summary: 'Keep Mindora 0.1 scoped to six focused MVP modules with zero hidden auto-sync.',
    fullStory:
      'Architectural decisions stay linked to product prototypes so future scope creep—like unrequested calendar or email scraping—triggers an immediate gentle check.',
    highlightMetric: '6 Modules · Zero Scraping',
    entities: ['Mindora 0.1', 'Privacy by Default', 'MVP Boundary'],
    linkedIntention: 'Ship narrow prototype to 15 beta testers',
    privacyRule: 'Explicit consent before any external context query',
    linkedTab: 'control',
    palette: {
      paperTop: '#FBF4E2',
      paperBottom: '#E9DCC0',
      ink: '#2A1C12',
      accent: '#6E7D5B',
      secondary: '#424E35',
      wash: 'rgba(130, 148, 108, 0.26)',
    },
    pinHint: {
      title: 'Mindora 0.1 Scope',
      text: 'Six core modules locked on Dec 04 to preserve calm clarity.',
      badge: 'Decision',
    },
  },
  {
    index: 3,
    id: 'folio-evidence-trust',
    code: 'FOLIO 04',
    title: 'Evidence & Trust',
    category: 'Insight',
    date: 'Dec 11',
    status: 'Validated',
    summary: 'Reviewing feedback with Maya confirmed citations dissolve black-box AI skepticism.',
    fullStory:
      'Every Contextual AI synthesis separates remembered facts from inferred observations, attaching clickable source record IDs you can verify or correct inline.',
    highlightMetric: '100% Cited · Maya Review',
    entities: ['Maya', 'Mindora 0.1', 'Evidence Citations'],
    linkedIntention: 'Prioritize user-editable memory provenance',
    privacyRule: 'Every AI citation traces back to an editable local record',
    linkedTab: 'ai',
    palette: {
      paperTop: '#FAF3E3',
      paperBottom: '#EDE0C4',
      ink: '#2A1C12',
      accent: '#B8893E',
      secondary: '#5A3418',
      wash: 'rgba(241, 213, 138, 0.38)',
    },
    pinHint: {
      title: 'Evidence & Trust',
      text: 'Maya validated separating facts from inferred observations.',
      badge: 'Insight',
    },
  },
  {
    index: 4,
    id: 'folio-deep-work',
    code: 'FOLIO 05',
    title: '08:30 Deep Work',
    category: 'Boundary',
    date: 'Dec 01',
    status: 'Shifted',
    summary: 'Protect 08:30–11:00 weekdays for architectural writing before opening messages.',
    fullStory:
      'Three consecutive morning standup syncs collided with your protected focus boundary. Mindora flags the quiet calendar drift before weeks slip away.',
    highlightMetric: '3 Morning Calls · Drift',
    entities: ['Morning Deep Work', 'Focus Boundary', 'Calendar Sync'],
    linkedIntention: 'Reclaim Tue & Thu writing mornings',
    privacyRule: 'Check-ins logged intentionally—never read silently from email',
    linkedTab: 'intentions',
    palette: {
      paperTop: '#F9F2DF',
      paperBottom: '#EADBB9',
      ink: '#2A1C12',
      accent: '#9A6338',
      secondary: '#5A3418',
      wash: 'rgba(184, 137, 62, 0.28)',
    },
    pinHint: {
      title: '08:30 Deep Work',
      text: 'Three morning meetings crossed your protected writing window.',
      badge: 'Boundary',
    },
  },
  {
    index: 5,
    id: 'folio-creative-focus',
    code: 'FOLIO 06',
    title: 'Creative Portfolio',
    category: 'Intention',
    date: 'Nov 24',
    status: 'Active',
    summary: 'Curate twelve final frames and ship the photography folio before tweaking motion.',
    fullStory:
      'Captures the recurring pattern where layout polish postpones publishing. Mindora brings your original deadline forward alongside a crisp micro-milestone.',
    highlightMetric: '12 Frames · Publish First',
    entities: ['Creative Focus', 'Photography Folio', 'Release Milestone'],
    linkedIntention: 'Lock 12 final photographs tonight',
    privacyRule: 'User-owned goal history with instant archival',
    linkedTab: 'capture',
    palette: {
      paperTop: '#FBF5E6',
      paperBottom: '#EFE2C5',
      ink: '#2A1C12',
      accent: '#8C6247',
      secondary: '#4B3122',
      wash: 'rgba(218, 168, 108, 0.30)',
    },
    pinHint: {
      title: 'Creative Portfolio',
      text: 'Curate 12 final photographs before refining transition timing.',
      badge: 'Active',
    },
  },
  {
    index: 6,
    id: 'folio-weekly-synthesis',
    code: 'FOLIO 07',
    title: 'Weekly Context Review',
    category: 'Review',
    date: 'Dec 16',
    status: '4 Themes',
    summary: 'Surfaces recurring entities, unfinished intentions, and decisions worth revisiting.',
    fullStory:
      'Each week Mindora distills scattered captures into clear signals—highlighting where energy clustered and which commitments quietly paused.',
    highlightMetric: '4 Themes · 3 Intentions',
    entities: ['Python', 'Mindora 0.1', 'Morning Deep Work'],
    linkedIntention: 'Weekly Sunday 15-minute clarity ritual',
    privacyRule: 'Generated on-device from your visible ledger',
    linkedTab: 'review',
    palette: {
      paperTop: '#FAF2DF',
      paperBottom: '#ECDAB6',
      ink: '#2A1C12',
      accent: '#7D5A44',
      secondary: '#5A3418',
      wash: 'rgba(243, 181, 98, 0.28)',
    },
    pinHint: {
      title: 'Weekly Context Review',
      text: 'Synthesizes recurring themes, blockers, and decisions to revisit.',
      badge: 'Review',
    },
  },
  {
    index: 7,
    id: 'folio-csv-milestone',
    code: 'FOLIO 08',
    title: 'CSV Parser Milestone',
    category: 'Next Step',
    date: 'Dec 18',
    status: 'Action Ready',
    summary: 'Replace one evening tutorial playlist with a focused 45-minute expense parser build.',
    fullStory:
      'Context intelligence only matters when it narrows ambiguity into one realistic next action grounded in what you actually care about finishing.',
    highlightMetric: '45 Min · Starter Build',
    entities: ['CSV Parser', 'First Application', 'Python'],
    linkedIntention: 'Initialize local script folder tonight',
    privacyRule: 'Action suggestions can be edited or dismissed anytime',
    linkedTab: 'capture',
    palette: {
      paperTop: '#FBF4E2',
      paperBottom: '#EFE1BE',
      ink: '#2A1C12',
      accent: '#B6772E',
      secondary: '#5A3418',
      wash: 'rgba(241, 213, 138, 0.36)',
    },
    pinHint: {
      title: 'CSV Parser Milestone',
      text: 'One 45-minute build milestone to unblock your 30-day Python goal.',
      badge: 'Next Step',
    },
  },
  {
    index: 8,
    id: 'folio-sovereign-ledger',
    code: 'FOLIO 09',
    title: 'Sovereign Memory Ledger',
    category: 'Privacy',
    date: 'Always',
    status: 'User Owned',
    summary: 'Inspect every extracted entity, edit any misconception, export JSON, or wipe clean.',
    fullStory:
      'Unlike opaque feeds or cloud note silos, your entire memory graph belongs strictly to you—portable as clean structured JSON from day one.',
    highlightMetric: 'Clean JSON · Zero Lock-In',
    entities: ['Privacy Control', 'JSON Export', 'User Ownership'],
    linkedIntention: 'Zero hidden training or ad telemetry',
    privacyRule: 'Permanent deletion and full export built into the core ledger',
    linkedTab: 'graph',
    palette: {
      paperTop: '#FBF5E4',
      paperBottom: '#EBDCC0',
      ink: '#2A1C12',
      accent: '#5A3418',
      secondary: '#8C6239',
      wash: 'rgba(184, 137, 62, 0.30)',
    },
    pinHint: {
      title: 'Sovereign Memory Ledger',
      text: 'Inspect, edit, export JSON, or delete any personal record.',
      badge: 'Privacy',
    },
  },
];

const thumbnailCache = new Map<number, string>();

/**
 * Renders a bespoke museum-grade Mindora editorial plate onto a 2D canvas.
 * Shared by both the Three.js 3D Curved Hall textures and DOM thumbnail frames.
 */
export function drawMemoryFolioToCanvas(
  folio: MemoryFolio,
  canvas: HTMLCanvasElement,
  width = 567,
  height = 763
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { palette } = folio;

  // Warm parchment paper backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, palette.paperTop);
  bg.addColorStop(1, palette.paperBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Candle-warm ambient wash near upper focal art zone
  const glow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.38,
    width * 0.04,
    width * 0.5,
    height * 0.4,
    width * 0.56
  );
  glow.addColorStop(0, palette.wash);
  glow.addColorStop(0.65, 'rgba(251, 244, 226, 0.14)');
  glow.addColorStop(1, 'rgba(251, 244, 226, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Architectural outer border & inner plate border
  const pad = Math.round(width * 0.056);
  ctx.strokeStyle = 'rgba(90, 52, 24, 0.24)';
  ctx.lineWidth = Math.max(1, width * 0.003);
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  const innerPad = Math.round(width * 0.078);
  ctx.strokeStyle = 'rgba(184, 137, 62, 0.42)';
  ctx.lineWidth = Math.max(1, width * 0.002);
  ctx.strokeRect(innerPad, innerPad, width - innerPad * 2, height - innerPad * 2);

  // Top plate metadata header
  ctx.fillStyle = palette.secondary;
  ctx.font = `500 ${Math.round(width * 0.032)}px "DM Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(folio.code, innerPad + width * 0.04, innerPad + height * 0.032);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(42, 28, 18, 0.64)';
  ctx.fillText(
    folio.date.toUpperCase(),
    width - innerPad - width * 0.04,
    innerPad + height * 0.032
  );

  // Center editorial architectural illustration unique per folio
  const cx = width * 0.5;
  const cy = height * 0.42;
  const r = width * 0.25;

  ctx.save();
  drawMotif(ctx, folio.index, cx, cy, r, palette.accent, palette.secondary, palette.ink);
  ctx.restore();

  // Horizontal archival rule above title block
  const ruleY = height * 0.69;
  ctx.strokeStyle = 'rgba(90, 52, 24, 0.22)';
  ctx.lineWidth = Math.max(1, width * 0.0022);
  ctx.beginPath();
  ctx.moveTo(innerPad + width * 0.04, ruleY);
  ctx.lineTo(width - innerPad - width * 0.04, ruleY);
  ctx.stroke();

  // Category pill label
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = `500 ${Math.round(width * 0.031)}px "DM Mono", monospace`;
  ctx.fillText(
    `${folio.category.toUpperCase()}  ·  ${folio.status.toUpperCase()}`,
    innerPad + width * 0.04,
    ruleY + height * 0.028
  );

  // Title in editorial Newsreader serif
  ctx.fillStyle = palette.ink;
  ctx.font = `500 ${Math.round(width * 0.068)}px "Newsreader", Georgia, serif`;
  ctx.fillText(folio.title, innerPad + width * 0.04, ruleY + height * 0.072);

  // Highlight metric footer
  ctx.fillStyle = 'rgba(42, 28, 18, 0.68)';
  ctx.font = `italic 400 ${Math.round(width * 0.041)}px "Newsreader", Georgia, serif`;
  ctx.fillText(folio.highlightMetric, innerPad + width * 0.04, ruleY + height * 0.148);

  // Subtle corner dot accent
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(width - innerPad - width * 0.055, ruleY + height * 0.165, width * 0.011, 0, Math.PI * 2);
  ctx.fill();
}

function drawMotif(
  ctx: CanvasRenderingContext2D,
  idx: number,
  cx: number,
  cy: number,
  r: number,
  accent: string,
  secondary: string,
  ink: string
): void {
  // Soft circular vellum medallion base
  const medallion = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 1.15);
  medallion.addColorStop(0, 'rgba(255, 252, 244, 0.86)');
  medallion.addColorStop(0.75, 'rgba(241, 213, 138, 0.24)');
  medallion.addColorStop(1, 'rgba(241, 213, 138, 0)');
  ctx.fillStyle = medallion;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const variant = idx % 9;
  if (variant === 0) {
    // Architectural compass & lantern arc
    ctx.strokeStyle = secondary;
    ctx.lineWidth = r * 0.025;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = r * 0.032;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.6, -Math.PI * 0.85, Math.PI * 0.25);
    ctx.stroke();

    // Compass needle
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.72);
    ctx.lineTo(cx + r * 0.14, cy);
    ctx.lineTo(cx, cy + r * 0.72);
    ctx.lineTo(cx - r * 0.14, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FBF4E2';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 1) {
    // Drifting wave horizons
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = i === 0 ? accent : 'rgba(90, 52, 24, 0.42)';
      ctx.lineWidth = i === 0 ? r * 0.038 : r * 0.018;
      ctx.beginPath();
      for (let t = -1; t <= 1.02; t += 0.08) {
        const x = cx + t * r * 0.95;
        const y = cy + i * r * 0.22 + Math.sin(t * Math.PI * 1.6 + i * 0.6) * r * 0.14;
        if (t === -1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(cx + r * 0.45, cy - r * 0.12, r * 0.075, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 2) {
    // Archway & six nested modules
    ctx.strokeStyle = secondary;
    ctx.lineWidth = r * 0.028;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.1, r * 0.72, Math.PI, 0);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.84);
    ctx.lineTo(cx - r * 0.72, cy + r * 0.84);
    ctx.closePath();
    ctx.stroke();

    const cols = 3;
    const rows = 2;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const bx = cx - r * 0.42 + col * r * 0.34;
        const by = cy - r * 0.02 + row * r * 0.34;
        ctx.fillStyle = (row + col) % 2 === 0 ? accent : 'rgba(90, 52, 24, 0.22)';
        ctx.fillRect(bx, by, r * 0.22, r * 0.22);
      }
    }
  } else if (variant === 3) {
    // Paired astrolabe rings linked by golden line
    ctx.strokeStyle = secondary;
    ctx.lineWidth = r * 0.025;
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.08, r * 0.48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = r * 0.03;
    ctx.beginPath();
    ctx.arc(cx + r * 0.3, cy + r * 0.08, r * 0.48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.08, r * 0.08, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.3, cy + r * 0.08, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 4) {
    // Architectural sun-dial colonnade
    for (let i = -2; i <= 2; i++) {
      const px = cx + i * r * 0.28;
      ctx.fillStyle = i === 0 ? accent : 'rgba(90, 52, 24, 0.28)';
      ctx.fillRect(px - r * 0.055, cy - r * 0.65, r * 0.11, r * 1.3);
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.03;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.85, cy + r * 0.32);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.32);
    ctx.stroke();
  } else if (variant === 5) {
    // Golden aperture shutter
    ctx.strokeStyle = secondary;
    ctx.lineWidth = r * 0.024;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.strokeStyle = i % 2 === 0 ? accent : secondary;
      ctx.lineWidth = r * 0.024;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.25, cy + Math.sin(a) * r * 0.25);
      ctx.lineTo(cx + Math.cos(a + 0.7) * r * 0.8, cy + Math.sin(a + 0.7) * r * 0.8);
      ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 6) {
    // Four quadrants & index nodes
    ctx.strokeStyle = 'rgba(90, 52, 24, 0.32)';
    ctx.lineWidth = r * 0.02;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.85, cy);
    ctx.lineTo(cx + r * 0.85, cy);
    ctx.moveTo(cx, cy - r * 0.85);
    ctx.lineTo(cx, cy + r * 0.85);
    ctx.stroke();

    const pts = [
      [-0.45, -0.45],
      [0.45, -0.35],
      [0.38, 0.48],
      [-0.48, 0.35],
    ];
    ctx.strokeStyle = accent;
    ctx.lineWidth = r * 0.028;
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(cx + px * r, cy + py * r);
      else ctx.lineTo(cx + px * r, cy + py * r);
    });
    ctx.closePath();
    ctx.stroke();

    pts.forEach(([px, py]) => {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(cx + px * r, cy + py * r, r * 0.085, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (variant === 7) {
    // Ascending milestone stairs bathed in amber beam
    for (let s = 0; s < 5; s++) {
      const sx = cx - r * 0.7 + s * r * 0.28;
      const sy = cy + r * 0.52 - s * r * 0.24;
      ctx.fillStyle = s === 4 ? accent : 'rgba(90, 52, 24, 0.32)';
      ctx.fillRect(sx, sy, r * 0.34, r * 0.16);
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx + r * 0.45, cy - r * 0.62, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sealed vault arch & concentric lock rings
    ctx.strokeStyle = secondary;
    ctx.lineWidth = r * 0.026;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FBF4E2';
    ctx.fillRect(cx - r * 0.04, cy - r * 0.12, r * 0.08, r * 0.24);
  }
}

/**
 * Generates or returns a cached crisp data URL for DOM views (List View, Detail Inspection, Drawer).
 */
export function getMemoryFolioImageUrl(folio: MemoryFolio): string {
  const existing = thumbnailCache.get(folio.index);
  if (existing) return existing;
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  drawMemoryFolioToCanvas(folio, canvas, 567, 763);
  const url = canvas.toDataURL('image/png');
  thumbnailCache.set(folio.index, url);
  return url;
}
