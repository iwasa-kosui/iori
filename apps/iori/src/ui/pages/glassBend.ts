// ガラスの縁の屈折。Once UI の liquidGlass から移植した (MIT, Copyright (c) 2024-2026 Dopler)

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAP_MAX_SIDE = 256;

const svgElement = (name: string, attributes: Readonly<Record<string, string | number>>): SVGElement => {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
};

const bezelWidth = (width: number, height: number, radius: number): number => {
  const side = Math.min(width, height);
  return Math.max(4, Math.min(side * 0.32, Math.max(radius, side * 0.2), 36));
};

/** 赤に横、緑に縦のずれを書いた画像。縁に近いほど大きく内側へ曲げる */
const displacementMap = (width: number, height: number, radius: number): string => {
  const scale = Math.min(0.5, MAP_MAX_SIDE / Math.max(width, height));
  const columns = Math.max(1, Math.round(width * scale));
  const rows = Math.max(1, Math.round(height * scale));
  const corner = Math.min(radius, width / 2, height / 2) * scale;
  const bezel = bezelWidth(width, height, radius) * scale;
  const image = new ImageData(columns, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const px = x + 0.5 - columns / 2;
      const py = y + 0.5 - rows / 2;
      const qx = Math.abs(px) - columns / 2 + corner;
      const qy = Math.abs(py) - rows / 2 + corner;
      let normalX = 0;
      let normalY = 0;
      let depth: number;
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(qx, qy) || 1;
        normalX = qx / length;
        normalY = qy / length;
        depth = corner - length;
      } else if (qx > qy) {
        normalX = 1;
        depth = corner - qx;
      } else {
        normalY = 1;
        depth = corner - qy;
      }
      const ratio = Math.min(1, Math.max(0, depth / bezel));
      const strength = depth < 0 ? 0 : (1 - ratio) ** 2;
      image.data.set([
        128 - Math.sign(px) * normalX * strength * 127,
        128 - Math.sign(py) * normalY * strength * 127,
        128,
        255,
      ], (y * columns + x) * 4);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  canvas.getContext('2d')?.putImageData(image, 0, 0);
  return canvas.toDataURL();
};

const lensFilter = (id: string, width: number, height: number, radius: number): SVGElement => {
  const filter = svgElement('filter', {
    id,
    x: 0,
    y: 0,
    width,
    height,
    filterUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  });
  filter.append(
    svgElement('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 8, result: 'blurred' }),
    svgElement('feImage', {
      href: displacementMap(width, height, radius),
      x: 0,
      y: 0,
      width,
      height,
      preserveAspectRatio: 'none',
      result: 'map',
    }),
    svgElement('feDisplacementMap', {
      in: 'blurred',
      in2: 'map',
      scale: Math.round(bezelWidth(width, height, radius) * 0.8),
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'bent',
    }),
    svgElement('feColorMatrix', { in: 'bent', type: 'saturate', values: '1.6' }),
  );
  return filter;
};

const bend = (target: HTMLElement, id: string, host: SVGElement): void => {
  let filter: SVGElement | undefined;
  let size = '';
  new ResizeObserver(() => {
    const width = target.offsetWidth;
    const height = target.offsetHeight;
    if (width < 2 || size === `${width},${height}`) return;
    size = `${width},${height}`;
    const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
    const next = lensFilter(id, width, height, radius);
    if (filter === undefined) host.append(next);
    else filter.replaceWith(next);
    filter = next;
    target.style.backdropFilter = `url(#${id})`;
  }).observe(target);
};

// backdrop-filter に SVG のフィルターを使えるのは Chromium だけなので、他はぼかしのままにする
const canBend = (): boolean => {
  const brands = (navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } })
    .userAgentData?.brands;
  return brands?.some(({ brand }) => /Chromium/i.test(brand)) === true
    && !window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)').matches;
};

if (globalThis.window && canBend()) {
  const targets = document.querySelectorAll<HTMLElement>('[data-glass-bend]');
  if (targets.length > 0) {
    const host = svgElement('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
    document.body.append(host);
    targets.forEach((target, index) => bend(target, `glass-bend-${index}`, host));
  }
}
