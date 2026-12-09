import React, { useMemo } from 'react';

/**
 * Racines décoratives de la page de connexion : elles prolongent l'arbre
 * du logo (téléphone) ou la forêt du panneau gauche (grand écran).
 * Dessin généré de façon déterministe (même rendu serveur et navigateur).
 */

interface Seg {
  d: string;
  w: number;
  depth: number;
  delay: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function grow(
  out: Seg[],
  dots: Array<[number, number, number]>,
  r: () => number,
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  depth: number,
  gravity: number,
  t: number
) {
  if (depth <= 0 || width < 0.35) return;
  // Les racines descendent doucement (gravité vers l'angle cible)
  const a = angle + (gravity - angle) * 0.12 + (r() - 0.5) * 0.35;
  const ex = x + Math.cos(a) * len;
  const ey = y + Math.sin(a) * len;
  const bend = (r() - 0.5) * len * 0.32;
  const cx = (x + ex) / 2 - Math.sin(a) * bend;
  const cy = (y + ey) / 2 + Math.cos(a) * bend;
  out.push({
    d: `M${x.toFixed(1)} ${y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    w: width,
    depth,
    delay: t,
  });
  if (depth <= 2 && r() > 0.55) dots.push([ex, ey, Math.max(1.2, width * 0.9)]);
  const kids = depth > 4 ? 2 : r() > 0.35 ? 2 : 1;
  for (let k = 0; k < kids; k++) {
    // Le premier enfant prolonge la racine, le second part sur le côté
    const side = r() > 0.5 ? 1 : -1;
    const spread = k === 0 ? (r() - 0.5) * 0.25 : side * (0.4 + r() * 0.45);
    grow(out, dots, r, ex, ey, a + (kids === 1 ? (r() - 0.5) * 0.5 : spread), len * (k === 0 ? 0.82 + r() * 0.1 : 0.6 + r() * 0.15), width * (k === 0 ? 0.74 : 0.5), depth - 1, gravity, t + 0.18);
  }
}

interface Origin {
  x: number;
  y: number;
  angle: number;
  len: number;
  width: number;
  depth: number;
  gravity: number;
}

function build(seed: number, origins: Origin[]) {
  const r = rng(seed);
  const segs: Seg[] = [];
  const dots: Array<[number, number, number]> = [];
  origins.forEach((o, i) => grow(segs, dots, r, o.x, o.y, o.angle, o.len, o.width, o.depth, o.gravity, i * 0.12));
  return { segs, dots };
}

const DEG = Math.PI / 180;

const RootsBackdrop: React.FC<{ variant: 'mobile' | 'desktop'; className?: string }> = ({ variant, className }) => {
  const { segs, dots, vb } = useMemo(() => {
    if (variant === 'mobile') {
      // Depuis le pied de l'arbre du logo (en haut, au centre) vers le bas
      const ox = 200;
      const oy = 150;
      // Éventail vers le bas, de 20° à 160°
      const fan = [160, 132, 104, 76, 48, 20];
      const origins: Origin[] = fan.map((deg, i) => ({
        x: ox + (i - 2.5) * 3,
        y: oy,
        angle: deg * DEG,
        len: 62 - Math.abs(deg - 90) * 0.12,
        width: 5.2 - Math.abs(deg - 90) * 0.02,
        depth: 7,
        gravity: 90 * DEG,
      }));
      return { ...build(7, origins), vb: '0 0 400 900' };
    }
    // Grand écran : racines qui sortent du panneau forêt (bord gauche)
    const ys = [40, 170, 330, 520, 700, 880];
    const origins: Origin[] = ys.map((y, i) => ({
      x: -6,
      y,
      angle: (-6 + (i % 3) * 14) * DEG,
      len: 150 - (i % 2) * 30,
      width: 7 - (i % 3) * 1.2,
      depth: 7,
      gravity: (6 + (i % 4) * 9) * DEG,
    }));
    return { ...build(23, origins), vb: '0 0 900 1000' };
  }, [variant]);

  return (
    <svg
      aria-hidden
      viewBox={vb}
      preserveAspectRatio={variant === 'mobile' ? 'xMidYMin slice' : 'xMinYMid slice'}
      className={className}
    >
      <defs>
        <linearGradient id={`root-${variant}`} x1="0" y1="0" x2={variant === 'mobile' ? '0' : '1'} y2={variant === 'mobile' ? '1' : '0'}>
          <stop offset="0" stopColor="#1E5C48" stopOpacity="0.42" />
          <stop offset="0.55" stopColor="#3F8F66" stopOpacity="0.22" />
          <stop offset="1" stopColor="#9CC8AE" stopOpacity="0.08" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#root-${variant})`} strokeLinecap="round">
        {segs.map((s, i) => (
          <path
            key={i}
            d={s.d}
            strokeWidth={s.w}
            pathLength={1}
            className="root-draw"
            style={{ animationDelay: `${(s.delay * 1.2).toFixed(2)}s` }}
          />
        ))}
      </g>
      <g fill="#3F8F66" fillOpacity="0.18">
        {dots.map(([x, y, rr], i) => (
          <circle key={i} cx={x} cy={y} r={rr} className="root-dot" />
        ))}
      </g>
    </svg>
  );
};

export default RootsBackdrop;
