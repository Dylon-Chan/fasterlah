// Exclude the space around a centered object-fit: contain image when aiming at its art.
export function paintedBounds(img) {
  const rect = img.getBoundingClientRect()
  const ratio = img.naturalWidth / img.naturalHeight || 1
  const width = Math.min(rect.width, rect.height * ratio)
  const height = width / ratio
  return { x: rect.x + (rect.width - width) / 2, y: rect.y + (rect.height - height) / 2, width, height }
}
