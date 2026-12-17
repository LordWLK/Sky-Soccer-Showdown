// Passerelle vers les modules natifs (Capacitor) quand le jeu tourne en
// application iOS / Android ; sans effet dans un navigateur. Pas de bundler :
// les modules sont lus dans window.Capacitor.Plugins, injecté par l'app.
const cap = window.Capacitor;
export const isNative = !!cap?.isNativePlatform?.();
const plugin = (name) => (isNative && cap.isPluginAvailable?.(name) ? cap.Plugins[name] : null);

// adresse à partager : dans l'app, location vaut « localhost »
export const shareUrl = isNative ? 'https://noqe.org/apps/sky-soccer/' : location.href;

// iOS ne connaît pas navigator.vibrate : durée traduite en impact
export function nativeVibrate(pattern) {
  const haptics = plugin('Haptics');
  if (!haptics) return false;
  if (Array.isArray(pattern)) haptics.notification({ type: 'SUCCESS' }).catch(() => {});
  else {
    const style = pattern >= 45 ? 'HEAVY' : pattern >= 25 ? 'MEDIUM' : 'LIGHT';
    haptics.impact({ style }).catch(() => {});
  }
  return true;
}

// renvoie false si le partage natif est indisponible (repli web)
export async function nativeShare(text) {
  const share = plugin('Share');
  if (!share) return false;
  await share.share({ text });
  return true;
}

// bouton Retour d'Android ; onBack() renvoie false s'il n'y a rien à fermer
export function onNativeBack(onBack) {
  const app = plugin('App');
  app?.addListener('backButton', () => { if (!onBack()) app.minimizeApp(); });
}
