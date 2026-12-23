// Passerelle vers les modules natifs (Capacitor) quand le jeu tourne en
// application iOS / Android ; sans effet dans un navigateur. Pas de bundler :
// les modules sont lus dans window.Capacitor.Plugins, injecté par l'app.
const cap = window.Capacitor;
export const isNative = !!cap?.isNativePlatform?.();
const plugin = (name) => (isNative && cap.isPluginAvailable?.(name) ? cap.Plugins[name] : null);
const quiet = () => {}; // un module absent ou refusé ne gêne jamais la partie

// adresse à partager : dans l'app, location vaut « localhost »
export const shareUrl = isNative ? 'https://noqe.org/apps/sky-soccer/' : location.href;

// iOS ne connaît pas navigator.vibrate : durée traduite en impact
export function nativeVibrate(pattern) {
  const haptics = plugin('Haptics');
  if (!haptics) return false;
  if (Array.isArray(pattern)) haptics.notification({ type: 'SUCCESS' }).catch(quiet);
  else {
    const style = pattern >= 45 ? 'HEAVY' : pattern >= 25 ? 'MEDIUM' : 'LIGHT';
    haptics.impact({ style }).catch(quiet);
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

// l'heure et la batterie suivent le ciel : encre foncée en plein jour,
// blanche la nuit. Sur les Android où la page s'arrête sous la barre, le
// fond de celle-ci reste bleu nuit : elle garde le blanc.
let ink = '';
export function nativeSky(bright) {
  const bars = plugin('SystemBars');
  if (!bars) return;
  const style = bright && underBar() ? 'LIGHT' : 'DARK'; // noms du module : LIGHT = fond clair
  if (style === ink) return;
  ink = style;
  bars.setStyle({ style, bar: 'StatusBar' }).catch(quiet);
}
function underBar() {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.cssText = 'position:fixed;top:0;width:1px;height:var(--sat)';
  const h = probe.offsetHeight;
  probe.remove();
  return h > 0;
}

// iPhone : la barre d'accueil s'efface pendant qu'on joue
if (isNative && cap.getPlatform?.() === 'ios') plugin('SystemBars')?.hide({ bar: 'NavigationBar' }).catch(quiet);
