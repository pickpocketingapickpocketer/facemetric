/* FaceMetric — high-precision landmark editor.
 * Canvas workspace with zoom/pan, draggable sub-pixel points, magnifier,
 * crosshair, keyboard nudging, undo/redo, per-point confirmation states.
 * All coordinates are stored in ORIGINAL image pixels (floats).
 */
(function (root) {
  'use strict';

  const COLORS = { L: '#38bdf8', R: '#fb923c', M: '#facc15', selected: '#ffffff', current: '#4ade80' };

  const LINE_SETS = {
    front: [
      ['f_endo_L', 'f_lidtop_L', 'f_exo_L', 'f_lidbot_L', 'f_endo_L'],
      ['f_endo_R', 'f_lidtop_R', 'f_exo_R', 'f_lidbot_R', 'f_endo_R'],
      ['f_zygion_L', 'f_gonion_L', 'f_menton', 'f_gonion_R', 'f_zygion_R'],
      ['f_cheilion_L', 'f_ls', 'f_cheilion_R', 'f_li', 'f_cheilion_L'],
      ['f_trichion', 'f_glabella', 'f_nasion', 'f_subnasale'],
      ['f_alare_L', 'f_subnasale', 'f_alare_R']
    ],
    profile: [
      ['p_trichion', 'p_glabella', 'p_nasion', 'p_pronasale', 'p_columella', 'p_subnasale', 'p_ls', 'p_li', 'p_sublabiale', 'p_pogonion', 'p_menton'],
      ['p_menton', 'p_gonion', 'p_tragion'],
      ['p_menton', 'p_cervical', 'p_neck']
    ]
  };

  function PointEditor(opts) {
    this.canvas = opts.canvas;
    this.magCanvas = opts.magCanvas || null;
    this.ctx = this.canvas.getContext('2d');
    this.photoType = opts.photoType;
    this.img = null; this.imgW = 0; this.imgH = 0;
    this.points = opts.points;          // live reference {id:{x,y,conf,source,confirmed}}
    this.defs = opts.defs;              // landmark definition array
    this.defsById = {};
    opts.defs.forEach((d) => { this.defsById[d.id] = d; });
    this.onChange = opts.onChange || function () {};
    this.onPlace = opts.onPlace || function () {};
    this.onSelect = opts.onSelect || function () {};

    this.view = { scale: 1, tx: 0, ty: 0 };
    this.showLabels = false;
    this.showLines = true;
    this.showPoints = true;
    this.placeMode = false;             // guided: next click places currentId
    this.currentId = null;              // guided target
    this.selectedId = null;
    this.ghost = null;                  // predicted position {x,y}
    this.undoStack = []; this.redoStack = [];
    this.cursorImg = null;              // image-space cursor pos for crosshair/magnifier
    this._drag = null;
    this._bind();
  }

  PointEditor.prototype = {
    setImage: function (img) {
      // Accepts an <img> or a <canvas>: once a photo has been straightened and
      // cropped, the working image is a canvas, which has width/height but no
      // naturalWidth. Reading only naturalWidth left the scale undefined and
      // the photo drawn at a junk size in the corner of the editor.
      this.img = img;
      this.imgW = img.naturalWidth || img.width;
      this.imgH = img.naturalHeight || img.height;
      this.fit();
    },
    resize: function () {
      const r = this.canvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.max(50, Math.round(r.width * dpr));
      this.canvas.height = Math.max(50, Math.round(r.height * dpr));
      this.canvas.style.width = r.width + 'px';
      this.canvas.style.height = r.height + 'px';
      this.dpr = dpr;
      this.draw();
    },
    fit: function () {
      this.resize();
      const cw = this.canvas.width, ch = this.canvas.height;
      if (!this.img) return;
      const s = Math.min(cw / this.imgW, ch / this.imgH) * 0.97;
      this.view.scale = s;
      this.view.tx = (cw - this.imgW * s) / 2;
      this.view.ty = (ch - this.imgH * s) / 2;
      this.draw();
    },
    i2s: function (p) { return { x: p.x * this.view.scale + this.view.tx, y: p.y * this.view.scale + this.view.ty }; },
    s2i: function (p) { return { x: (p.x - this.view.tx) / this.view.scale, y: (p.y - this.view.ty) / this.view.scale }; },
    _evtPos: function (e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * this.dpr, y: (e.clientY - r.top) * this.dpr };
    },

    zoomBy: function (f, center) {
      const c = center || { x: this.canvas.width / 2, y: this.canvas.height / 2 };
      const before = this.s2i(c);
      this.view.scale = Math.min(40, Math.max(0.05, this.view.scale * f));
      const after = this.i2s(before);
      this.view.tx += c.x - after.x; this.view.ty += c.y - after.y;
      this.draw();
    },
    zoomTo: function (id, scaleMul) {
      const p = this.points[id];
      if (!p) return;
      // Target scale: eye-level detail ≈ image ~1/6 of view
      const target = Math.min(14, Math.max(1.5, (this.canvas.width / this.imgW) * (scaleMul || 5)));
      this.view.scale = target;
      this.view.tx = this.canvas.width / 2 - p.x * target;
      this.view.ty = this.canvas.height / 2 - p.y * target;
      this.draw();
    },
    centerRegion: function (tplPoint, scaleMul) {
      // Center on a template-predicted region even with no point placed yet.
      const target = Math.min(10, Math.max(1.0, (this.canvas.width / this.imgW) * (scaleMul || 2.2)));
      this.view.scale = target;
      this.view.tx = this.canvas.width / 2 - tplPoint.x * target;
      this.view.ty = this.canvas.height / 2 - tplPoint.y * target;
      this.draw();
    },

    /* ---------- mutations (all go through here for undo support) ---------- */
    applyMove: function (id, to, conf, source, silent) {
      const prev = this.points[id] ? { x: this.points[id].x, y: this.points[id].y } : null;
      this.undoStack.push({ id: id, from: prev, to: { x: to.x, y: to.y } });
      this.redoStack.length = 0;
      this.points[id] = {
        x: to.x, y: to.y,
        conf: conf != null ? conf : 0.95,
        source: source || 'manual',
        confirmed: this.points[id] ? this.points[id].confirmed : false
      };
      if (!silent) { this.draw(); this.onChange(id); }
    },
    deletePoint: function (id) {
      const d = this.defsById[id];
      if (!this.points[id] || (d && d.required)) return false;
      this.undoStack.push({ id: id, from: { x: this.points[id].x, y: this.points[id].y }, to: null });
      this.redoStack.length = 0;
      delete this.points[id];
      if (this.selectedId === id) this.selectedId = null;
      this.draw(); this.onChange(id);
      return true;
    },
    undo: function () {
      const op = this.undoStack.pop();
      if (!op) return;
      this.redoStack.push(op);
      if (op.from) this.points[op.id] = Object.assign({}, this.points[op.id] || { conf: 0.95, source: 'manual', confirmed: false }, { x: op.from.x, y: op.from.y });
      else delete this.points[op.id];
      this.draw(); this.onChange(op.id);
    },
    redo: function () {
      const op = this.redoStack.pop();
      if (!op) return;
      this.undoStack.push(op);
      if (op.to) this.points[op.id] = Object.assign({}, this.points[op.id] || { conf: 0.95, source: 'manual', confirmed: false }, { x: op.to.x, y: op.to.y });
      else delete this.points[op.id];
      this.draw(); this.onChange(op.id);
    },
    nudge: function (id, dx, dy) {
      const p = this.points[id];
      if (!p) return;
      this.applyMove(id, { x: p.x + dx, y: p.y + dy }, Math.max(p.conf, 0.95), 'manual');
      this.points[id].confirmed = p.confirmed;
      this.drawMagnifierAt(this.points[id]);
    },

    hitTest: function (sp) {
      let best = null, bestD = 14 * this.dpr;
      for (const id in this.points) {
        const s = this.i2s(this.points[id]);
        const d = Math.hypot(s.x - sp.x, s.y - sp.y);
        if (d < bestD) { bestD = d; best = id; }
      }
      return best;
    },

    /* ------------------------------ events ------------------------------ */
    _bind: function () {
      const self = this;
      const cv = this.canvas;
      cv.tabIndex = 0;

      cv.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        cv.focus();
        const sp = self._evtPos(e);
        const hit = self.hitTest(sp);
        if (self.placeMode && self.currentId && (!hit || hit !== self.currentId)) {
          const ip = self.s2i(sp);
          if (ip.x >= 0 && ip.y >= 0 && ip.x <= self.imgW && ip.y <= self.imgH) {
            self.applyMove(self.currentId, ip, 0.95, 'manual');
            self.selectedId = self.currentId;
            self.onSelect(self.selectedId);
            self.drawMagnifierAt(ip);
            self.onPlace(self.currentId);
          }
          return;
        }
        if (hit) {
          self.selectedId = hit; self.onSelect(hit);
          const p = self.points[hit];
          self._drag = { id: hit, start: sp, orig: { x: p.x, y: p.y }, moved: false };
          cv.setPointerCapture(e.pointerId);
        } else {
          self._drag = { pan: true, start: sp, tx: self.view.tx, ty: self.view.ty };
          cv.setPointerCapture(e.pointerId);
        }
        self.draw();
      });

      cv.addEventListener('pointermove', function (e) {
        const sp = self._evtPos(e);
        self.cursorImg = self.s2i(sp);
        if (self._drag && self._drag.pan) {
          self.view.tx = self._drag.tx + (sp.x - self._drag.start.x);
          self.view.ty = self._drag.ty + (sp.y - self._drag.start.y);
          self.draw();
        } else if (self._drag) {
          const d = self._drag;
          d.moved = true;
          const ip = self.s2i(sp);
          const p = self.points[d.id];
          p.x = Math.min(self.imgW, Math.max(0, ip.x));
          p.y = Math.min(self.imgH, Math.max(0, ip.y));
          self.draw();
          self.drawMagnifierAt(p);
        } else {
          self.drawMagnifierAt(self.cursorImg);
          if (self.placeMode) self.draw(); // live crosshair
        }
      });

      function finishPointer() {
        const d = self._drag;
        self._drag = null;
        if (d && !d.pan && d.moved) {
          const p = self.points[d.id];
          // registered as one undoable move from original position
          self.undoStack.push({ id: d.id, from: d.orig, to: { x: p.x, y: p.y } });
          self.redoStack.length = 0;
          p.conf = Math.max(p.conf || 0, 0.95);
          p.source = 'manual';
          self.onChange(d.id);
        }
        self.draw();
      }
      cv.addEventListener('pointerup', finishPointer);
      cv.addEventListener('pointercancel', finishPointer);

      cv.addEventListener('wheel', function (e) {
        e.preventDefault();
        self.zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, self._evtPos(e));
      }, { passive: false });

      cv.addEventListener('keydown', function (e) {
        const id = self.selectedId;
        const stepMap = { base: 1, fine: 0.2, coarse: 5 };
        const step = (e.shiftKey ? stepMap.fine : (e.ctrlKey ? stepMap.coarse : stepMap.base));
        const k = e.key;
        if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
          if (!id) return;
          e.preventDefault();
          self.nudge(id, k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0,
            k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
        } else if ((k === 'z' || k === 'Z') && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); self.undo(); }
        else if (((k === 'z' || k === 'Z') && (e.ctrlKey || e.metaKey) && e.shiftKey) || ((k === 'y' || k === 'Y') && e.ctrlKey)) { e.preventDefault(); self.redo(); }
        else if (k === 'Delete' || k === 'Backspace') { if (id) { e.preventDefault(); self.deletePoint(id); } }
      });

      window.addEventListener('resize', function () { self.resize(); });
    },

    /* ------------------------------ drawing ----------------------------- */
    colorOf: function (id) {
      const d = this.defsById[id];
      return COLORS[d && d.side ? d.side : 'M'];
    },

    draw: function () {
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0b0f14';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      if (!this.img) return;
      ctx.setTransform(this.view.scale, 0, 0, this.view.scale, this.view.tx, this.view.ty);
      ctx.imageSmoothingEnabled = this.view.scale < 3;
      ctx.drawImage(this.img, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      if (this.showLines) this._drawLines(ctx);
      if (this.showPoints) this._drawPoints(ctx);
      if (this.ghost && this.placeMode) this._drawGhost(ctx);
      if (this.placeMode && this.cursorImg) this._drawCrosshair(ctx);
    },

    _drawLines: function (ctx) {
      ctx.lineWidth = 1.2 * this.dpr;
      ctx.strokeStyle = 'rgba(148,208,255,0.45)';
      const sets = LINE_SETS[this.photoType] || [];
      for (const chain of sets) {
        let started = false;
        ctx.beginPath();
        for (const id of chain) {
          const p = this.points[id];
          if (!p) { started = false; continue; }
          const s = this.i2s(p);
          if (!started) { ctx.moveTo(s.x, s.y); started = true; }
          else ctx.lineTo(s.x, s.y);
        }
        ctx.stroke();
      }
    },

    _drawPoints: function (ctx) {
      const dpr = this.dpr;
      for (const id in this.points) {
        const p = this.points[id];
        const s = this.i2s(p);
        const col = this.colorOf(id);
        const r = (id === this.currentId ? 7 : 5) * dpr;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        if (p.confirmed) { ctx.fillStyle = col; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1; }
        else { ctx.setLineDash([3 * dpr, 3 * dpr]); ctx.strokeStyle = col; ctx.lineWidth = 2 * dpr; ctx.stroke(); ctx.setLineDash([]); }
        // center dot for sub-pixel reading
        ctx.beginPath(); ctx.arc(s.x, s.y, 1.2 * dpr, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();

        if (id === this.selectedId) {
          ctx.beginPath(); ctx.arc(s.x, s.y, r + 4 * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = COLORS.selected; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
        }
        if (id === this.currentId) {
          ctx.beginPath(); ctx.arc(s.x, s.y, r + 7 * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = COLORS.current; ctx.lineWidth = 2 * dpr; ctx.stroke();
        }
        if (this.showLabels) {
          const d = this.defsById[id];
          ctx.font = (11 * dpr) + 'px system-ui, sans-serif';
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fillText(d ? d.name : id, s.x + 8 * dpr, s.y - 6 * dpr);
        }
      }
    },

    _drawGhost: function (ctx) {
      const s = this.i2s(this.ghost);
      const dpr = this.dpr;
      ctx.beginPath(); ctx.arc(s.x, s.y, 14 * dpr, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(74,222,128,0.6)'; ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.lineWidth = 1.5 * dpr; ctx.stroke(); ctx.setLineDash([]);
      ctx.font = (10 * dpr) + 'px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(74,222,128,0.8)';
      ctx.fillText('likely here', s.x + 16 * dpr, s.y + 3 * dpr);
    },

    _drawCrosshair: function (ctx) {
      const s = this.i2s(this.cursorImg);
      const dpr = this.dpr;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.moveTo(s.x - 18 * dpr, s.y); ctx.lineTo(s.x - 4 * dpr, s.y);
      ctx.moveTo(s.x + 4 * dpr, s.y); ctx.lineTo(s.x + 18 * dpr, s.y);
      ctx.moveTo(s.x, s.y - 18 * dpr); ctx.lineTo(s.x, s.y - 4 * dpr);
      ctx.moveTo(s.x, s.y + 4 * dpr); ctx.lineTo(s.x, s.y + 18 * dpr);
      ctx.stroke();
    },

    drawMagnifierAt: function (ip) {
      if (!this.magCanvas || !this.img || !ip) return;
      const mc = this.magCanvas, mctx = mc.getContext('2d');
      const zoom = 6;
      const srcW = mc.width / zoom, srcH = mc.height / zoom;
      mctx.imageSmoothingEnabled = false;
      mctx.fillStyle = '#000';
      mctx.fillRect(0, 0, mc.width, mc.height);
      mctx.drawImage(this.img, ip.x - srcW / 2, ip.y - srcH / 2, srcW, srcH, 0, 0, mc.width, mc.height);
      // points inside magnifier
      for (const id in this.points) {
        const p = this.points[id];
        const dx = (p.x - (ip.x - srcW / 2)) * zoom, dy = (p.y - (ip.y - srcH / 2)) * zoom;
        if (dx < 0 || dy < 0 || dx > mc.width || dy > mc.height) continue;
        mctx.beginPath(); mctx.arc(dx, dy, 4, 0, Math.PI * 2);
        mctx.strokeStyle = this.colorOf(id); mctx.lineWidth = 2; mctx.stroke();
      }
      // crosshair
      mctx.strokeStyle = 'rgba(255,80,80,0.9)';
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.moveTo(mc.width / 2, 0); mctx.lineTo(mc.width / 2, mc.height);
      mctx.moveTo(0, mc.height / 2); mctx.lineTo(mc.width, mc.height / 2);
      mctx.stroke();
    }
  };

  root.FM_EDITOR = { PointEditor: PointEditor, LINE_SETS: LINE_SETS, COLORS: COLORS };
})(window);
