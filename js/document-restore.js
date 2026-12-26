// Remove weak scan-line patterns shared across distant parts of a document.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Sahl = root.Sahl || {};
    root.Sahl.restore = api;
  }
})(typeof window !== 'undefined' ? window : null, () => {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const median = values => {
    values.sort((a, b) => a - b);
    return values.length ? values[values.length >> 1] : 0;
  };

  function lineProfile(lum, width, height, vertical) {
    const length = vertical ? width : height;
    const across = vertical ? height : width;
    const profile = new Float32Array(length);
    const step = Math.max(2, Math.floor(across / 100));
    for (let a = 1; a < length - 1; a++) {
      const parts = [[], [], [], []];
      for (let b = 2; b < across - 2; b += step) {
        const index = vertical ? b * width + a : a * width + b;
        const stride = vertical ? 1 : width;
        const residual = lum[index] - (lum[index - stride] + lum[index + stride]) * 0.5;
        parts[Math.min(3, Math.floor(b * 4 / across))].push(clamp(residual, -16, 16));
      }
      const medians = parts.map(median);
      const sign = Math.sign(median(medians.slice()));
      if (sign && medians.filter(value => Math.sign(value) === sign && Math.abs(value) > 0.6).length >= 3) {
        profile[a] = clamp(median(medians), -7, 7) * 0.45;
      }
    }
    return profile;
  }

  function removeRepeatedLines(data, width, height) {
    if (width < 3 || height < 3) return data;
    const lum = new Float32Array(width * height);
    for (let i = 0; i < lum.length; i++) {
      lum[i] = luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    }
    const rows = lineProfile(lum, width, height, false);
    const columns = lineProfile(lum, width, height, true);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const pixel = (y * width + x) * 4;
      const correction = -rows[y] - columns[x];
      for (let channel = 0; channel < 3; channel++) {
        data[pixel + channel] = clamp(data[pixel + channel] + correction, 0, 255);
      }
    }
    return data;
  }

  return { removeRepeatedLines };
});
