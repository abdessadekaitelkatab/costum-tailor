/**
 * Where the platform is running, seen from the browser. The "app shells" have no address bar or back button,
 * so a file opened in them would replace the platform's own screen:
 *  - Mac and Windows apps (Electron, desktop/main.js)
 *  - Android app (WebView, apps/mobile, user agent "CostumTailorApp")
 *  - the home-screen app on iPad / iPhone / Android (display-mode standalone)
 */
type NativeShare = { share?: number };
type ShellWindow = Window & { ReactNativeWebView?: { postMessage: (m: string) => void }; ctNative?: NativeShare };

export function isElectron(): boolean {
  return typeof navigator !== 'undefined' && /Electron\//.test(navigator.userAgent);
}

export function isAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as ShellWindow).ReactNativeWebView) || /CostumTailorApp/.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function inAppShell(): boolean {
  return isElectron() || isAndroidApp() || isStandalone();
}

/** Android app 2.1+: hands a file to Android's own share sheet (WhatsApp, Gmail…). Older app versions lack it. */
export function nativeShare(): ((file: File, text: string) => Promise<void>) | null {
  if (typeof window === 'undefined') return null;
  const w = window as ShellWindow;
  if (!w.ReactNativeWebView || !w.ctNative?.share) return null;
  return async (file, text) => {
    const base64 = await new Promise<string>((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => ko(r.error);
      r.readAsDataURL(file);
    });
    w.ReactNativeWebView!.postMessage(JSON.stringify({ type: 'ct-share', name: file.name, mime: file.type || 'application/pdf', base64, text }));
  };
}
