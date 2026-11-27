// SPDX-License-Identifier: GPL-3.0-or-later
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}

function hexToRgb(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((x) => x + x).join('');
  return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) };
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
  let h = 0;
  if (d) {
    if (M === r) h = ((g - b) / d) % 6;
    else if (M === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: M ? d / M : 0, v: M };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2;
  let h = 0;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) {
    if (M === r) h = ((g - b) / d) % 6;
    else if (M === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

function lin(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function rgbToOklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = 0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B;
  const m = 0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B;
  const s = 0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B;
  const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
  return {
    l: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
  };
}

function rgbToOklch(r, g, b) {
  const o = rgbToOklab(r, g, b), c = Math.hypot(o.a, o.b);
  let h = Math.atan2(o.b, o.a) * 180 / Math.PI;
  if (h < 0) h += 360;
  return { l: o.l, c, h };
}

function hueName(h) {
  if (h >= 345 || h < 15) return '红色';
  if (h < 40) return '橙红';
  if (h < 70) return '黄色';
  if (h < 155) return '绿色';
  if (h < 195) return '青色';
  if (h < 255) return '蓝色';
  if (h < 290) return '紫色';
  return '品红';
}

function axisLabels(s) {
  if (s === 'rgb') return ['R / X', 'G / Y', 'B / Z'];
  if (s === 'hsv') return ['S·cosH / X', 'V / Y', 'S·sinH / Z'];
  if (s === 'hsl') return ['S·cosH / X', 'L / Y', 'S·sinH / Z'];
  return ['C·cosH / X', 'L / Y', 'C·sinH / Z'];
}

function spaceTitle(s) {
  return { rgb: 'RGB 色立方体', hsv: 'HSV', hsl: 'HSL', oklch: 'OKLCH' }[s];
}

function escapeHtml(s) {
  return String(s).replace(/[&<>'"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '\'': '&#39;',
    '"': '&quot;'
  }[c]));
}
