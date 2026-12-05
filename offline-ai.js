import { makeBlankGrid, generateClues } from './nonogram-engine.js';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function fromTemplate(name, width = 9, height = 9) {
  const grid = makeBlankGrid(height, width);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const key = String(name || '').toLowerCase();
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const dx = x - cx;
    const dy = y - cy;
    let on = false;
    if (key.includes('heart') || key.includes('couple')) on = (dx * dx + dy * dy < width * 0.13) || (Math.abs(dy) > 0.8 && Math.abs(dx) < width * 0.34 && y > height * 0.55);
    if (key.includes('books')) on = (y > height * 0.35 && y < height * 0.48 && x > 1) || (y > height * 0.52 && y < height * 0.65 && x < width - 2) || (y > height * 0.7 && x > 1);
    if (key.includes('cuffs')) on = (Math.abs(Math.hypot(dx + width * 0.2, dy) - width * 0.18) < 1) || (Math.abs(Math.hypot(dx - width * 0.2, dy) - width * 0.18) < 1) || (Math.abs(dy) < 1 && Math.abs(dx) < width * 0.25);
    if (key.includes('emblem')) on = Math.abs(Math.hypot(dx, dy) - width * 0.34) < 1 || Math.abs(dx) < 1 || Math.abs(dy) < 1;
    if (key.includes('anatomy')) on = Math.abs(dx) < 1.2 && y < height * 0.35 || (Math.abs(dx) < width * 0.25 && y >= height * 0.35 && y < height * 0.72) || (Math.abs(dx) > width * 0.2 && Math.abs(dx) < width * 0.37 && y > height * 0.5);
    if (key.includes('lady') || key.includes('man')) on = (Math.abs(dx) < width * 0.16 && y < height * 0.65) || (Math.abs(dy - height * 0.25) < 1 && Math.abs(dx) < width * 0.24) || (Math.abs(dy) < 1 && Math.abs(dx) < width * 0.35 && y > height * 0.68);
    if (key.includes('random')) on = ((x * 17 + y * 31 + width * 7) % 11) < 4;
    grid[y][x] = on ? 1 : 0;
  }
  if (!grid.flat().some(Boolean)) grid[Math.floor(cy)][Math.floor(cx)] = 1;
  return grid;
}

export function matrixFromImage(image, width, height, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas processing is unavailable.');
  const brightness = Number(options.brightness ?? 0);
  const contrast = Number(options.contrast ?? 0);
  const threshold = Number(options.threshold ?? 128);
  const invert = Boolean(options.invert);
  context.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%)`;
  const crop = Math.max(0, Math.min(35, Number(options.crop ?? 0))) / 100;
  const sourceSize = Math.min(image.width, image.height) * (1 - crop);
  const sourceX = (image.width - sourceSize) / 2;
  const sourceY = (image.height - sourceSize) / 2;
  const rotation = ((Number(options.rotation ?? 0) % 360) + 360) % 360;
  if (rotation) {
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, -width / 2, -height / 2, width, height);
    context.restore();
  } else {
    context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, width, height);
  }
  const data = context.getImageData(0, 0, width, height).data;
  const matrix = makeBlankGrid(height, width);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * 4;
    const value = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    matrix[y][x] = invert ? (value >= threshold ? 1 : 0) : (value < threshold ? 1 : 0);
  }
  return { matrix, clues: generateClues(matrix), canvas };
}

export function loadImageFile(file) {
  const mimeType = String(file?.type || '').toLowerCase();
  if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(mimeType)) throw new Error('Choose a PNG, JPEG, WebP, or SVG image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Images must be 8 MB or smaller.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const image = new Image();
    reader.onerror = () => reject(new Error('This image could not be read.'));
    reader.onload = () => {
      image.onload = () => {
        if (image.width > 4096 || image.height > 4096) reject(new Error('Image dimensions are too large.'));
        else resolve(image);
      };
      image.onerror = () => reject(new Error('This image could not be decoded.'));
      image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function normalizeGridSize(value) { return clamp(Number(value) || 10, 5, 50); }
