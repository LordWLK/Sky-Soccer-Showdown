// Gestes communs aux robots : lancer une partie, viser juste, frapper.
export const EQUIPE = { allemagne: 0, italie: 1, espagne: 2, france: 3, bresil: 4, angleterre: 5, argentine: 6, portugal: 7 };

// mode : duel, duel2, tourney, golf, golf9, daily, survie, defis
export async function lancer(b, mode = 'duel', { equipe = 3, equipe2 = 4, graine = 5, idx = 0, dur = false } = {}) {
  await b.page.evaluate(([m, o]) => {
    const g = window.__game;
    window.__ui.hide('#title-screen');
    g.setDifficulty(o.dur ? 'hard' : 'normal');
    ({
      duel: () => g.startMatch(o.equipe),
      duel2: () => g.startMatch2(o.equipe, o.equipe2),
      tourney: () => g.startTournament(o.equipe),
      golf: () => g.startGolf(o.equipe, { seed: o.graine }),
      golf9: () => g.startGolf(o.equipe, { count: 9, seed: o.graine }),
      daily: () => g.startGolf(o.equipe, { daily: true }),
      survie: () => g.startSurvival(o.equipe),
      defis: () => g.startChallenge(o.equipe, o.idx),
    })[m]();
  }, [mode, { equipe, equipe2, graine, idx, dur }]);
}

// Vise la cible, vent compris, puis tire comme un doigt sur l'écran.
// ex / ey décalent le point visé, en mètres ; lacher: false garde la visée.
export async function viser(b, { ex = 0, ey = 0, tenir = 0.7, lacher = true, duree = 0.25 } = {}) {
  return b.page.evaluate(([dx, dy, hold, rel, dur]) => {
    const g = window.__game, d = g.debug, S = window.__sky, W = innerWidth, H = innerHeight;
    const golf = d.mode === 'golf' && d.golf;
    let st, tgt, cap = 0, angle = 40;
    if (golf) {
      st = d.golf.rest.clone(); tgt = { ...d.golf.target }; cap = d.golf.heading;
      if (d.club === 'cloche') angle = 55;
      if (tgt.goal) { tgt.x += dx; tgt.y += dy; }
    } else {
      st = d.shooters[d.locals ? d.locals[d.activeLocal] : d.playerIdx].ballStart(0.38);
      tgt = { x: dx, y: -3 + 0.9 + dy, z: window.__world.goalLineZ() - 0.2 };
    }
    // même balistique que le jeu : on corrige la dérive due au vent
    const e = angle * Math.PI / 180, G = 18, vent = g.currentWind();
    let tx = tgt.x, v, lacet;
    for (let i = 0; i < 6; i++) {
      const ddx = tx - st.x, ddz = tgt.z - st.z, dh = Math.hypot(ddx, ddz), h = tgt.y - st.y;
      v = Math.sqrt(G * dh * dh / (2 * Math.cos(e) ** 2 * (dh * Math.tan(e) - h)));
      lacet = Math.atan2(ddx, -ddz);
      tx = tgt.x - 0.5 * vent * (dh / (v * Math.cos(e))) ** 2;
    }
    const ry = Math.atan2(Math.sin(lacet - cap), Math.cos(lacet - cap));
    const force = (v / 36) ** 2;
    const X = W / 2, Y = H * 0.32, n = Math.max(1, Math.round(dur * 60));
    g.pointerDown(X, Y);
    for (let i = 1; i <= n; i++) { g.pointerMove(X - ry * W / 1.15 * i / n, Y + force * 0.62 * H * i / n); S.step(1 / 60); }
    S.step(hold);
    if (rel) g.pointerUp();
    return { force, vent, cadre: d.framed, etat: d.state };
  }, [ex, ey, tenir, lacher, duree]);
}
