// A busy, colourful generated "picture" with three faces (one will be cropped out).
export const FACES = [{ x: 0.32, y: 0.5, r: 0.11 }, { x: 0.7, y: 0.42, r: 0.09 }, { x: 0.04, y: 0.55, r: 0.06 }];
export function makeSample(size = 900) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, size); sky.addColorStop(0, '#7fd3ff'); sky.addColorStop(0.6, '#d6f1ff'); sky.addColorStop(1, '#ffe9a8');
  g.fillStyle = sky; g.fillRect(0, 0, size, size);
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(size * 0.8, size * 0.15, size * 0.08, 0, 7); g.fill();
  g.fillStyle = '#6bd16b'; g.beginPath(); g.ellipse(size * 0.3, size * 0.95, size * 0.7, size * 0.25, 0, 0, 7); g.fill();
  g.fillStyle = '#4cbf6a'; g.beginPath(); g.ellipse(size * 0.85, size * 1.0, size * 0.5, size * 0.22, 0, 0, 7); g.fill();
  const face = (f, col) => {
    const x = f.x * size, y = f.y * size, r = f.r * size;
    g.fillStyle = col; g.strokeStyle = '#2b2d42'; g.lineWidth = 6;
    g.beginPath(); g.arc(x, y, r * 1.1, 0, 7); g.fill(); g.stroke();
    g.fillStyle = col; g.fillRect(x - r * 0.9, y + r * 0.9, r * 1.8, r * 2.2); g.strokeRect(x - r * 0.9, y + r * 0.9, r * 1.8, r * 2.2);
    g.fillStyle = '#2b2d42'; g.beginPath(); g.arc(x - r * 0.4, y - r * 0.2, r * 0.12, 0, 7); g.arc(x + r * 0.4, y - r * 0.2, r * 0.12, 0, 7); g.fill();
    g.beginPath(); g.arc(x, y + r * 0.2, r * 0.45, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  };
  face(FACES[0], '#8bd86b'); face(FACES[1], '#ff9ec2'); face(FACES[2], '#b49bff');
  for (let i = 0; i < 40; i++) { g.fillStyle = ['#ff5c7a', '#fff', '#ffd23f', '#4aa3ff'][i % 4]; g.beginPath(); g.arc((i * 137) % size, (i * 89) % (size * 0.3), 6 + (i % 5) * 2, 0, 7); g.fill(); }
  return c;
}
