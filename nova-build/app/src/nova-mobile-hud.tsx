import React, { useState, useEffect, useMemo, useCallback } from 'react';
const otaPost=(type)=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({type}))}catch{}};
const isFakeAddr=a=>/nova-pc\.local/i.test(String(a||''));
const normAddr=a=>{a=String(a||'').trim().replace(/\s+/g,'').replace(/^https?:\/\//i,'').replace(/\/.*$/,'');a=a.replace(/:8443$/i,':8765');if(a&&!/\:\d+$/.test(a))a+=':8765';return a?'http://'+a:''};
const mapHelperEntries=(hlp)=>{const seen=new Set(),out=[];for(const it of hlp?.items||[]){const k=it.id||it.hash;if(seen.has(k)||(it.hash&&seen.has(it.hash)))continue;seen.add(k);if(it.hash)seen.add(it.hash);out.push({id:it.id,hash:it.hash,helper:it.helper,symbol:it.symbol,kind:it.type||'message',version:String(it.version||'').replace(/^v/,''),whatsNew:it.title,report:[it.detail,(it.sources||[]).join(' · ')].filter(Boolean).join(' — '),status:it.status==='unread'?'PENDING_APPROVAL':it.status==='approved'?'APPROVED (NOT INSTALLED)':String(it.status||'').toUpperCase(),unread:!!it.unread,timestamp:it.timestamp});}return out;};
const helperAlerts=(entries)=>entries.map(e=>({id:e.id,helper:e.helper,unread:e.unread,title:`${e.symbol||''} ${e.helper}: ${e.whatsNew}`,detail:e.report}));

const STORAGE_KEY = 'nova_mobile_one_time_pairing_v1';

const INITIAL_MOBILE_STATE = {
  firstRun: {
    assistantName: 'NOVA',
    wakeWord: 'Hey Nova',
    voiceProfile: 'Calm Local Synth v1',
    ownerMode: 'Single Owner Private',
  },
  brainIdentity: {
    instanceName: 'NOVA Private Core',
    brainId: 'nova-private-core-01',
    architecture: 'From-Scratch Python/PyTorch Small Transformer (No API / No Ollama)',
    syncState: 'UNPAIRED',
    pcHardwareTelemetry: {
      cpuTemp: null,
      cpuLoad: null,
      gpuTemp: null,
      gpuLoad: null,
      ramSummary: '32.0 GB',
      ramLoad: null,
      source: 'UNRECORDED',
      recordedAt: null,
    },
  },
  phoneLink: {
    pairedOnce: false,
    pcAddress: '',
    pairedDeviceName: null,
    pairedAt: null,
    lastSeenAt: null,
    connectedToPc: false,
    connectionError: null,
  },
  lockdown: {
    engaged: false,
    reason: 'Standby — no active training lockdown',
  },
  verifiedRuns: [],
  learningStreakDays: 0,
  verifiedAchievements: [],
  memoryStore: {
    verifiedCount: null,
    checkpointStep: null,
  },
  activeTrainingSession: null,
  liveTrainingProgress: null,
  districts: [
    { id: 'memory', name: 'Memory', building: 'Knowledge Library' },
    { id: 'coding', name: 'Coding', building: 'Workshop' },
    { id: 'research', name: 'Research', building: 'Research University' },
    { id: 'creations', name: 'Creations', building: 'Create Studio' },
    { id: 'skills', name: 'Skills', building: 'Research University' },
    { id: 'goals', name: 'Goals', building: 'Town Hall' },
    { id: 'knowledge', name: 'Knowledge', building: 'Knowledge Library' },
    { id: 'marketing', name: 'Marketing', building: 'Town Hall' },
  ],
  agents: [
    { id: 'atlas', name: 'Atlas research', role: 'Evidence & Source Researcher', status: 'IDLE_NO_RUN' },
    { id: 'pixel', name: 'Pixel creation', role: 'Visual, 3D, Game & Animation Creator', status: 'IDLE_NO_RUN' },
    { id: 'cipher', name: 'Cipher coding', role: 'Software Engineer & Test Runner', status: 'IDLE_NO_RUN' },
    { id: 'echo', name: 'Echo memory', role: 'Checked Memory & Proof Auditor', status: 'IDLE_NO_RUN' },
  ],
  settings: {
    notificationsEnabled:true,soundWhooshEnabled: false,
    reducedMotionOverride: 'auto',
  },
  notifications: { items: [] },
  helperInbox: [],
  workspaces: {
    chat: {
      draft: '',
      messages: [],
    },
  },
  updates: {
    currentVersion: 'v5.3.4-ios',
    availableUpdateVersion: null,
    rollbackVersion: 'v4.1.0-ios',
    whatsNew:
      'Smooth NOVA face & dashboard animations, one-time PC pairing, AFK pop-ups, and honest backend-only progress & status.',
    activeDownload: null,
    pendingApplyVersion: null,
    lastUpdateCheckNote: null,
    browsingSession: null,
  },
};

function loadPersistedPairing() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.pairedOnce && typeof parsed.pcAddress === 'string' && parsed.pcAddress.trim()) {
      if (isFakeAddr(parsed.pcAddress)) { window.localStorage.removeItem(STORAGE_KEY); return null; }
      return {
        pairedOnce: true,
        pcAddress: normAddr(parsed.pcAddress),
        pairedDeviceName: parsed.pairedDeviceName || 'NOVA PC', token: parsed.token||null,
        pairedAt: parsed.pairedAt || null,
        lastSeenAt: parsed.lastSeenAt || null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePersistedPairing(pairingObj) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!pairingObj) {
      window.localStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pairingObj));
  } catch {
    // Ignore storage errors
  }
}

function isUsEasternDst(utcDate) {
  const year = utcDate.getUTCFullYear();
  const mar1 = new Date(Date.UTC(year, 2, 1));
  const firstSundayMar = 1 + ((7 - mar1.getUTCDay()) % 7);
  const dstStartUtc = Date.UTC(year, 2, firstSundayMar + 7, 7, 0, 0);
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const firstSundayNov = 1 + ((7 - nov1.getUTCDay()) % 7);
  const dstEndUtc = Date.UTC(year, 10, firstSundayNov, 6, 0, 0);
  const t = utcDate.getTime();
  return t >= dstStartUtc && t < dstEndUtc;
}

function getNewYorkWallDate(isoOrDate) {
  try {
    const baseDate = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    if (!(baseDate instanceof Date) || Number.isNaN(baseDate.getTime())) return null;
    const offsetHours = isUsEasternDst(baseDate) ? -4 : -5;
    return {
      wallDate: new Date(baseDate.getTime() + offsetHours * 3600 * 1000),
      tzLabel: offsetHours === -4 ? 'EDT' : 'EST',
    };
  } catch {
    return null;
  }
}

function formatLocalNewYork(isoOrDate) {
  try {
    const info = getNewYorkWallDate(isoOrDate);
    if (!info) return 'UNRECORDED';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const d = info.wallDate;
    const monthName = months[d.getUTCMonth()];
    const dayNum = String(d.getUTCDate()).padStart(2, '0');
    const hours24 = d.getUTCHours();
    const mins = String(d.getUTCMinutes()).padStart(2, '0');
    const secs = String(d.getUTCSeconds()).padStart(2, '0');
    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${monthName} ${dayNum}, ${hours12}:${mins}:${secs} ${ampm} ${info.tzLabel}`;
  } catch {
    return 'UNRECORDED';
  }
}
function HelperSymbolBadge({ helper }) {
  if (!helper) return null;
  const normalized = String(helper).toLowerCase();
  if (normalized.includes('muse') || normalized.includes('cosmo')) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#65F5C1]/20 text-[#65F5C1] border border-[#65F5C1]/50">
        <span>◆</span>
        <span>Muse/Cosmo</span>
      </span>
    );
  }
  if (normalized.includes('chatgpt')) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#FF806F]/20 text-[#FF806F] border border-[#FF806F]/50">
        <span>●</span>
        <span>ChatGPT</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#A78BFA]/20 text-[#A78BFA] border border-[#A78BFA]/50">
      <span>▲</span>
      <span>Grok Bot</span>
    </span>
  );
}

function HonestEmptyState({ title, whatIsMissing, compact = false }) {
  return (
    <div
      className={`rounded-xl border border-dashed border-[#FF806F]/50 bg-[#07121F]/90 ${
        compact ? 'p-3' : 'p-4'
      } text-left space-y-1.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF806F] font-semibold">
          Honest Empty State
        </span>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#102B40] text-slate-300 border border-slate-700">
          UNRECORDED
        </span>
      </div>
      <div className="text-xs font-medium text-white">{title}</div>
      <p className="text-[11px] text-slate-300 leading-relaxed">{whatIsMissing}</p>
    </div>
  );
}

function TrainingLossGraph({ progress }) {
  const pts = Array.isArray(progress?.lossSeries) ? progress.lossSeries.filter((n) => Number.isFinite(Number(n))).map(Number) : [];
  if (!progress || pts.length === 0) return null;
  const live = !!progress.live;
  const max = Math.max(...pts), min = Math.min(...pts), span = Math.max(1e-6, max - min);
  const line = pts.map((v, i) => `${(pts.length === 1 ? 140 : (i / (pts.length - 1)) * 260 + 10).toFixed(1)},${(78 - ((v - min) / span) * 60).toFixed(1)}`).join(' ');
  const pct = progress.totalSteps > 0 ? Math.min(100, (progress.currentStep / progress.totalSteps) * 100) : 0;
  return (
    <div className="rounded-xl bg-[#07121F] border border-[#65F5C1]/40 p-3 space-y-2">
      <div className="font-mono text-[11px] text-[#65F5C1]">
        {live ? `TRAINING PROGRESS: ${progress.currentStep}/${progress.totalSteps} (${pct.toFixed(1)}%) · ETA ${progress.etaText || 'UNESTIMATED'}` : `LAST TRAINING RUN${progress.lastRun?.date ? ' · ' + new Date(progress.lastRun.date).toLocaleString() : ''}${progress.lastRun?.steps != null ? ' · ' + progress.lastRun.steps + ' steps' : ''} · NOT LIVE`}
      </div>
      {live && <div className="w-full h-2 rounded-full bg-[#102B40] overflow-hidden"><div style={{ width: pct + '%' }} className="h-full bg-[#65F5C1]" /></div>}
      <div className="font-mono text-[10px] text-[#A78BFA]">{live ? 'LIVE BACKEND LOSS' : 'LAST RUN LOSS (HISTORICAL)'} ({pts.length} pts · {live ? 'latest' : 'final'} {pts[pts.length - 1].toFixed(4)})</div>
      <svg viewBox="0 0 280 110" className="w-full h-28">{pts.length >= 2 ? <polyline fill="none" stroke="#65F5C1" strokeWidth="2.4" points={line} /> : <circle cx="140" cy="56" r="4.5" fill="#65F5C1" />}</svg>
    </div>
  );
}

function BreathingOrb({
  lockdownEngaged = false,
  isTrainingActive = false,
  connectedToPc = false,
  activePopup = null,
  nowMs = 0,
}) {
  const tone = useMemo(() => {
    if (isTrainingActive || lockdownEngaged || activePopup?.tone === 'red') {
      return { primary: '#FF806F', secondary: '#FF3B4F', accent: '#65F5C1', label: 'TRAINING / LOCKDOWN' };
    }
    if (activePopup?.tone === 'coral') {
      return { primary: '#FF806F', secondary: '#A78BFA', accent: '#65F5C1', label: 'SPEAKING' };
    }
    if (activePopup?.tone === 'violet') {
      return { primary: '#A78BFA', secondary: '#65F5C1', accent: '#38BDF8', label: 'THINKING' };
    }
    if (activePopup?.tone === 'blue') {
      return { primary: '#65F5C1', secondary: '#38BDF8', accent: '#A78BFA', label: 'LISTENING' };
    }
    return {
      primary: '#65F5C1',
      secondary: '#A78BFA',
      accent: '#38BDF8',
      label: connectedToPc ? 'IDLE · PC LINKED' : 'IDLE · PC OFFLINE',
    };
  }, [activePopup, connectedToPc, isTrainingActive, lockdownEngaged]);

  const lookX = Number((Math.sin(nowMs * 0.0014) * 3.0).toFixed(2));
  const lookY = Number((Math.cos(nowMs * 0.0011) * 2.0).toFixed(2));
  const pOrbit = nowMs * 0.0018;
  const showVoiceWave = tone.label === 'SPEAKING' || tone.label === 'LISTENING';

  return (
    <div className="flex flex-col items-center justify-center py-2 select-none">
      <div className="relative flex items-center justify-center w-36 h-36">
        <div
          style={{
            background: `radial-gradient(circle, ${tone.primary}38 0%, ${tone.secondary}1f 50%, transparent 72%)`,
          }}
          className="nova-mob-aura-pulse absolute inset-0 rounded-full blur-lg pointer-events-none"
        />
        <svg
          viewBox="0 0 220 220"
          className="nova-mob-orb-breathe w-full h-full relative z-10 overflow-visible"
          role="img"
          aria-label="NOVA mobile orb"
        >
          <defs>
            <radialGradient id="mobNovaSphere" cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor={tone.primary} stopOpacity="0.48" />
              <stop offset="55%" stopColor={tone.secondary} stopOpacity="0.28" />
              <stop offset="100%" stopColor="#07121F" stopOpacity="0.96" />
            </radialGradient>
            <linearGradient id="mobNovaRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={tone.primary} />
              <stop offset="100%" stopColor={tone.accent} />
            </linearGradient>
          </defs>
          <circle
            cx="110"
            cy="110"
            r="74"
            fill="url(#mobNovaSphere)"
            stroke="url(#mobNovaRibbon)"
            strokeWidth="2.4"
          />
          <ellipse
            cx="110"
            cy="110"
            rx="88"
            ry="24"
            transform="rotate(-22 110 110)"
            fill="none"
            stroke={tone.primary}
            strokeWidth="1.6"
            strokeDasharray="7 5"
            className={tone.label === 'THINKING' ? 'nova-mob-ring-spin' : ''}
          />
          <ellipse
            cx="110"
            cy="110"
            rx="82"
            ry="19"
            transform="rotate(26 110 110)"
            fill="none"
            stroke={tone.secondary}
            strokeWidth="1.4"
            className={tone.label === 'THINKING' ? 'nova-mob-ring-spin-rev' : ''}
          />
          <g transform={`translate(${lookX}, ${lookY})`}>
            <g className="nova-mob-eye-blink">
              <path d="M80 104 Q88 94 96 104" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M124 104 Q132 94 140 104" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            </g>
            <circle cx="110" cy="112" r="3" fill="#FFFFFF" />
            <path
              d="M99 124 Q110 133 121 124"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              className="nova-mob-mouth-speak"
            />
          </g>
          <circle cx={110 + Math.cos(pOrbit) * 56} cy={110 + Math.sin(pOrbit) * 40} r="2.2" fill="#FFFFFF" opacity="0.9" />
          <circle cx={110 - Math.sin(pOrbit * 0.9) * 54} cy={110 + Math.cos(pOrbit * 0.9) * 42} r="2" fill={tone.primary} />
          <circle cx={110 + Math.cos(pOrbit * 1.2 + 2) * 50} cy={110 - Math.sin(pOrbit * 1.2 + 2) * 38} r="1.9" fill={tone.secondary} />
          <circle cx={110 + Math.sin(-pOrbit * 1.3 + 1.5) * 62} cy={110 + Math.cos(-pOrbit * 1.3 + 1.5) * 30} r="1.7" fill={tone.accent} opacity="0.85" />
        </svg>
      </div>
      {showVoiceWave && (
        <div
          aria-label={`Mobile voice wave (${tone.label})`}
          className="mt-1 flex items-center justify-center gap-1 h-4 px-2.5 rounded-full bg-[#07121F] border border-[#65F5C1]/40"
        >
          {[0.5, 0.9, 1, 0.7, 0.85].map((amp, i) => {
            const h = Math.max(3, Math.round((0.45 + 0.55 * Math.abs(Math.sin(nowMs * 0.009 + i))) * amp * 13));
            return (
              <span
                key={i}
                style={{ height: `${h}px`, backgroundColor: tone.primary }}
                className="w-1 rounded-full transition-all duration-75"
              />
            );
          })}
        </div>
      )}
      <div className="mt-1 px-3 py-0.5 rounded-full bg-[#07121F] border border-[#65F5C1]/35 font-mono text-[10px] tracking-wider uppercase text-[#65F5C1] truncate max-w-full">
        {tone.label}
      </div>
    </div>
  );
}

function MobilePopupCard({
  popup,
  queueCount,
  onClose,
  onConfirmAfk,
  onStopAfk,
  onAckReturn,
}) {
  const [touchStartY, setTouchStartY] = useState(null);

  if (!popup) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={popup.title}
      onTouchStart={(e) => {
        if (e.touches && e.touches.length > 0) setTouchStartY(e.touches[0].clientY);
      }}
      onTouchEnd={(e) => {
        if (touchStartY !== null && e.changedTouches && e.changedTouches.length > 0) {
          if (e.changedTouches[0].clientY - touchStartY > 60) onClose();
        }
        setTouchStartY(null);
      }}
      className="nova-mob-popup-spring rounded-2xl bg-[#07121F]/95 border-2 border-[#65F5C1]/70 p-3.5 space-y-2.5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#A78BFA]">
            <span>{popup.kind.replace(/_/g, ' ').toUpperCase()}</span>
            {queueCount > 0 && <span>+{queueCount}</span>}
          </div>
          <div className="text-xs font-semibold text-white break-words">{popup.title}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#102B40] border border-slate-700 font-mono text-[10px] text-slate-200 cursor-pointer shrink-0"
        >
          Close
        </button>
      </div>

      {popup.kind === 'afk_going' && (
        <div className="space-y-2 text-xs">
          <div className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2 space-y-1">
            <div className="font-mono text-[10px] text-[#65F5C1]">GAME: {popup.payload?.game}</div>
            <div className="text-slate-200">{popup.payload?.whatNovaWillDo}</div>
            <div className="font-mono text-[10px] text-[#FF806F]">{popup.payload?.rules}</div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onConfirmAfk}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] font-semibold cursor-pointer"
            >
              Confirm AFK
            </button>
            <button
              type="button"
              onClick={onStopAfk}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#FF3B4F] text-white font-mono text-[11px] font-bold uppercase cursor-pointer"
            >
              STOP
            </button>
          </div>
        </div>
      )}

      {popup.kind === 'afk_return' && (
        <div className="space-y-2 text-xs">
          <div className="rounded-lg bg-[#102B40]/80 border border-[#65F5C1]/40 p-2 space-y-1">
            <div className="font-mono text-[10px] text-[#65F5C1]">AFK RETURN REPORT</div>
            <div className="text-slate-100">{popup.payload?.summary}</div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onAckReturn}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {popup.kind !== 'afk_going' && popup.kind !== 'afk_return' && (
        <div className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2 font-mono text-[11px] text-slate-200 break-words">
          {popup.payload?.detail || popup.payload?.topic || 'Recorded in local mobile NOVA state.'}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [brain, setBrain] = useState(INITIAL_MOBILE_STATE);
  const [activeTab, setActiveTab] = useState('home');
  const [bouncingTab, setBouncingTab] = useState(null);
  const [utcClock, setUtcClock] = useState(() => new Date().toISOString());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [popupQueue, setPopupQueue] = useState([]);

  const [pairAddressInput, setPairAddressInput] = useState('');
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [connectingFlag, setConnectingFlag] = useState(false);
  const [reconnectingFlag, setReconnectingFlag] = useState(false);

  const isTrainingActive = Boolean(brain.activeTrainingSession?.active);

  const prefersReducedMotion = useMemo(() => {
    const mode = brain.settings?.reducedMotionOverride || 'auto';
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, [brain.settings?.reducedMotionOverride]);

  const realMoodRing = useMemo(() => {
    if (isTrainingActive) return { label: 'MOOD: TRAINING', color: '#FF806F' };
    if (brain.lockdown.engaged) return { label: 'MOOD: LOCKDOWN', color: '#FF3B4F' };
    if (brain.verifiedRuns.length > 0) return { label: 'MOOD: VERIFIED', color: '#65F5C1' };
    return { label: 'MOOD: STANDBY', color: '#A78BFA' };
  }, [brain.lockdown.engaged, brain.verifiedRuns.length, isTrainingActive]);

  const enqueuePopup = useCallback(
    (item) => {
      setPopupQueue((prev) => [
        ...prev.slice(-3),
        { id: `mpop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...item },
      ]);
      playOptionalWhoosh(brain.settings.soundWhooshEnabled);
    },
    [brain.settings.soundWhooshEnabled]
  );

  const dismissPopup = useCallback(() => {
    setPopupQueue((prev) => prev.slice(1));
  }, []);

  const attemptBackendAutoReconnect = useCallback((savedLink) => {
    if (!savedLink || !savedLink.pairedOnce) return;
    setReconnectingFlag(true);
    setBrain((prev) => ({
      ...prev,
      phoneLink: {
        ...prev.phoneLink,
        pairedOnce: true,
        pcAddress: savedLink.pcAddress,
        pairedDeviceName: savedLink.pairedDeviceName || 'NOVA PC',
        pairedAt: savedLink.pairedAt || null,
        lastSeenAt: savedLink.lastSeenAt || null,
        connectedToPc: false,
        connectionError: null,
      },
      brainIdentity: {
        ...prev.brainIdentity,
        syncState: 'RECONNECTING_TO_PC',
      },
    }));

    fetch(normAddr(savedLink.pcAddress)+'/state',{headers:savedLink.token?{Authorization:'Bearer '+savedLink.token}:{}}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(()=>{setReconnectingFlag(false);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectedToPc:true,connectionError:null},brainIdentity:{...prev.brainIdentity,syncState:'CONNECTED_TO_PC'}}))}).catch(()=>{setReconnectingFlag(false);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectedToPc:false,connectionError:'Could not reach Nova at '+normAddr(savedLink.pcAddress)+'. Is Nova running on the PC? Same Wi-Fi or Tailscale on?'},brainIdentity:{...prev.brainIdentity,syncState:'PC_OFFLINE'}}))});
  }, []);

  useEffect(() => {
    const saved = loadPersistedPairing();
    if (saved) {
      attemptBackendAutoReconnect(saved);
    }
  }, [attemptBackendAutoReconnect]);

  useEffect(() => {
    if (isTrainingActive) {
      setActiveTab('pipeline');
      enqueuePopup({
        kind: 'hologram',
        title: `Training Active: ${brain.activeTrainingSession?.stageTitle || 'Run'}`,
        tone: 'red',
        payload: { topic: 'Active Training Takeover — Chat Paused' },
      });
    } else if (activeTab === 'pipeline') {
      setActiveTab('home');
    }
  }, [isTrainingActive, brain.activeTrainingSession?.stageTitle, activeTab, enqueuePopup]);

  useEffect(() => {
    const timer = setInterval(() => {
      const ts = Date.now();
      setNowMs(ts);
      setUtcClock(new Date(ts).toISOString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(()=>{try{window.__NOVA_RENDERED__=true;window.ReactNativeWebView?.postMessage(JSON.stringify({type:'ota-healthy'}))}catch{}},[]);
  useEffect(()=>{const link=loadPersistedPairing();if(!link?.pcAddress)return;let dead=false;const load=async()=>{try{const h=link.token?{Authorization:'Bearer '+link.token}:{};const [st,sys,tr,hlp]=await Promise.all(['/state','/system','/training/status','/helpers'].map(x=>fetch(normAddr(link.pcAddress)+x,{headers:h}).then(r=>r.ok?r.json():null).catch(()=>null)));if(dead||!st)return;const entries=hlp?mapHelperEntries(hlp):null;setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,pairedOnce:true,pcAddress:link.pcAddress,connectedToPc:true,connectionError:null},memoryStore:{verifiedCount:st.memory_count??null,checkpointStep:st.checkpoint_step??st.step??null},activeTrainingSession:tr?.running?{active:true,stageTitle:'BACKEND TRAINING RUN'}:null,liveTrainingProgress:tr?{live:!!tr.running,currentStep:tr.step,totalSteps:tr.total_steps,etaText:tr.running&&tr.eta_s!=null?'~'+Math.round(tr.eta_s)+'s':null,lastRun:tr.last_run||null,lossSeries:(tr.loss_history||[]).map(x=>x.loss??x)}:null,helperInbox:entries||prev.helperInbox,notifications:entries?{items:helperAlerts(entries)}:prev.notifications,brainIdentity:{...prev.brainIdentity,syncState:'CONNECTED_TO_PC',pcHardwareTelemetry:sys?{cpuTemp:sys.cpu?.temp_c!=null?sys.cpu.temp_c+'°C':null,cpuLoad:sys.cpu?.load_percent!=null?sys.cpu.load_percent+'%':null,gpuTemp:sys.gpu?.temp_c!=null?sys.gpu.temp_c+'°C':null,gpuLoad:sys.gpu?.load_percent!=null?sys.gpu.load_percent+'%':null,ramSummary:(sys.ram?.used_gb??'')+' / '+(sys.ram?.total_gb??32.0)+' GB',ramLoad:sys.ram?.percent!=null?sys.ram.percent+'%':null,source:'PC /system',recordedAt:sys.timestamp}:prev.brainIdentity.pcHardwareTelemetry}}))}catch{}};load();const t=setInterval(load,5000);return()=>{dead=true;clearInterval(t)}},[brain.phoneLink.connectedToPc]);

  const handleOneTimeConnectSubmit = useCallback(
    (e) => {
      e.preventDefault();
      const addr = pairAddressInput.trim();
      const code = pairCodeInput.trim();

      if (!addr || isFakeAddr(addr)) {
        if (isFakeAddr(addr)) setPairAddressInput('');
        setBrain((prev) => ({
          ...prev,
          phoneLink: {
            ...prev.phoneLink,
            connectionError: isFakeAddr(addr) ? 'That old nova-pc.local address is not real. Enter the PC address shown on Nova PC, like 192.168.1.25:8765.' : 'Enter the PC address shown on Nova PC, like 192.168.1.25:8765.',
          },
        }));
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        setBrain((prev) => ({
          ...prev,
          phoneLink: {
            ...prev.phoneLink,
            connectionError: 'Enter the 6-digit one-time pairing code from Nova PC.',
          },
        }));
        return;
      }

      setConnectingFlag(true);
      setBrain((prev) => ({
        ...prev,
        phoneLink: {
          ...prev.phoneLink,
          connectionError: null,
        },
      }));

      fetch(normAddr(addr)+'/pair/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,device:'iPhone'})}).then(r=>r.json().then(d=>{if(!r.ok)throw new Error(d.error||'Pairing failed');return d})).then(d=>{setConnectingFlag(false);const link={pairedOnce:true,pcAddress:normAddr(addr),pairedDeviceName:'NOVA PC',pairedAt:new Date().toISOString(),token:d.token};savePersistedPairing(link);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,...link,connectedToPc:true,connectionError:null},brainIdentity:{...prev.brainIdentity,syncState:'CONNECTED_TO_PC'}}))}).catch(e=>{setConnectingFlag(false);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,pairedOnce:false,pcAddress:addr,connectedToPc:false,connectionError:'Could not reach Nova at '+normAddr(addr)+'. Is Nova running on the PC? Same Wi-Fi or Tailscale on? ('+e.message+')'}}))});
    },
    [pairAddressInput, pairCodeInput]
  );

  const handleDisconnectAndPairAgain = useCallback(() => {
    savePersistedPairing(null);
    setPairAddressInput('');
    setPairCodeInput('');
    setConnectingFlag(false);
    setReconnectingFlag(false);
    setBrain((prev) => ({
      ...prev,
      phoneLink: {
        pairedOnce: false,
        pcAddress: '',
        pairedDeviceName: null,
        pairedAt: null,
        lastSeenAt: null,
        connectedToPc: false,
        connectionError: null,
      },
      brainIdentity: {
        ...prev.brainIdentity,
        syncState: 'UNPAIRED',
        pcHardwareTelemetry: {
          cpuTemp: null,
          cpuLoad: null,
          gpuTemp: null,
          gpuLoad: null,
          ramSummary: '32.0 GB',
          ramLoad: null,
          source: 'UNRECORDED',
          recordedAt: null,
        },
      },
    }));
  }, []);

  const handleHelperAction = useCallback(async (action, entry) => {
    const link = loadPersistedPairing(); if (!link?.pcAddress) return;
    try {
      const r = await fetch(normAddr(link.pcAddress) + '/helpers/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(link.token ? { Authorization: 'Bearer ' + link.token } : {}) }, body: JSON.stringify({ id: entry.id }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Helper action failed');
      setBrain((prev) => { const helperInbox = (prev.helperInbox || []).map((x) => x.id === entry.id ? { ...x, unread: false, status: action === 'approve' ? 'APPROVED (NOT INSTALLED)' : action === 'reject' ? 'REJECTED' : 'READ' } : x);
        return { ...prev, helperInbox, notifications: { items: helperAlerts(helperInbox) }, updates: action === 'approve' ? { ...prev.updates, lastUpdateCheckNote: `Approved ${entry.helper}. Checking for updates only — nothing auto-installed.` } : prev.updates }; });
      if (action === 'approve') otaPost('ota-check'); // check only, never auto-install
    } catch (e) { setBrain((prev) => ({ ...prev, updates: { ...prev.updates, lastUpdateCheckNote: 'Helper action failed: ' + String(e.message || e) } })); }
  }, []);

  const handleEmergencyStop = useCallback(() => {
    {const link=loadPersistedPairing();if(link)fetch(normAddr(link.pcAddress)+'/training/stop',{method:'POST',headers:link.token?{Authorization:'Bearer '+link.token}:{}}).catch(()=>{})}
    setBrain((prev) => ({
      ...prev,
      lockdown: {
        engaged: true,
        reason: 'Emergency Stop pressed on mobile companion',
      },
      activeTrainingSession: null,
    }));
    enqueuePopup({
      kind: 'alert',
      title: 'Emergency Stop Engaged',
      tone: 'red',
      payload: { detail: 'Lockdown engaged locally; active training cleared.' },
    });
  }, [enqueuePopup]);

  const handleSendChat = useCallback(() => {
    if (isTrainingActive) return;
    const text = String(brain.workspaces.chat.draft || '').trim();
    if (!text) return;
    const lower = text.toLowerCase();

    if (
      lower.startsWith('browse ') ||
      lower.startsWith('search ') ||
      lower.startsWith('open ') ||
      lower.startsWith('look up ')
    ) {
      const targetQuery = text.replace(/^(browse|search|open|look up)\s+/i, '').trim();
      setActiveTab('home');
      setBrain((prev) => ({
        ...prev,
        updates: {
          ...prev.updates,
          browsingSession: {
            active: true,
            url:/^https?:\/\//.test(targetQuery)?targetQuery:(/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(targetQuery)?'https://'+targetQuery:'https://duckduckgo.com/?q='+encodeURIComponent(targetQuery)),
            history: [targetQuery],
            historyIndex: 0,
            loginPaymentApproved: false,
            pageTitle: `Query: ${targetQuery}`,
            pageContent:'Searching…',
            sources: [],
          },
        },
      }));
      {const link=loadPersistedPairing();if(link)fetch(normAddr(link.pcAddress)+'/browser/search?q='+encodeURIComponent(targetQuery),{headers:link.token?{Authorization:'Bearer '+link.token}:{}}).then(r=>r.json()).then(d=>setBrain(prev=>prev.updates.browsingSession?{...prev,updates:{...prev.updates,browsingSession:{...prev.updates.browsingSession,sources:d.results||[],pageContent:(d.results||[]).length+' real sources found.'}}}:prev)).catch(()=>{})}
    } else if (lower.includes('going afk') || lower.includes('im going afk') || lower.includes("i'm going afk")) {
      enqueuePopup({
        kind: 'afk_going',
        title: 'Going AFK — Confirm Bounded Session',
        tone: 'coral',
        payload: {
          game: 'No game window detected',
          whatNovaWillDo: 'Monitor state and stay within strict non-spend, non-cheat bounds.',
          rules: 'No anti-cheat bypass · No prohibited automation · No spending',
        },
      });
    } else if (lower.includes('im back') || lower.includes("i'm back") || lower.includes('back from afk')) {
      enqueuePopup({
        kind: 'afk_return',
        title: 'Welcome Back — Session Summary',
        tone: 'mint',
        payload: {
          summary: 'No unverified remote actions executed while away.',
        },
      });
    } else {
      enqueuePopup({
        kind: 'hologram',
        title: text,
        tone: 'violet',
        payload: { topic: text },
      });
    }

    setBrain((prev) => ({
      ...prev,
      workspaces: {
        ...prev.workspaces,
        chat: {
          draft: '',
          messages: [
            ...prev.workspaces.chat.messages.slice(-14),
            {
              id: `m_${Date.now()}`,
              prompt: text,
              reply: 'Nova thinking…',
            },
          ],
        },
      },
    }));
    {const link=loadPersistedPairing();if(link){fetch(normAddr(link.pcAddress)+'/chat',{method:'POST',headers:{'Content-Type':'application/json',...(link.token?{Authorization:'Bearer '+link.token}:{})},body:JSON.stringify({message:text})}).then(r=>r.json()).then(d=>setBrain(prev=>{const msgs=[...prev.workspaces.chat.messages];if(msgs.length)msgs[msgs.length-1]={...msgs[msgs.length-1],reply:d.reply||'Backend connected, no reply text.'};return{...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:msgs}}}})).catch(()=>setBrain(prev=>{const msgs=[...prev.workspaces.chat.messages];if(msgs.length)msgs[msgs.length-1]={...msgs[msgs.length-1],reply:'Nova backend offline. Zero fabricated reply.'};return{...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:msgs}}}}))}else{setBrain(prev=>{const msgs=[...prev.workspaces.chat.messages];if(msgs.length)msgs[msgs.length-1]={...msgs[msgs.length-1],reply:'Pair with Nova PC first. Zero fabricated reply.'};return{...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:msgs}}}})}}
  }, [brain.workspaces.chat.draft, enqueuePopup, isTrainingActive]);

  const handleSelectTab = useCallback((tabId) => {
    setActiveTab(tabId);
    setBouncingTab(tabId);
    setTimeout(() => {
      setBouncingTab((curr) => (curr === tabId ? null : curr));
    }, 280);
  }, []);

  const isConnectedToPc = Boolean(brain.phoneLink.connectedToPc);
  const hw = brain.brainIdentity.pcHardwareTelemetry;
  const unreadAlertsCount = useMemo(
    () => (brain.notifications?.items || []).filter((n) => n.unread).length,
    [brain.notifications?.items]
  );
  const unreadInboxCount = useMemo(
    () => (brain.helperInbox || []).filter((h) => h.unread).length,
    [brain.helperInbox]
  );

  const seenNotifyRef=useRef(new Set());const wasTrainingRef=useRef(false);
  useEffect(()=>{if(brain.settings?.notificationsEnabled===false)return;const notify=(title,body)=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify',title,body}))}catch{}};
    (brain.notifications?.items||[]).filter(n=>n.unread&&!seenNotifyRef.current.has(n.id)).forEach(n=>{seenNotifyRef.current.add(n.id);notify('Nova helper update',n.title||'New helper alert');});
    const upd=brain.updates?.availableUpdateVersion||brain.updates?.pendingApplyVersion;if(upd&&!seenNotifyRef.current.has('upd-'+upd)){seenNotifyRef.current.add('upd-'+upd);notify('Nova update ready',upd);}
    const live=!!brain.liveTrainingProgress?.live;if(wasTrainingRef.current&&!live)notify('Nova training finished','Training run ended. Open Nova for report.');wasTrainingRef.current=live;
  },[brain.notifications?.items,brain.updates?.availableUpdateVersion,brain.updates?.pendingApplyVersion,brain.liveTrainingProgress?.live,brain.settings?.notificationsEnabled]);
  const memoryCountLabel = Number.isFinite(Number(brain.memoryStore?.verifiedCount))
    ? String(brain.memoryStore.verifiedCount)
    : 'UNRECORDED';
  const checkpointStepLabel = Number.isFinite(Number(brain.memoryStore?.checkpointStep))
    ? String(brain.memoryStore.checkpointStep)
    : 'UNRECORDED';
  const activePopup = popupQueue.length > 0 ? popupQueue[0] : null;
  const readyVersion = brain.updates.pendingApplyVersion || brain.updates.availableUpdateVersion || null;

  const renderConnectedBody = () => {
    switch (activeTab) {
      case 'home': {
        const bs = brain.updates.browsingSession;
        const dl = brain.updates.activeDownload;
        const hasRealDownload =
          dl &&
          Number.isFinite(Number(dl.downloadedBytes)) &&
          Number.isFinite(Number(dl.totalBytes)) &&
          Number(dl.totalBytes) > 0;
        const dlPct = hasRealDownload
          ? Math.max(0, Math.min(100, (Number(dl.downloadedBytes) / Number(dl.totalBytes)) * 100))
          : 0;

        return (
          <div className="nova-mob-tab-enter space-y-3">
            {bs && bs.active && (
              <div className="nova-mob-popup-spring rounded-2xl bg-[#07121F] border-2 border-[#65F5C1]/65 overflow-hidden">
                <div className="px-2.5 py-2 bg-[#102B40] border-b border-slate-800 flex items-center gap-1 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      setBrain((prev) => {
                        const cur = prev.updates.browsingSession;
                        if (!cur || !cur.history?.length) return prev;
                        const idx = Math.max(0, (cur.historyIndex ?? 0) - 1);
                        return {
                          ...prev,
                          updates: { ...prev.updates, browsingSession: { ...cur, historyIndex: idx, url: cur.history[idx] } },
                        };
                      })
                    }
                    className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBrain((prev) => {
                        const cur = prev.updates.browsingSession;
                        if (!cur || !cur.history?.length) return prev;
                        const idx = Math.min(cur.history.length - 1, (cur.historyIndex ?? 0) + 1);
                        return {
                          ...prev,
                          updates: { ...prev.updates, browsingSession: { ...cur, historyIndex: idx, url: cur.history[idx] } },
                        };
                      })
                    }
                    className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Fwd
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBrain((prev) => ({
                        ...prev,
                        updates: { ...prev.updates, lastUpdateCheckNote: 'Reloaded active browser view.' },
                      }))
                    }
                    className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-[#65F5C1] cursor-pointer"
                  >
                    Reload
                  </button>
                  <input
                    type="text"
                    value={bs.url || ''}
                    onChange={(e) =>
                      setBrain((prev) => ({
                        ...prev,
                        updates: {
                          ...prev.updates,
                          browsingSession: prev.updates.browsingSession ? { ...prev.updates.browsingSession, url: e.target.value } : null,
                        },
                      }))
                    }
                    className="flex-1 min-w-0 rounded bg-[#07121F] border border-[#65F5C1]/40 px-2 py-0.5 text-[10px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setBrain((prev) => ({
                        ...prev,
                        updates: { ...prev.updates, browsingSession: null },
                      }))
                    }
                    className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#FF3B4F]/20 border border-[#FF806F] text-[#FF806F] cursor-pointer shrink-0"
                  >
                    Close
                  </button>
                </div>
                <div className="p-2.5 space-y-1.5 text-[11px]">
                  {/login|\/signin|\/signup|\/checkout|\/payment|\/pay|\/billing/i.test(String(bs.url || '')) &&
                    !bs.loginPaymentApproved && (
                      <div className="rounded-xl bg-[#FF806F]/15 border border-[#FF806F] p-2.5 space-y-1.5">
                        <div className="font-mono text-[10px] uppercase text-[#FF806F] font-bold">
                          Owner Approval Required — Login / Payment Page
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setBrain((prev) => ({
                                ...prev,
                                updates: {
                                  ...prev.updates,
                                  browsingSession: prev.updates.browsingSession
                                    ? { ...prev.updates.browsingSession, loginPaymentApproved: true }
                                    : null,
                                },
                              }))
                              }
                            className="nova-mob-btn-press px-2 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[10px] cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBrain((prev) => ({
                                ...prev,
                                updates: { ...prev.updates, browsingSession: null },
                              }))
                              }
                            className="nova-mob-btn-press px-2 py-1 rounded bg-[#07121F] border border-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    )}
                  <div className="font-semibold text-white">{bs.pageTitle || 'Browser Session'}</div>
                  <div className="text-slate-300">{bs.pageContent || 'No external fetcher connected.'}</div>
                  <div className="space-y-1 font-mono text-[10px] text-[#A78BFA]">
                    <div>Sources ({Array.isArray(bs.sources) ? bs.sources.length : 0}):</div>
                    {Array.isArray(bs.sources) && bs.sources.length > 0 ? (
                      bs.sources.map((src, i) => {
                        const label = typeof src === 'string' ? src : src.url || src.title || 'UNRECORDED';
                        const targetUrl = typeof src === 'string' ? src : src.url || label;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setBrain((prev) => ({
                                ...prev,
                                updates: {
                                  ...prev.updates,
                                  browsingSession: prev.updates.browsingSession
                                    ? { ...prev.updates.browsingSession, url: targetUrl }
                                    : null,
                                },
                              }))
                            }
                            className="block w-full text-left text-[#65F5C1] underline truncate cursor-pointer"
                          >
                            {label}
                          </button>
                        );
                      })
                    ) : (
                      <div className="text-slate-400">UNRECORDED</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-gradient-to-b from-[#102B40] to-[#07121F] border border-[#65F5C1]/35 p-3 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isConnectedToPc ? 'bg-[#65F5C1]' : 'bg-[#FF806F]'
                    }`}
                  />
                  <span className="truncate">{brain.firstRun.assistantName} iPhone</span>
                </div>
                <span
                  style={{ borderColor: realMoodRing.color, color: realMoodRing.color }}
                  className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-[#07121F] border shrink-0"
                >
                  {realMoodRing.label}
                </span>
                <button
                  type="button"
                  onClick={handleEmergencyStop}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#FF3B4F] text-white font-mono text-[9px] font-bold uppercase cursor-pointer shrink-0"
                >
                  E-Stop
                </button>
              </div>

              <BreathingOrb
                lockdownEngaged={brain.lockdown.engaged}
                isTrainingActive={isTrainingActive}
                connectedToPc={isConnectedToPc}
                activePopup={activePopup}
                nowMs={nowMs}
              />

              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <div className="rounded-lg bg-[#07121F] border border-slate-800 p-2">
                  <div className="text-slate-400">CPU</div>
                  <div className="text-white font-semibold mt-0.5 truncate">
                    {isConnectedToPc && (hw.cpuTemp || hw.cpuLoad)
                      ? `${hw.cpuTemp || 'UNRECORDED'} ${hw.cpuLoad || ''}`.trim()
                      : 'UNRECORDED'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#07121F] border border-slate-800 p-2">
                  <div className="text-slate-400">GPU</div>
                  <div className="text-white font-semibold mt-0.5 truncate">
                    {isConnectedToPc && (hw.gpuTemp || hw.gpuLoad)
                      ? `${hw.gpuTemp || 'UNRECORDED'} ${hw.gpuLoad || ''}`.trim()
                      : 'UNRECORDED'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#07121F] border border-slate-800 p-2">
                  <div className="text-slate-400">RAM</div>
                  <div className="text-white font-semibold mt-0.5 truncate">
                    {hw.ramSummary || '32.0 GB'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                <div className="rounded-lg bg-[#07121F] border border-slate-800 p-2">
                  <div className="text-slate-400">MEMORY COUNT</div>
                  <div className="text-[#65F5C1] font-semibold mt-0.5">{memoryCountLabel}</div>
                </div>
                <div className="rounded-lg bg-[#07121F] border border-slate-800 p-2">
                  <div className="text-slate-400">CHECKPOINT STEP</div>
                  <div className="text-[#A78BFA] font-semibold mt-0.5">{checkpointStepLabel}</div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/40 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#A78BFA] font-semibold">
                    {brain.updates.currentVersion}
                  </span>
                  {readyVersion && (
                    <span className="px-1.5 py-0.5 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] text-[9px] font-bold">
                      READY: {readyVersion}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {otaPost('ota-check'); setBrain((prev) => ({
                      ...prev,
                      updates: {
                        ...prev.updates,
                        lastUpdateCheckNote:'Checking for updates…',
                      },
                    })); }}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-[#A78BFA]/60 text-[#A78BFA] cursor-pointer"
                >
                  Check for updates
                </button>
                  <button onClick={()=>{const on=brain.settings?.notificationsEnabled===false;setBrain(prev=>({...prev,settings:{...prev.settings,notificationsEnabled:on}}));if(on){try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify-permission'}));window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify',title:'Nova notifications on',body:'Helper, update and training alerts enabled.'}))}catch{}}}} className="px-4 py-2 rounded-xl bg-[#193849] border border-[#65F5C1]/30 text-xs font-bold text-[#EDF8FF]">Notifications: {brain.settings?.notificationsEnabled===false?'OFF':'ON'}</button>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#07121F] overflow-hidden">
                <div style={{ width: `${dlPct}%` }} className="h-full bg-[#A78BFA] transition-all duration-300" />
              </div>
              <div className="font-mono text-[10px] text-slate-300">
                {hasRealDownload
                  ? `${dlPct.toFixed(1)}% · ETA ${dl.etaIso ? formatLocalNewYork(dl.etaIso) : 'UNESTIMATED'}`
                  : '0.0% · ETA UNESTIMATED'}
              </div>
              <div className="text-[11px] text-slate-200">{brain.updates.whatsNew}</div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {otaPost('ota-download'); setBrain((prev) => ({
                      ...prev,
                      updates: { ...prev.updates, lastUpdateCheckNote: 'Downloading update…' },
                    })); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1]/60 text-[#65F5C1] cursor-pointer"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => {otaPost('ota-apply'); setBrain((prev) => ({
                      ...prev,
                      updates: { ...prev.updates, lastUpdateCheckNote: 'Applying update & restarting…' },
                    })); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Apply &amp; restart
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBrain((prev) => ({
                      ...prev,
                      updates: {
                        ...prev.updates,
                        currentVersion: prev.updates.rollbackVersion,
                        lastUpdateCheckNote: `Rolled back to ${prev.updates.rollbackVersion}.`,
                      },
                    }))
                  }
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#FF806F]/15 border border-[#FF806F]/50 text-[#FF806F] cursor-pointer"
                >
                  Rollback
                </button>
              </div>
              {brain.updates.lastUpdateCheckNote && (
                <div className="font-mono text-[10px] text-[#FF806F]">{brain.updates.lastUpdateCheckNote}</div>
              )}
            </div>

            {activePopup && (
              <MobilePopupCard
                popup={activePopup}
                queueCount={popupQueue.length - 1}
                onClose={dismissPopup}
                onConfirmAfk={() => {
                  dismissPopup();
                  enqueuePopup({
                    kind: 'alert',
                    title: 'AFK Armed Locally',
                    tone: 'mint',
                    payload: { detail: 'Bounded AFK mode recorded.' },
                  });
                }}
                onStopAfk={() => {
                  dismissPopup();
                  handleEmergencyStop();
                }}
                onAckReturn={dismissPopup}
              />
            )}

            <div className="rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/35 p-3 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] text-[#65F5C1]">
                <span>CHAT</span>
                <span className="text-[#FF806F]">
                  {isTrainingActive ? 'CHAT PAUSED (TRAINING)' : 'NO LIVE MODEL'}
                </span>
              </div>
              {isTrainingActive ? (
                <div className="rounded-xl bg-[#07121F] border border-[#FF806F]/50 p-2.5 font-mono text-[10px] text-[#FF806F]">
                  Chat paused while Nova trains. Open Train tab or press E-Stop.
                </div>
              ) : (
                <>
                  {brain.workspaces.chat.messages.map((m) => (
                    <div key={m.id} className="rounded-xl bg-[#07121F] border border-slate-800 p-2 text-xs space-y-0.5">
                      <div className="text-slate-100">{m.prompt}</div>
                      <div className="font-mono text-[10px] text-[#65F5C1]">{m.reply}</div>
                    </div>
                  ))}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendChat();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={brain.workspaces.chat.draft}
                      onChange={(e) =>
                        setBrain((prev) => ({
                          ...prev,
                          workspaces: { ...prev.workspaces, chat: { ...prev.workspaces.chat, draft: e.target.value } },
                        }))
                      }
                      placeholder="Message NOVA..."
                      className="flex-1 min-w-0 rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-2.5 py-2 text-xs text-slate-100 placeholder-slate-400"
                    />
                    <button
                      type="submit"
                      className="nova-mob-btn-press shrink-0 px-3 py-2 rounded-xl bg-[#65F5C1]/20 border border-[#65F5C1]/60 text-[#65F5C1] font-mono text-xs font-semibold cursor-pointer"
                    >
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        );
      }

      case 'town': {
        const nyHour = getNewYorkWallDate(utcClock)?.wallDate?.getUTCHours() ?? 23;
        const nightTown = nyHour < 6 || nyHour >= 20;
        const driftX = Math.round(Math.cos(nowMs * 0.0012) * 14);
        const driftY = Math.round(Math.sin(nowMs * 0.0012) * 8);
        const agentNearLeftTop = Math.hypot(160 + driftX - 54, 72 + driftY - 34) < 52;
        const agentNearRightTop = Math.hypot(160 - driftX - 266, 72 - driftY - 34) < 52;
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#65F5C1]">
              <span>LIVING TOWN ({nightTown ? 'NIGHT' : 'DAY'})</span>
              <span className="text-slate-400">STREAK: {brain.learningStreakDays}d</span>
            </div>
            <div className={`rounded-xl border border-[#65F5C1]/35 p-2 ${nightTown ? 'bg-[#07121F]' : 'bg-[#0e2d4a]'}`}>
              <svg viewBox="0 0 320 145" className="w-full h-32" role="img" aria-label="Mobile living town">
                <rect
                  x="16"
                  y="18"
                  width="76"
                  height="32"
                  rx="6"
                  fill={agentNearLeftTop ? '#1a4261' : '#102B40'}
                  stroke="#65F5C1"
                  strokeWidth={agentNearLeftTop ? '2.2' : '1.2'}
                />
                <text x="54" y="37" textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                  Memory Lib
                </text>
                <rect
                  x="228"
                  y="18"
                  width="76"
                  height="32"
                  rx="6"
                  fill={agentNearRightTop ? '#1a4261' : '#102B40'}
                  stroke="#A78BFA"
                  strokeWidth={agentNearRightTop ? '2.2' : '1.2'}
                />
                <text x="266" y="37" textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                  Workshop
                </text>
                <rect x="16" y="96" width="76" height="32" rx="6" fill="#102B40" stroke="#38BDF8" strokeWidth="1.2" />
                <text x="54" y="115" textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                  Research Uni
                </text>
                <rect x="228" y="96" width="76" height="32" rx="6" fill="#102B40" stroke="#FF806F" strokeWidth="1.2" />
                <text x="266" y="115" textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                  Create Studio
                </text>
                <circle cx={160 + driftX} cy={72 + driftY} r="7" fill="#07121F" stroke="#65F5C1" strokeWidth="1.8" />
                <circle cx={160 - driftX} cy={72 - driftY} r="6" fill="#07121F" stroke="#A78BFA" strokeWidth="1.6" />
              </svg>
            </div>
            <div className="text-[10px] font-mono text-slate-400">
              Mini-Map: 8 Districts · 4 Agents · Achievements: {brain.verifiedAchievements.length}
            </div>
            {brain.districts.map((d) => (
              <div key={d.id} className="rounded-xl bg-[#07121F] border border-slate-800 p-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-white">{d.name}</div>
                  <div className="text-[10px] font-mono text-[#A78BFA]">{d.building}</div>
                </div>
                <span className="font-mono text-[10px] text-slate-400">0 REC</span>
              </div>
            ))}
          </div>
        );
      }

      case 'agents':
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            {brain.agents.map((ag) => (
              <div key={ag.id} className="rounded-xl bg-[#07121F] border border-slate-800 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">{ag.name}</div>
                  <span className="font-mono text-[10px] text-[#65F5C1]">{ag.status}</span>
                </div>
                <div className="text-[11px] text-slate-300">{ag.role}</div>
              </div>
            ))}
          </div>
        );

      case 'pipeline':
        if (!isTrainingActive) {
          return (
            <div className="nova-mob-tab-enter space-y-2.5">
              <HonestEmptyState compact title="Train view is hidden when not training" whatIsMissing="Appears automatically when a real backend training run starts and pauses chat." />
              <TrainingLossGraph progress={brain.liveTrainingProgress} />
            </div>
          );
        }
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            <div className="rounded-xl bg-[#07121F] border-2 border-[#FF3B4F] p-3 space-y-2 nova-mob-lockdown-pulse">
              <div className="font-mono text-xs font-bold text-[#FF806F]">
                ACTIVE TRAINING · CHAT PAUSED
              </div>
              <div className="font-mono text-[11px] text-white">
                {brain.activeTrainingSession?.stageTitle || 'UNRECORDED STAGE'}
              </div>
              <button
                type="button"
                onClick={handleEmergencyStop}
                className="nova-mob-btn-press w-full py-2 rounded-lg bg-[#FF3B4F] text-white font-mono text-xs font-bold uppercase cursor-pointer"
              >
                Emergency Stop
              </button>
            </div>
            <TrainingLossGraph progress={brain.liveTrainingProgress} />
          </div>
        );

      case 'settings':
      default:
        return (
          <div className="nova-mob-tab-enter space-y-3">
            <div className="rounded-xl bg-[#07121F] border border-[#A78BFA]/45 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#A78BFA]">
                <span>HELPER INBOX ({unreadInboxCount} UNREAD)</span>
                <span className="text-[#65F5C1]">NO AUTO-INSTALL</span>
              </div>
              {(brain.helperInbox || []).map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => handleHelperAction('read', entry)}
                  className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <HelperSymbolBadge helper={entry.helper} />
                    <span className="font-mono text-[9px] text-slate-300">
                      v{entry.version} · {entry.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200">{entry.whatsNew}</div>
                  <div className="text-[10px] text-slate-400">{entry.report}</div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('approve', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('reject', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#FF806F]/20 border border-[#FF806F] text-[#FF806F] cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('read', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Read
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#07121F] border border-[#65F5C1]/35 p-3 space-y-2 text-xs">
              <div className="font-mono text-[10px] uppercase text-[#65F5C1] font-semibold">
                One-Time PC Link
              </div>
              <div className="text-slate-200 break-words">
                Status: {reconnectingFlag ? 'Reconnecting...' : isConnectedToPc ? 'Connected to PC' : 'PC offline'}
              </div>
              <div className="font-mono text-[10px] text-slate-400 break-all">
                PC Address: {brain.phoneLink.pcAddress || 'UNRECORDED'}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Last seen: {brain.phoneLink.lastSeenAt ? formatLocalNewYork(brain.phoneLink.lastSeenAt) : 'UNRECORDED'}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {brain.phoneLink.pairedOnce && !isConnectedToPc && (
                  <button
                    type="button"
                    onClick={() => attemptBackendAutoReconnect(brain.phoneLink)}
                    className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] cursor-pointer"
                  >
                    Reconnect Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDisconnectAndPairAgain}
                  className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#FF806F]/20 border border-[#FF806F] text-[#FF806F] font-mono text-[11px] cursor-pointer"
                >
                  Disconnect / Pair again
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#07121F] border border-slate-800 p-3 space-y-2 text-xs">
              <div className="font-mono text-[10px] uppercase text-[#A78BFA]">
                Sound, Motion &amp; Lockdown
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setBrain((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, soundWhooshEnabled: !prev.settings.soundWhooshEnabled },
                    }))
                  }
                  className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#102B40] border border-slate-700 font-mono text-[11px] text-slate-200 cursor-pointer"
                >
                  Sound: {brain.settings.soundWhooshEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBrain((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        reducedMotionOverride:
                          prev.settings.reducedMotionOverride === 'auto'
                            ? 'on'
                            : prev.settings.reducedMotionOverride === 'on'
                            ? 'off'
                            : 'auto',
                      },
                    }))
                  }
                  className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#102B40] border border-slate-700 font-mono text-[11px] text-[#A78BFA] cursor-pointer"
                >
                  Motion: {brain.settings.reducedMotionOverride.toUpperCase()}
                </button>
              </div>
              <button
                type="button"
                onClick={handleEmergencyStop}
                className="nova-mob-btn-press w-full py-2 rounded-lg bg-[#FF3B4F] text-white font-mono text-xs font-bold uppercase cursor-pointer"
              >
                Emergency Stop
              </button>
            </div>
          </div>
        );
    }
  };

  const needsFirstTimeConnect = !brain.phoneLink.pairedOnce;

  return (
    <div
      style={{
        fontFamily: "'Inter', system-ui, sans-serif",
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      className="min-h-screen w-full bg-[#050d17] text-slate-100 flex items-center justify-center p-2 sm:p-4 overflow-x-hidden"
    >
      <style>{`
        @keyframes novaMobOrbBreathe {
          0%, 100% { transform: scale(1) translateY(0px); }
          50% { transform: scale(1.035) translateY(-2px); }
        }
        @keyframes novaMobAuraPulse {
          0%, 100% { opacity: 0.72; transform: scale(0.97); }
          50% { opacity: 1; transform: scale(1.06); }
        }
        @keyframes novaMobEyeBlink {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.12); }
        }
        @keyframes novaMobMouthSpeak {
          0%, 100% { transform: scaleY(0.85); }
          50% { transform: scaleY(1.3); }
        }
        @keyframes novaMobRingSpin {
          from { transform: rotate(-22deg); }
          to { transform: rotate(338deg); }
        }
        @keyframes novaMobRingSpinRev {
          from { transform: rotate(26deg); }
          to { transform: rotate(-334deg); }
        }
        @keyframes novaMobPopupSpring {
          0% { opacity: 0; transform: translateY(16px) scale(0.94); }
          65% { opacity: 1; transform: translateY(-3px) scale(1.015); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobTabEnter {
          0% { opacity: 0; transform: translateY(9px) scale(0.99); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobNavBounce {
          0% { transform: translateY(0px) scale(1); }
          40% { transform: translateY(-5px) scale(1.06); }
          75% { transform: translateY(1px) scale(0.98); }
          100% { transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobLockdownPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(255, 59, 79, 0.38); }
          50% { box-shadow: 0 0 0 8px rgba(255, 59, 79, 0); }
        }
        .nova-mob-orb-breathe { animation: novaMobOrbBreathe 3.4s cubic-bezier(0.37, 0, 0.63, 1) infinite; will-change: transform; }
        .nova-mob-aura-pulse { animation: novaMobAuraPulse 3.4s cubic-bezier(0.37, 0, 0.63, 1) infinite; will-change: transform, opacity; }
        .nova-mob-eye-blink { transform-origin: 110px 102px; animation: novaMobEyeBlink 4.6s ease-in-out infinite; }
        .nova-mob-mouth-speak { transform-origin: 110px 126px; animation: novaMobMouthSpeak 0.34s ease-in-out infinite; }
        .nova-mob-ring-spin { transform-origin: 110px 110px; animation: novaMobRingSpin 7.5s linear infinite; will-change: transform; }
        .nova-mob-ring-spin-rev { transform-origin: 110px 110px; animation: novaMobRingSpinRev 9.5s linear infinite; will-change: transform; }
        .nova-mob-popup-spring { animation: novaMobPopupSpring 0.3s cubic-bezier(0.22, 1, 0.36, 1) both; will-change: transform, opacity; }
        .nova-mob-tab-enter { animation: novaMobTabEnter 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; will-change: transform, opacity; }
        .nova-mob-nav-bounce { animation: novaMobNavBounce 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
        .nova-mob-lockdown-pulse { animation: novaMobLockdownPulse 1.7s ease-in-out infinite; }
        .nova-mob-btn-press { transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1); }
        .nova-mob-btn-press:active { transform: scale(0.955); }
        ${
          prefersReducedMotion
            ? `.nova-mob-orb-breathe,
               .nova-mob-aura-pulse,
               .nova-mob-eye-blink,
               .nova-mob-mouth-speak,
               .nova-mob-ring-spin,
               .nova-mob-ring-spin-rev,
               .nova-mob-popup-spring,
               .nova-mob-tab-enter,
               .nova-mob-nav-bounce,
               .nova-mob-lockdown-pulse { animation: none !important; }`
            : ''
        }
      `}</style>

      <div
        style={{
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="w-full max-w-[430px] min-h-[660px] max-h-[92dvh] rounded-[2.5rem] border-2 border-[#65F5C1]/45 bg-[#07121F] shadow-2xl flex flex-col overflow-hidden relative"
      >
        <div className="pt-2.5 pb-1 flex justify-center bg-[#07121F] shrink-0">
          <div className="w-24 h-5 rounded-full bg-[#050d17] border border-slate-800 flex items-center justify-end pr-2">
            <span className="w-2 h-2 rounded-full bg-[#65F5C1]/40" />
          </div>
        </div>

        <div className="px-3.5 py-2 bg-[#102B40] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {brain.firstRun.assistantName} iPhone
            </div>
            <div className="text-[10px] font-mono text-[#65F5C1] truncate">
              {formatLocalNewYork(utcClock)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="nova-mob-btn-press px-2 py-0.5 rounded-full bg-[#07121F] border border-[#A78BFA]/60 text-[#A78BFA] font-mono text-[10px] cursor-pointer"
            >
              Alerts ({unreadAlertsCount})
            </button>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[10px] border ${
                isConnectedToPc
                  ? 'bg-[#65F5C1]/15 border-[#65F5C1]/60 text-[#65F5C1]'
                  : 'bg-[#07121F] border-slate-700 text-slate-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnectedToPc ? 'bg-[#65F5C1]' : 'bg-[#FF806F]'
                }`}
              />
              {reconnectingFlag ? 'Syncing' : isConnectedToPc ? 'PC Linked' : 'PC Offline'}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
          {needsFirstTimeConnect ? (
            <div className="rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/40 p-3.5 space-y-3">
              <div className="space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#65F5C1]">
                  One-Time PC Pairing
                </div>
                <div className="text-sm font-bold text-white">Link iPhone to Nova PC</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Enter the PC address and 6-digit one-time pairing code shown on Nova PC.
                </p>
              </div>

              <form onSubmit={handleOneTimeConnectSubmit} className="space-y-2.5">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-300 mb-1">
                    PC Address
                  </label>
                  <input
                    type="text"
                    value={pairAddressInput}
                    onChange={(e) => setPairAddressInput(e.target.value)}
                    placeholder="192.168.x.x:8765"
                    className="w-full rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-3 py-2 text-xs text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-300 mb-1">
                    6-Digit One-Time Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-3 py-2 font-mono text-sm tracking-[0.25em] text-white placeholder-slate-500"
                  />
                </div>

                {brain.phoneLink.connectionError && (
                  <div className="rounded-xl bg-[#07121F] border border-[#FF806F]/60 p-2.5 font-mono text-[10px] text-[#FF806F]">
                    {brain.phoneLink.connectionError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={connectingFlag}
                  className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#65F5C1] text-[#07121F] font-mono text-xs font-bold uppercase cursor-pointer disabled:opacity-60"
                >
                  {connectingFlag ? 'Verifying...' : 'Pair Once'}
                </button>
              </form>
            </div>
          ) : (
            renderConnectedBody()
          )}
        </div>

        <div
          style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))' }}
          className={`px-2 pt-2 bg-[#07121F] border-t border-slate-800 grid ${
            isTrainingActive ? 'grid-cols-5' : 'grid-cols-4'
          } gap-1.5 font-mono text-[10px] shrink-0`}
        >
          {[
            { id: 'home', label: 'HUD' },
            { id: 'town', label: 'World' },
            { id: 'agents', label: 'Agents' },
            ...(isTrainingActive ? [{ id: 'pipeline', label: 'Train' }] : []),
            { id: 'settings', label: 'More' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const bouncing = bouncingTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`nova-mob-btn-press w-full min-w-0 px-1 py-1.5 rounded-lg text-center border cursor-pointer truncate transition-transform duration-150 ${
                  bouncing ? 'nova-mob-nav-bounce' : ''
                } ${
                  active
                    ? 'bg-[#65F5C1]/20 border-[#65F5C1] text-[#65F5C1] font-semibold -translate-y-0.5'
                    : 'bg-[#102B40]/60 border-transparent text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}