// src/core/liquid-glass.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v) | 0;
var smoothstep = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
var _uid = 0;
var nextId = () => `lq-${Date.now().toString(36)}-${_uid++}`;
function sdfRoundRect(px, py, hw, hh, r) {
  const qx = Math.abs(px) - (hw - r);
  const qy = Math.abs(py) - (hh - r);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}
function generateDisplacementMap(o) {
  const {
    width,
    height,
    radius = 0,
    depth = 12,
    dpr = 2,
    specular = 0,
    specularAngle = 135,
    inset = 0
  } = o;
  const w = Math.max(1, Math.round(width * dpr));
  const h = Math.max(1, Math.round(height * dpr));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const ins = Math.max(0, inset * dpr);
  const cx = w / 2;
  const cy = h / 2;
  const hw = cx - ins;
  const hh = cy - ins;
  const r = Math.min(Math.max(0, radius * dpr), Math.min(hw, hh));
  const rim = Math.max(1, depth * dpr);
  const la = specularAngle * Math.PI / 180;
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      const sdf = sdfRoundRect(px, py, hw, hh, r);
      if (sdf >= 0) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }
      let gx = sdfRoundRect(px + 1, py, hw, hh, r) - sdfRoundRect(px - 1, py, hw, hh, r);
      let gy = sdfRoundRect(px, py + 1, hw, hh, r) - sdfRoundRect(px, py - 1, hw, hh, r);
      const glen = Math.hypot(gx, gy) || 1;
      gx /= glen;
      gy /= glen;
      const mag = 1 - smoothstep(-sdf / rim);
      const dx = gx * mag;
      const dy = gy * mag;
      data[idx] = clampByte((0.5 + 0.5 * dx) * 255);
      data[idx + 1] = clampByte((0.5 + 0.5 * dy) * 255);
      let b = 128;
      if (specular > 0) {
        const facing = Math.max(0, gx * lx + gy * ly);
        const s = specular * mag * facing ** 2;
        b = clampByte(128 + 127 * Math.min(1, s));
      }
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
var _defs = null;
function getDefs() {
  if (_defs?.isConnected) return _defs;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
  const defs = document.createElementNS(SVG_NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);
  _defs = defs;
  return defs;
}
function svgEl(name, attrs) {
  const n = document.createElementNS(SVG_NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}
function buildGlassFilter(o) {
  const { id, mapUrl, scale, blur = 0, chroma = 0, specular = 0, lens } = o;
  const filter = svgEl("filter", {
    id,
    filterUnits: "objectBoundingBox",
    primitiveUnits: "userSpaceOnUse",
    "color-interpolation-filters": "sRGB",
    x: "-30%",
    y: "-30%",
    width: "160%",
    height: "160%"
  });
  if (lens) {
    filter.appendChild(
      svgEl("feFlood", {
        "flood-color": "rgb(128,128,128)",
        "flood-opacity": "1",
        result: "lqfield"
      })
    );
    filter.appendChild(
      svgEl("feImage", {
        href: mapUrl,
        preserveAspectRatio: "none",
        x: String(lens.x),
        y: String(lens.y),
        width: String(lens.width),
        height: String(lens.height),
        result: "lqbump"
      })
    );
    const merge = svgEl("feMerge", { result: "map" });
    merge.appendChild(svgEl("feMergeNode", { in: "lqfield" }));
    merge.appendChild(svgEl("feMergeNode", { in: "lqbump" }));
    filter.appendChild(merge);
  } else {
    filter.appendChild(
      svgEl("feImage", {
        href: mapUrl,
        preserveAspectRatio: "none",
        x: "0",
        y: "0",
        width: "100%",
        height: "100%",
        result: "map"
      })
    );
  }
  let source = "SourceGraphic";
  if (blur > 0) {
    filter.appendChild(
      svgEl("feGaussianBlur", {
        in: "SourceGraphic",
        stdDeviation: String(blur),
        result: "blurred"
      })
    );
    source = "blurred";
  }
  if (chroma > 0) {
    const passes = [
      [
        "R",
        scale * (1 + 0.18 * chroma),
        "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
        "dispR"
      ],
      [
        "G",
        scale * (1 + 0.09 * chroma),
        "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
        "dispG"
      ],
      ["B", scale, "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0", "dispB"]
    ];
    for (const [, s, mtx, result] of passes) {
      filter.appendChild(
        svgEl("feDisplacementMap", {
          in: source,
          in2: "map",
          scale: String(s),
          xChannelSelector: "R",
          yChannelSelector: "G"
        })
      );
      filter.appendChild(
        svgEl("feColorMatrix", { type: "matrix", values: mtx, result })
      );
    }
    filter.appendChild(
      svgEl("feComposite", {
        in: "dispR",
        in2: "dispG",
        operator: "arithmetic",
        k1: "0",
        k2: "1",
        k3: "1",
        k4: "0"
      })
    );
    filter.appendChild(
      svgEl("feComposite", {
        in2: "dispB",
        operator: "arithmetic",
        k1: "0",
        k2: "1",
        k3: "1",
        k4: "0",
        result: "lens"
      })
    );
  } else {
    filter.appendChild(
      svgEl("feDisplacementMap", {
        in: source,
        in2: "map",
        scale: String(scale),
        xChannelSelector: "R",
        yChannelSelector: "G",
        result: "lens"
      })
    );
  }
  if (specular > 0) {
    filter.appendChild(
      svgEl("feColorMatrix", {
        in: "map",
        type: "matrix",
        values: `0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 ${ -128 / 255}`,
        result: "spec"
      })
    );
    filter.appendChild(
      svgEl("feComposite", {
        in: "spec",
        in2: "lens",
        operator: "arithmetic",
        k1: "0",
        k2: String(specular),
        k3: "1",
        k4: "0"
      })
    );
  }
  return filter;
}
function moveFilterLens(filter, x, y) {
  const bump = filter.querySelector('feImage[result="lqbump"]');
  if (!bump) return;
  bump.setAttribute("x", String(x));
  bump.setAttribute("y", String(y));
}
var _all = /* @__PURE__ */ new Set();
var _live = /* @__PURE__ */ new Set();
var _raf = 0;
function tickLive() {
  for (const c of _live) c._reposition();
  _raf = _live.size ? requestAnimationFrame(tickLive) : 0;
}
function startLive() {
  if (!_raf && _live.size) _raf = requestAnimationFrame(tickLive);
}
var _scrollBound = false;
function repositionAll() {
  for (const c of _all) c._reposition();
}
function bindScroll() {
  if (_scrollBound || typeof window === "undefined") return;
  window.addEventListener("scroll", repositionAll, {
    passive: true,
    capture: true
  });
  window.addEventListener("resize", repositionAll);
  _scrollBound = true;
}
var DEFAULTS = {
  radius: 16,
  depth: 14,
  scale: 90,
  blur: 0.6,
  chroma: 0.4,
  specular: 0,
  specularAngle: 135,
  dpr: 2,
  tint: "rgba(255,255,255,0.06)",
  rimLight: 0.6,
  shadow: "0 8px 30px rgba(0,0,0,0.25)",
  backdrop: null,
  alignTo: null
};
function resolveBackdrop(backdrop) {
  if (backdrop) return backdrop;
  const root = getComputedStyle(document.documentElement);
  const v = root.getPropertyValue("--lq-backdrop").trim();
  if (v) return v;
  const body = getComputedStyle(document.body);
  if (body.backgroundImage && body.backgroundImage !== "none") {
    return `${body.backgroundColor} ${body.backgroundImage}`;
  }
  return body.backgroundColor || "transparent";
}
function createGlassController(host, layers, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const { refraction, backdrop, sheen } = layers;
  let filterEl = null;
  let lastW = 0;
  let lastH = 0;
  let lastLeft = Number.NaN;
  let lastTop = Number.NaN;
  let lastBW = Number.NaN;
  let lastBH = Number.NaN;
  let cachedMapUrl = null;
  let mapSig = "";
  const rebuildSig = () => [
    opts.radius,
    opts.depth,
    opts.scale,
    opts.blur,
    opts.chroma,
    opts.specular,
    opts.specularAngle,
    opts.dpr
  ].join("|");
  function radiusPx(w, h) {
    const r = opts.radius;
    if (typeof r === "string" && r.endsWith("%")) {
      return Number.parseFloat(r) / 100 * Math.min(w, h);
    }
    return Math.min(r, Math.min(w, h) / 2);
  }
  function applyStatic() {
    if (getComputedStyle(host).position === "static")
      host.style.position = "relative";
    host.style.overflow = "hidden";
    host.style.isolation = "isolate";
    host.style.background = opts.tint;
    host.style.boxShadow = opts.shadow;
    backdrop.style.position = "absolute";
    backdrop.style.pointerEvents = "none";
    if (!opts.alignTo) {
      const bg = resolveBackdrop(opts.backdrop);
      if (opts.backdrop) {
        backdrop.style.backgroundImage = "";
        backdrop.style.background = bg;
      } else {
        backdrop.style.background = "";
        backdrop.style.backgroundImage = bg;
        backdrop.style.backgroundRepeat = "no-repeat";
      }
    }
    if (sheen) {
      const k = opts.rimLight;
      sheen.style.boxShadow = [
        `inset 0 1px 1.5px rgba(255,255,255,${0.9 * k})`,
        `inset 1px 0 1px rgba(255,255,255,${0.35 * k})`,
        `inset -1px 0 1px rgba(255,255,255,${0.35 * k})`,
        `inset 0 -1.5px 2px rgba(0,0,0,${0.25 * k})`,
        `inset 0 0 0 1px rgba(255,255,255,${0.25 * k})`
      ].join(", ");
      sheen.style.background = `linear-gradient(${opts.specularAngle + 90}deg, rgba(255,255,255,${0.18 * k}) 0%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 64%, rgba(255,255,255,${0.08 * k}) 100%)`;
    }
  }
  function syncRadius(w, h) {
    const rad = radiusPx(w, h);
    host.style.borderRadius = `${rad}px`;
    if (sheen) sheen.style.borderRadius = `${rad}px`;
    return rad;
  }
  function regenerate() {
    const rect = host.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w < 2 || h < 2) return;
    const rad = syncRadius(w, h);
    const sig = `${w}x${h}|${rad}|${opts.depth}|${opts.specular}|${opts.specularAngle}|${opts.dpr}`;
    if (sig !== mapSig || !cachedMapUrl) {
      const mapUrl = generateDisplacementMap({
        width: w,
        height: h,
        radius: rad,
        depth: opts.depth,
        dpr: opts.dpr,
        specular: opts.specular,
        specularAngle: opts.specularAngle
      });
      if (!mapUrl) return;
      cachedMapUrl = mapUrl;
      mapSig = sig;
    }
    const id = nextId();
    const newFilter = buildGlassFilter({
      id,
      mapUrl: cachedMapUrl,
      scale: opts.scale,
      blur: opts.blur,
      chroma: opts.chroma,
      specular: opts.specular
    });
    getDefs().appendChild(newFilter);
    refraction.style.filter = `url(#${id})`;
    refraction.style.setProperty("-webkit-filter", `url(#${id})`);
    if (filterEl) filterEl.remove();
    filterEl = newFilter;
    lastW = w;
    lastH = h;
    _reposition(true);
  }
  function _reposition(force) {
    const rect = host.getBoundingClientRect();
    if (opts.alignTo) {
      const ref = typeof opts.alignTo === "function" ? opts.alignTo() : opts.alignTo;
      const a = ref && "getBoundingClientRect" in ref ? ref.getBoundingClientRect() : ref;
      if (!a) return;
      const left = a.left - rect.left;
      const top = a.top - rect.top;
      if (!force && left === lastLeft && top === lastTop && a.width === lastBW && a.height === lastBH)
        return;
      lastLeft = left;
      lastTop = top;
      lastBW = a.width;
      lastBH = a.height;
      backdrop.style.width = `${a.width}px`;
      backdrop.style.height = `${a.height}px`;
      backdrop.style.transform = `translate(${left}px, ${top}px)`;
      return;
    }
    const mx = Math.ceil(0.4 * rect.width + opts.scale);
    const my = Math.ceil(0.4 * rect.height + opts.scale);
    const width = rect.width + 2 * mx;
    const height = rect.height + 2 * my;
    if (!opts.backdrop) {
      backdrop.style.backgroundSize = `${window.innerWidth}px ${window.innerHeight}px`;
      backdrop.style.backgroundPosition = `${mx - rect.left}px ${my - rect.top}px`;
    }
    if (force || width !== lastBW || height !== lastBH) {
      lastBW = width;
      lastBH = height;
      lastLeft = -mx;
      lastTop = -my;
      backdrop.style.width = `${width}px`;
      backdrop.style.height = `${height}px`;
      backdrop.style.transform = `translate(${-mx}px, ${-my}px)`;
    }
  }
  applyStatic();
  regenerate();
  const ro = new ResizeObserver(() => {
    const rect = host.getBoundingClientRect();
    if (Math.abs(rect.width - lastW) > 0.5 || Math.abs(rect.height - lastH) > 0.5)
      regenerate();
  });
  ro.observe(host);
  function syncLive() {
    if (opts.alignTo) {
      if (!_live.has(ctrl)) {
        _live.add(ctrl);
        startLive();
      }
    } else {
      _live.delete(ctrl);
    }
  }
  const ctrl = {
    _reposition,
    update(patch) {
      const prevSig = rebuildSig();
      Object.assign(opts, patch);
      applyStatic();
      if (rebuildSig() !== prevSig) regenerate();
      syncLive();
      _reposition();
    },
    refresh: regenerate,
    destroy() {
      _all.delete(ctrl);
      _live.delete(ctrl);
      if (!_live.size && _raf) {
        cancelAnimationFrame(_raf);
        _raf = 0;
      }
      ro.disconnect();
      if (filterEl) filterEl.remove();
      refraction.style.filter = "";
    }
  };
  _all.add(ctrl);
  bindScroll();
  syncLive();
  return ctrl;
}
function applyGlass(host, options = {}) {
  const originalStyle = {
    position: host.style.position,
    overflow: host.style.overflow,
    isolation: host.style.isolation,
    background: host.style.background,
    boxShadow: host.style.boxShadow,
    borderRadius: host.style.borderRadius
  };
  const shouldRestorePosition = getComputedStyle(host).position === "static";
  const content = document.createElement("div");
  content.className = "lq-content";
  while (host.firstChild) content.appendChild(host.firstChild);
  const refraction = document.createElement("div");
  refraction.className = "lq-refraction";
  const backdrop = document.createElement("div");
  backdrop.className = "lq-backdrop";
  refraction.appendChild(backdrop);
  const sheen = document.createElement("div");
  sheen.className = "lq-sheen";
  host.classList.add("lq");
  host.appendChild(refraction);
  host.appendChild(sheen);
  host.appendChild(content);
  const ctrl = createGlassController(
    host,
    { refraction, backdrop, sheen },
    options
  );
  return {
    update: (patch) => ctrl.update(patch),
    refresh: () => ctrl.refresh(),
    _reposition: (force) => ctrl._reposition(force),
    destroy() {
      ctrl.destroy();
      while (content.firstChild) host.appendChild(content.firstChild);
      refraction.remove();
      sheen.remove();
      content.remove();
      host.classList.remove("lq");
      if (shouldRestorePosition) host.style.position = originalStyle.position;
      host.style.overflow = originalStyle.overflow;
      host.style.isolation = originalStyle.isolation;
      host.style.background = originalStyle.background;
      host.style.boxShadow = originalStyle.boxShadow;
      host.style.borderRadius = originalStyle.borderRadius;
    }
  };
}

export {applyGlass};
