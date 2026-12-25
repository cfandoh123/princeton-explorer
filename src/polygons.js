export function inside(p, x, z) {
  let odd = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i],
      [c, d] = p[j]
    if (b > z != d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd
  }
  return odd
}
export function bounds(p) {
  const x = p.map((t) => t[0]),
    z = p.map((t) => t[1])
  return [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)]
}
