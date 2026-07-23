/* FaceMetric — pure 2-D geometry helpers (Node-testable). */
(function (root) {
  'use strict';

  const G = {
    dist: function (a, b) { return Math.hypot(b.x - a.x, b.y - a.y); },
    mid: function (a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; },
    sub: function (a, b) { return { x: a.x - b.x, y: a.y - b.y }; },
    deg: function (rad) { return rad * 180 / Math.PI; },
    rad: function (deg) { return deg * Math.PI / 180; },

    /* Interior angle A-B-C at vertex B, degrees [0,180]. */
    angleAt: function (A, B, C) {
      const v1 = G.sub(A, B), v2 = G.sub(C, B);
      const d = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
      return G.deg(Math.acos(Math.min(1, Math.max(-1, d))));
    },

    /* Acute angle between line AB and line CD, degrees [0,90]. */
    lineAngle: function (A, B, C, D) {
      const a1 = Math.atan2(B.y - A.y, B.x - A.x);
      const a2 = Math.atan2(D.y - C.y, D.x - C.x);
      let d = Math.abs(G.deg(a1 - a2)) % 180;
      return d > 90 ? 180 - d : d;
    },

    /* Signed perpendicular distance of P from the infinite line A->B.
     * Sign: positive when P lies to the LEFT of the direction A->B. */
    signedDistToLine: function (P, A, B) {
      const dx = B.x - A.x, dy = B.y - A.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) return 0;
      return ((B.x - A.x) * (A.y - P.y) - (A.x - P.x) * (B.y - A.y)) / len;
    },

    distToLine: function (P, A, B) { return Math.abs(G.signedDistToLine(P, A, B)); },

    /* Rotate point about origin by theta radians (y-down image coords). */
    rotate: function (p, theta, origin) {
      const o = origin || { x: 0, y: 0 };
      const c = Math.cos(theta), s = Math.sin(theta);
      const x = p.x - o.x, y = p.y - o.y;
      return { x: o.x + x * c - y * s, y: o.y + x * s + y * c };
    },

    /* Roll angle (radians) of the line a->b vs horizontal. */
    rollOf: function (a, b) { return Math.atan2(b.y - a.y, b.x - a.x); },

    /* Rotate a whole {id:{x,y}} map so line a->b becomes horizontal.
     * Returns {points, rollDeg}. */
    rollCorrect: function (points, aId, bId) {
      const a = points[aId], b = points[bId];
      if (!a || !b) return { points: points, rollDeg: 0 };
      const roll = G.rollOf(a, b);
      const origin = G.mid(a, b);
      const out = {};
      for (const id in points) out[id] = G.rotate(points[id], -roll, origin);
      return { points: out, rollDeg: G.deg(roll) };
    },

    /* Least-squares similarity transform (scale+rotation+translation) mapping
     * template points -> image points. src/dst: arrays of {x,y}. Returns
     * {a,b,tx,ty} for x' = a*x - b*y + tx ; y' = b*x + a*y + ty, or null. */
    fitSimilarity: function (src, dst) {
      const n = src.length;
      if (n < 2) return null;
      let sx = 0, sy = 0, dx = 0, dy = 0;
      for (let i = 0; i < n; i++) { sx += src[i].x; sy += src[i].y; dx += dst[i].x; dy += dst[i].y; }
      sx /= n; sy /= n; dx /= n; dy /= n;
      let a = 0, b = 0, denom = 0;
      for (let i = 0; i < n; i++) {
        const ux = src[i].x - sx, uy = src[i].y - sy;
        const vx = dst[i].x - dx, vy = dst[i].y - dy;
        a += ux * vx + uy * vy;
        b += ux * vy - uy * vx;
        denom += ux * ux + uy * uy;
      }
      if (denom === 0) return null;
      a /= denom; b /= denom;
      return { a: a, b: b, tx: dx - (a * sx - b * sy), ty: dy - (b * sx + a * sy) };
    },

    applySimilarity: function (t, p) {
      return { x: t.a * p.x - t.b * p.y + t.tx, y: t.b * p.x + t.a * p.y + t.ty };
    },

    round: function (v, dp) { const f = Math.pow(10, dp == null ? 2 : dp); return Math.round(v * f) / f; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = G;
  else root.FM_GEOM = G;
})(typeof window !== 'undefined' ? window : globalThis);
