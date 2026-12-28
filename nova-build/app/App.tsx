import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { NOVA_HUD_HTML } from './src/hud-html';
import { EMBEDDED_OTA_VERSION, EMBEDDED_WHATS_NEW, OTA_MANIFEST_URL } from './src/ota-version';

// Nova mobile shell + OTA updater.
// The IPA embeds one HUD bundle. Newer HUD bundles are published to the
// public manifest (goldkid1000.github.io/nova-ota) by Muse / ChatGPT /
// Grok Bot through GitHub. This shell checks the manifest, downloads the
// bundle with a real progress bar, verifies SHA-256, stores it in
// AsyncStorage, applies it on restart (WebView reload), and rolls back
// automatically if the new bundle does not report healthy after boot.
// Native changes (new native modules) still need a new IPA; HUD/UI/logic
// updates do not.

// Notifications are loaded lazily and guarded: a missing native module or
// sideload entitlement must never crash Nova at splash. In-app alerts still work.
declare const require: any;
let Notifications: any = null;
function loadNotifications() {
  if (Notifications) return Notifications;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    Notifications = require('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true,
        shouldShowBanner: true, shouldShowList: true,
      }),
    });
  } catch { Notifications = null; }
  return Notifications;
}
async function ensureNotificationPermission(): Promise<string> {
  const N = loadNotifications();
  if (!N?.getPermissionsAsync) return 'unavailable';
  try {
    let perm = await N.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain !== false && N.requestPermissionsAsync) {
      perm = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    }
    return perm.granted ? 'granted' : (perm.status || 'denied');
  } catch { return 'unavailable'; }
}
const PAIR_KEY = 'nova_mobile_paired_record_v1';
const MIRROR_KEY = 'nova_pair_record_mirror_v1';
const OTA_CURRENT = 'nova_ota_current_v1'; // {version, html, whatsNew, sha256}
const OTA_PREVIOUS = 'nova_ota_previous_v1';
const OTA_PENDING = 'nova_ota_pending_v1'; // downloaded, not yet applied
const OTA_UNCONFIRMED = 'nova_ota_unconfirmed_v1'; // version applied, awaiting healthy
const OTA_FAILED = 'nova_ota_failed_v1'; // version that rolled back; do not retry
const SETTINGS_KEY = 'nova_mobile_settings_v1';
const SETTINGS_MIRROR = 'nova_settings_mirror_v1';

// Minimal built-in HUD: no CDN, no Tailwind, inline CSS only. Shown if the
// full HUD never reports healthy, so Nova is never a black screen.
const FALLBACK_HTML = `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>NOVA</title><style>body{margin:0;background:#07121F;color:#EDF8FF;font-family:system-ui,sans-serif;padding:56px 24px}h1{color:#65F5C1;letter-spacing:4px;font-size:22px}p{color:#94A3B8;font-size:14px;line-height:1.5}button{display:block;width:100%;margin:12px 0;padding:14px;border-radius:12px;border:1px solid #65F5C1;background:#102B40;color:#65F5C1;font-size:15px}</style></head>
<body><h1>NOVA</h1><p>Safe mode. The full HUD did not start, so this built-in screen is showing instead of a black screen.</p>
<p>Version ${EMBEDDED_OTA_VERSION}. Your pairing is kept.</p>
<button onclick="post('ota-check')">Check for update</button>
<button onclick="post('ota-apply')">Apply downloaded update</button>
<button onclick="post('ota-rollback')">Roll back update</button>
<script>function post(t){try{window.ReactNativeWebView.postMessage(JSON.stringify({type:t}))}catch(e){}}
try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'ota-healthy'}))}catch(e){}</script></body></html>`;

function versionParts(v: string): number[] {
  return String(v).replace(/^v/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
}
function isNewerVersion(candidate: string, current: string): boolean {
  const a = versionParts(candidate); const b = versionParts(current);
  for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); }
  return false;
}

type OtaBundle = { version: string; html: string; whatsNew: string; sha256?: string };
type OtaState = {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'applying' | 'error' | 'uptodate' | 'rolledback';
  currentVersion: string;
  availableVersion?: string;
  whatsNew: string;
  progress?: number; // 0-100 real download progress (1 decimal)
  downloadedBytes?: number;
  totalBytes?: number;
  sizeBytes?: number;
  etaSeconds?: number | null;
  message?: string;
  canRollback: boolean;
};

async function loadBundle(key: string): Promise<OtaBundle | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const b = JSON.parse(raw);
    if (b && typeof b.version === 'string' && typeof b.html === 'string' && b.html.includes('id="root"')) return b;
    return null;
  } catch {
    return null;
  }
}

function downloadWithProgress(
  url: string,
  onProgress: (pct: number, etaSeconds: number | null, loaded: number, total: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const started = Date.now();
    xhr.open('GET', url, true);
    xhr.responseType = 'text';
    xhr.onprogress = (e: any) => {
      if (e && !e.lengthComputable && e.loaded > 0) onProgress(0, null, e.loaded, 0);
      if (e && e.lengthComputable && e.total > 0) {
        const pct = Math.min(100, Math.round((e.loaded / e.total) * 1000) / 10);
        const elapsed = (Date.now() - started) / 1000;
        const rate = elapsed > 0 ? e.loaded / elapsed : 0;
        const eta = rate > 0 ? Math.max(0, Math.round((e.total - e.loaded) / rate)) : null;
        onProgress(pct, eta, e.loaded, e.total);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) resolve(xhr.responseText);
      else reject(new Error(`Download failed (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Download failed — no connection to update server'));
    xhr.ontimeout = () => reject(new Error('Download timed out'));
    xhr.timeout = 60000;
    xhr.send();
  });
}

export default function App() {
  const [seed, setSeed] = useState<string | null | undefined>(undefined);
  const [settingsSeed, setSettingsSeed] = useState<string | null>(null);
  const downloadingRef = useRef(false);
  const [html, setHtml] = useState<string | null>(null);
  const [bootKey, setBootKey] = useState(0);
  const [hudError, setHudError] = useState<string | null>(null);
  const healthyRef = useRef(false);
  const [ota, setOta] = useState<OtaState>({
    status: 'idle',
    currentVersion: EMBEDDED_OTA_VERSION,
    whatsNew: EMBEDDED_WHATS_NEW,
    canRollback: false,
  });
  const webRef = useRef<WebView>(null);
  const healthyTimer = useRef<any>(null);
  const otaRef = useRef(ota);
  otaRef.current = ota;
  const currentRef = useRef<OtaBundle | null>(null);

  const pushStateToHud = useCallback((s: OtaState) => {
    const js = `window.__NOVA_OTA_STATE__=${JSON.stringify(s)};window.dispatchEvent(new CustomEvent('nova-ota',{detail:${JSON.stringify(s)}}));true;`;
    webRef.current?.injectJavaScript(js);
  }, []);

  const setOtaBoth = useCallback(
    (s: OtaState) => {
      setOta(s);
      pushStateToHud(s);
    },
    [pushStateToHud],
  );

  const rollback = useCallback(
    async (reason: string) => {
      const failedVersion = otaRef.current.currentVersion;
      const prevRaw = await loadBundle(OTA_PREVIOUS);
      // Never roll back below the embedded HUD (v5.6.1+): an older stored
      // bundle is discarded and the embedded HUD shows instead.
      const prev = prevRaw && isNewerVersion(prevRaw.version, EMBEDDED_OTA_VERSION) ? prevRaw : null;
      await AsyncStorage.multiRemove([OTA_CURRENT, OTA_UNCONFIRMED, OTA_PENDING, OTA_PREVIOUS]).catch(() => {});
      if (failedVersion && failedVersion !== EMBEDDED_OTA_VERSION) {
        await AsyncStorage.setItem(OTA_FAILED, failedVersion).catch(() => {});
      }
      if (prev) {
        await AsyncStorage.setItem(OTA_CURRENT, JSON.stringify(prev)).catch(() => {});
        currentRef.current = prev;
        setHtml(prev.html);
        setOtaBoth({
          status: 'rolledback',
          currentVersion: prev.version,
          whatsNew: prev.whatsNew || EMBEDDED_WHATS_NEW,
          message: `Update ${failedVersion} failed (${reason}). Rolled back to ${prev.version}.`,
          canRollback: false,
        });
      } else {
        currentRef.current = null;
        setHtml(NOVA_HUD_HTML);
        setOtaBoth({
          status: 'rolledback',
          currentVersion: EMBEDDED_OTA_VERSION,
          whatsNew: EMBEDDED_WHATS_NEW,
          message: `Update ${failedVersion} failed (${reason}). Rolled back to built-in ${EMBEDDED_OTA_VERSION}.`,
          canRollback: false,
        });
      }
      setBootKey((k) => k + 1);
    },
    [setOtaBoth],
  );

  const armHealthyCheck = useCallback(
    (version: string) => {
      if (healthyTimer.current) clearTimeout(healthyTimer.current);
      healthyTimer.current = setTimeout(() => {
        rollback('new HUD did not report healthy in 20s');
      }, 20000);
      AsyncStorage.setItem(OTA_UNCONFIRMED, version).catch(() => {});
    },
    [rollback],
  );

  // Boot: pair seed + stored OTA bundle (or embedded), crash-loop guard.
  useEffect(() => {
    (async () => {
     try {
      const withTimeout = <T,>(p: Promise<T>, fallback: T) =>
        Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), 3000))]);
      const bootLoad = Promise.all([
        AsyncStorage.getItem(MIRROR_KEY).catch(() => null),
        loadBundle(OTA_CURRENT),
        loadBundle(OTA_PREVIOUS),
        AsyncStorage.getItem(OTA_UNCONFIRMED).catch(() => null),
        loadBundle(OTA_PENDING),
        AsyncStorage.getItem(SETTINGS_MIRROR).catch(() => null),
      ]);
      // Slow storage must not lose pairing/settings/OTA: wait for real values
      // (splash stays) instead of falling back to empty after a short timeout.
      const [mirror, currentRaw, previous, unconfirmed, pendingRaw, settingsMirror] = await bootLoad;
      setSettingsSeed(settingsMirror);
      try {
        const st = settingsMirror ? JSON.parse(settingsMirror) : null;
        if (!st || st.notificationsEnabled !== false) {
          setTimeout(() => { ensureNotificationPermission().catch(() => {}); }, 1500);
        }
      } catch { setTimeout(() => { ensureNotificationPermission().catch(() => {}); }, 1500); }
      let pending = pendingRaw;
      // Purge stale OTA bundle at/below embedded (crash-loop / downgrade guard).
      let current = currentRaw;
      if (current && !isNewerVersion(current.version, EMBEDDED_OTA_VERSION)) {
        await AsyncStorage.multiRemove([OTA_CURRENT, OTA_UNCONFIRMED]).catch(() => {});
        current = null;
      }
      if (previous && !isNewerVersion(previous.version, EMBEDDED_OTA_VERSION)) {
        await AsyncStorage.removeItem(OTA_PREVIOUS).catch(() => {});
      }
      const failedStored = await AsyncStorage.getItem(OTA_FAILED).catch(() => null);
      if (failedStored && !isNewerVersion(failedStored, EMBEDDED_OTA_VERSION)) {
        await AsyncStorage.removeItem(OTA_FAILED).catch(() => {});
      }
      if (pending && !isNewerVersion(pending.version, current?.version || EMBEDDED_OTA_VERSION)) {
        await AsyncStorage.removeItem(OTA_PENDING).catch(() => {});
        pending = null;
      }
      setSeed(mirror);
      if (current && unconfirmed && unconfirmed === current.version) {
        // App was killed before the new bundle proved healthy: roll back.
        await AsyncStorage.setItem(OTA_FAILED, current.version).catch(() => {});
        await AsyncStorage.multiRemove([OTA_CURRENT, OTA_UNCONFIRMED]).catch(() => {});
        if (previous && isNewerVersion(previous.version, EMBEDDED_OTA_VERSION)) {
          await AsyncStorage.setItem(OTA_CURRENT, JSON.stringify(previous)).catch(() => {});
          currentRef.current = previous;
          setHtml(previous.html);
          setOta({
            status: 'rolledback',
            currentVersion: previous.version,
            whatsNew: previous.whatsNew || EMBEDDED_WHATS_NEW,
            message: `Update ${current.version} did not finish starting. Rolled back to ${previous.version}.`,
            canRollback: false,
          });
        } else {
          setHtml(NOVA_HUD_HTML);
          setOta({
            status: 'rolledback',
            currentVersion: EMBEDDED_OTA_VERSION,
            whatsNew: EMBEDDED_WHATS_NEW,
            message: `Update ${current.version} did not finish starting. Rolled back to built-in version.`,
            canRollback: false,
          });
        }
        return;
      }
      if (current) {
        currentRef.current = current;
        setHtml(current.html);
        setOta({
          status: pending ? 'ready' : 'idle',
          currentVersion: current.version,
          availableVersion: pending?.version,
          whatsNew: pending?.whatsNew || current.whatsNew || EMBEDDED_WHATS_NEW,
          canRollback: !!previous,
        });
      } else {
        setHtml(NOVA_HUD_HTML);
        setOta({
          status: pending ? 'ready' : 'idle',
          currentVersion: EMBEDDED_OTA_VERSION,
          availableVersion: pending?.version,
          whatsNew: pending?.whatsNew || EMBEDDED_WHATS_NEW,
          canRollback: false,
        });
      }
     } catch {
       // Never hang/crash on splash: fall back to embedded HUD.
       setSeed(null);
       setHtml(NOVA_HUD_HTML);
     }
    })();
  }, []);

  const checkForUpdate = useCallback(
    async (auto = false) => {
      const cur = otaRef.current;
      if (cur.status === 'downloading' || cur.status === 'checking') return;
      setOtaBoth({ ...cur, status: 'checking', message: 'Checking for update…' });
      try {
        const r = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
        if (!r.ok) throw new Error(`Update server HTTP ${r.status}`);
        const m = await r.json();
        const failed = await AsyncStorage.getItem(OTA_FAILED).catch(() => null);
        if (!m || typeof m.version !== 'string' || typeof m.bundleUrl !== 'string') {
          throw new Error('Bad update manifest');
        }
        if (!isNewerVersion(m.version, cur.currentVersion)) {
          setOtaBoth({ ...cur, status: 'uptodate', message: `Nova is up to date (${cur.currentVersion}).` });
          return;
        }
        if (failed && failed === m.version) {
          setOtaBoth({ ...cur, status: 'error', message: `Update ${m.version} rolled back before; waiting for a newer fix.` });
          return;
        }
        setOtaBoth({
          ...cur,
          status: 'available',
          availableVersion: m.version,
          sizeBytes: Number(m.sizeBytes) || undefined,
          totalBytes: Number(m.sizeBytes) || undefined,
          whatsNew: String(m.whatsNew || ''),
          message: `Update ${m.version} available.`,
        });
        // MANUAL ONLY: check never downloads. Owner taps Download, then Apply.
      } catch (e: any) {
        setOtaBoth({
          ...otaRef.current,
          status: auto ? 'idle' : 'error',
          message: auto ? undefined : `Could not check for updates: ${e?.message || e}`,
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setOtaBoth],
  );

  const downloadUpdate = useCallback(
    async (manifest?: any) => {
      if (downloadingRef.current) return;
      downloadingRef.current = true;
      let m = manifest;
      try {
        if (!m) {
          const r = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`);
          if (!r.ok) throw new Error(`Update server HTTP ${r.status}`);
          m = await r.json();
        }
        const cur = otaRef.current;
        if (!m || typeof m.version !== 'string' || typeof m.bundleUrl !== 'string') throw new Error('Bad update manifest');
        if (!isNewerVersion(m.version, cur.currentVersion)) {
          setOtaBoth({ ...cur, status: 'uptodate', message: `Nova is up to date (${cur.currentVersion}).` });
          return;
        }
        if (!String(m.bundleUrl).startsWith('https://goldkid1000.github.io/')) throw new Error('Update host not allowed');
        if (!m.sha256) throw new Error('Update manifest missing SHA-256');
        setOtaBoth({
          ...cur,
          status: 'downloading',
          availableVersion: m.version,
          whatsNew: String(m.whatsNew || ''),
          progress: 0,
          downloadedBytes: 0,
          totalBytes: Number(m.sizeBytes) || undefined,
          sizeBytes: Number(m.sizeBytes) || undefined,
          etaSeconds: null,
          message: `Downloading Nova ${m.version}…`,
        });
        const bundleHtml = await downloadWithProgress(m.bundleUrl, (pct, eta, loaded, total) => {
          const prevPct = otaRef.current.progress || 0;
          setOtaBoth({ ...otaRef.current, status: 'downloading', progress: Math.max(prevPct, pct), downloadedBytes: loaded, totalBytes: total || Number(m.sizeBytes) || undefined, etaSeconds: eta });
        });
        if (!bundleHtml.includes('id="root"') || bundleHtml.length < 10000) {
          throw new Error('Downloaded bundle looks incomplete');
        }
        const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, bundleHtml);
        if (digest.toLowerCase() !== String(m.sha256).toLowerCase()) {
          throw new Error('Update checksum mismatch — not applying');
        }
        if (m.sizeBytes && unescape(encodeURIComponent(bundleHtml)).length !== Number(m.sizeBytes)) {
          throw new Error('Update size mismatch — not applying');
        }
        const pending: OtaBundle = {
          version: m.version,
          html: bundleHtml,
          whatsNew: String(m.whatsNew || ''),
          sha256: m.sha256,
        };
        await AsyncStorage.setItem(OTA_PENDING, JSON.stringify(pending));
        setOtaBoth({
          ...otaRef.current,
          status: 'ready',
          availableVersion: m.version,
          whatsNew: pending.whatsNew,
          progress: 100,
          downloadedBytes: Number(m.sizeBytes) || undefined,
          totalBytes: Number(m.sizeBytes) || undefined,
          sizeBytes: Number(m.sizeBytes) || undefined,
          etaSeconds: 0,
          message: `Nova ${m.version} downloaded. Tap Apply update to restart into it.`,
        });
      } catch (e: any) {
        setOtaBoth({ ...otaRef.current, status: 'error', progress: undefined, message: `Update download failed: ${e?.message || e}` });
      } finally {
        downloadingRef.current = false;
      }
    },
    [setOtaBoth],
  );

  const applyUpdate = useCallback(async () => {
    const pending = await loadBundle(OTA_PENDING);
    if (!pending) {
      // MANUAL ONLY: Apply never downloads first. Owner taps Download first.
      setOtaBoth({ ...otaRef.current, status: otaRef.current.availableVersion ? 'available' : 'idle', message: 'Nothing downloaded yet. Tap Check for update, then Download, then Apply.' });
      return;
    }
    const cur = currentRef.current;
    if (!isNewerVersion(pending.version, cur?.version || EMBEDDED_OTA_VERSION)) {
      await AsyncStorage.removeItem(OTA_PENDING).catch(() => {});
      setOtaBoth({ ...otaRef.current, status: 'uptodate', message: 'Downloaded update is not newer — discarded.' });
      return;
    }
    if (cur) await AsyncStorage.setItem(OTA_PREVIOUS, JSON.stringify(cur)).catch(() => {});
    else await AsyncStorage.removeItem(OTA_PREVIOUS).catch(() => {});
    await AsyncStorage.setItem(OTA_CURRENT, JSON.stringify(pending));
    await AsyncStorage.removeItem(OTA_PENDING).catch(() => {});
    currentRef.current = pending;
    setOtaBoth({
      status: 'applying',
      currentVersion: pending.version,
      whatsNew: pending.whatsNew,
      progress: 100,
      message: `Applying Nova ${pending.version}…`,
      canRollback: true,
    });
    setHtml(pending.html);
    setBootKey((k) => k + 1);
    armHealthyCheck(pending.version);
  }, [armHealthyCheck, downloadUpdate, setOtaBoth]);

  // Black-screen guard: full HUD must report healthy within 9s of each boot,
  // otherwise show a native error screen with retry / safe mode.
  useEffect(() => {
    if (!html) return;
    healthyRef.current = false;
    const t = setTimeout(() => {
      if (!healthyRef.current) {
        setHudError('Nova HUD did not start in 9 seconds. This can happen if an update bundle is broken.');
      }
    }, 9000);
    return () => clearTimeout(t);
  }, [html, bootKey]);

  // MANUAL ONLY: no auto-check, auto-download or auto-apply on launch,
  // in background, or when closed. Owner taps Check -> Download -> Apply.

  if (seed === undefined || html === null) {
    return (
      <View style={styles.loading}>
        <StatusBar style="light" />
        <ActivityIndicator color="#65F5C1" size="large" />
        <Text style={styles.loadingText}>NOVA</Text>
        <Text style={styles.loadingSub}>Loading {ota.currentVersion}…</Text>
      </View>
    );
  }

  const seedScript = `
    (function () {
      try {
        var seed = ${JSON.stringify(seed)};
        if (seed && !window.localStorage.getItem('${PAIR_KEY}')) {
          window.localStorage.setItem('${PAIR_KEY}', seed);
        }
        var settingsSeed = ${JSON.stringify(settingsSeed)};
        if (settingsSeed && !window.localStorage.getItem('${SETTINGS_KEY}')) {
          window.localStorage.setItem('${SETTINGS_KEY}', settingsSeed);
        }
        window.__NOVA_NATIVE_FETCH__ = true;
        window.__NOVA_OTA_STATE__ = ${JSON.stringify(ota)};
        var last = window.localStorage.getItem('${PAIR_KEY}');
        setInterval(function () {
          try {
            var cur = window.localStorage.getItem('${PAIR_KEY}');
            if (cur !== last) {
              last = cur;
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pair-record', value: cur }));
            }
            var st = window.localStorage.getItem('${SETTINGS_KEY}');
            if (st !== window.__novaLastSettings) {
              window.__novaLastSettings = st;
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'settings-record', value: st }));
            }
          } catch (e) {}
        }, 1500);
      } catch (e) {}
    })();
    true;
  `;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <WebView
        key={bootKey}
        ref={webRef}
        source={{ html, baseUrl: 'https://nova.local/' }}
        style={styles.web}
        originWhitelist={['https://nova.local', 'about:*', 'data:*', 'blob:*']}
        onShouldStartLoadWithRequest={(req: any) => {
          const u = String(req?.url || '');
          return u.startsWith('https://nova.local') || u.startsWith('about:') || u.startsWith('data:') || u.startsWith('blob:');
        }}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        injectedJavaScriptBeforeContentLoaded={seedScript}
        onLoadEnd={() => pushStateToHud(otaRef.current)}
        onError={(e: any) => {
          setHudError(`Nova HUD failed to load (${e?.nativeEvent?.description || 'WebView error'}).`);
          if (otaRef.current.status === 'applying') rollback('WebView load error');
        }}
        onHttpError={(e: any) => {
          setHudError(`Nova HUD load HTTP ${e?.nativeEvent?.statusCode || 'error'}.`);
        }}
        onMessage={(event) => {
          try {
            if (String(event.nativeEvent.data || '').length > 200000) return;
            const msg = JSON.parse(event.nativeEvent.data);
            const allowed = ['pair-record','settings-record','ota-healthy','hud-error','notify-permission','notify','ota-check','ota-download','ota-apply','ota-rollback','nova-fetch'];
            if (!allowed.includes(msg?.type)) return;
            if (msg?.type === 'pair-record') {
              if (msg.value && String(msg.value).length < 4000) AsyncStorage.setItem(MIRROR_KEY, String(msg.value)).catch(() => {});
              else AsyncStorage.removeItem(MIRROR_KEY).catch(() => {});
            } else if (msg?.type === 'settings-record') {
              if (msg.value) AsyncStorage.setItem(SETTINGS_MIRROR, String(msg.value).slice(0, 4000)).catch(() => {});
            } else if (msg?.type === 'ota-healthy') {
              healthyRef.current = true;
              setHudError(null);
              if (healthyTimer.current) clearTimeout(healthyTimer.current);
              AsyncStorage.removeItem(OTA_UNCONFIRMED).catch(() => {});
              if (otaRef.current.status === 'applying') {
                setOtaBoth({
                  ...otaRef.current,
                  status: 'uptodate',
                  message: `Nova ${otaRef.current.currentVersion} applied. No new IPA needed.`,
                });
              }
            } else if (msg?.type === 'hud-error') {
              // HUD crashed before rendering: show safe-mode overlay now,
              // don't make the user wait for the 9s healthy timeout.
              if (!healthyRef.current) setHudError('Nova HUD hit an error starting. Check for an update, then Apply downloaded update.');
            } else if (msg?.type === 'notify-permission') {
              ensureNotificationPermission().then((status) => {
                webRef.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('nova-notify-permission',{detail:${JSON.stringify({ status })}}));true;`);
              }).catch(() => {});
            } else if (msg?.type === 'notify') {
              (async () => {
                const status = await ensureNotificationPermission();
                webRef.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('nova-notify-permission',{detail:${JSON.stringify({ status })}}));true;`);
                if (status !== 'granted') return;
                const N = loadNotifications();
                const badge = Math.max(0, Math.min(99, Number(msg.badge) || 0));
                await N?.scheduleNotificationAsync?.({ content: { title: String(msg.title || 'Nova').slice(0, 80), body: String(msg.body || '').slice(0, 240), sound: 'default', badge }, trigger: null });
                if (badge > 0) await N?.setBadgeCountAsync?.(badge).catch(() => {});
              })().catch(() => {});
                        } else if (msg?.type === 'nova-fetch') {
              // Native fetch bridge: WebView origin https://nova.local makes
              // http://LAN backend fetches mixed-content (Load failed in
              // WKWebView, works in Safari). RN fetch + ATS arbitrary loads
              // reaches the PC. Only private/LAN/Tailscale hosts, port 8765.
              const reply = (payload: any) => {
                const js = `window.dispatchEvent(new CustomEvent('nova-native-fetch',{detail:${JSON.stringify({ id: msg.id, ...payload })}}));true;`;
                webRef.current?.injectJavaScript(js);
              };
              (async () => {
                try {
                  const u = new URL(String(msg.url || ''));
                  const host = u.hostname;
                  const priv = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.)/.test(host) || host.endsWith('.ts.net') || host === 'localhost';
                  if (u.protocol !== 'http:' || !priv || (u.port && u.port !== '8765')) throw new Error('Blocked non-LAN fetch');
                  const ctl = new AbortController();
                  const timer = setTimeout(() => ctl.abort(), Math.min(30000, Number(msg.timeoutMs) || 12000));
                  const r = await fetch(u.toString(), { method: msg.method || 'GET', headers: msg.headers || {}, body: msg.body || undefined, signal: ctl.signal }).finally(() => clearTimeout(timer));
                  const body = (await r.text()).slice(0, 500000);
                  reply({ status: r.status, body });
                } catch (e: any) {
                  reply({ error: e?.name === 'AbortError' ? 'AbortError' : String(e?.message || e || 'Load failed') });
                }
              })();
            } else if (msg?.type === 'ota-check') {
              checkForUpdate(false);
            } else if (msg?.type === 'ota-download') {
              downloadUpdate();
            } else if (msg?.type === 'ota-apply') {
              applyUpdate();
            } else if (msg?.type === 'ota-rollback') {
              rollback('manual rollback from More');
            }
          } catch {}
        }}
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator color="#65F5C1" size="large" />
            <Text style={styles.loadingText}>NOVA</Text>
          </View>
        )}
        startInLoadingState
      />
      {hudError ? (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorTitle}>NOVA</Text>
          <Text style={styles.errorText}>{hudError}</Text>
          <Text style={styles.errorSub}>Version {ota.currentVersion} · pairing kept</Text>
          <Pressable style={styles.errorBtn} onPress={() => { setHudError(null); setBootKey((k) => k + 1); }}>
            <Text style={styles.errorBtnText}>Retry</Text>
          </Pressable>
          <Pressable style={styles.errorBtn} onPress={() => { setHudError(null); setHtml(FALLBACK_HTML); setBootKey((k) => k + 1); }}>
            <Text style={styles.errorBtnText}>Use safe mode screen</Text>
          </Pressable>
          <Pressable style={styles.errorBtn} onPress={() => { setHudError(null); setHtml(NOVA_HUD_HTML); setBootKey((k) => k + 1); }}>
            <Text style={styles.errorBtnText}>Use built-in HUD</Text>
          </Pressable>
          <Pressable style={styles.errorBtn} onPress={() => checkForUpdate(false)}>
            <Text style={styles.errorBtnText}>Check for update</Text>
          </Pressable>
          <Pressable style={styles.errorBtn} onPress={() => { setHudError(null); applyUpdate(); }}>
            <Text style={styles.errorBtnText}>Apply downloaded update{ota.availableVersion ? ` (${ota.availableVersion})` : ''}</Text>
          </Pressable>
          {ota.message ? <Text style={styles.errorSub}>{ota.message}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07121F' },
  web: { flex: 1, backgroundColor: '#07121F' },
  loading: {
    flex: 1,
    backgroundColor: '#07121F',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: { color: '#65F5C1', fontSize: 18, fontWeight: '700', letterSpacing: 4 },
  loadingSub: { color: '#94A3B8', fontSize: 12 },
  errorOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#07121F', alignItems: 'stretch', justifyContent: 'center', padding: 24, gap: 12 },
  errorTitle: { color: '#65F5C1', fontSize: 22, fontWeight: '700', letterSpacing: 4, textAlign: 'center' },
  errorText: { color: '#FF806F', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  errorSub: { color: '#94A3B8', fontSize: 12, textAlign: 'center' },
  errorBtn: { borderWidth: 1, borderColor: '#65F5C1', backgroundColor: '#102B40', borderRadius: 12, padding: 14 },
  errorBtnText: { color: '#65F5C1', fontSize: 15, textAlign: 'center', fontWeight: '600' },
});
