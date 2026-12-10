const paths = {
  cup: '<path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M2 22h18M7 6c-2-2 2-2 0-4M12 6c-2-2 2-2 0-4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .3c0 2-2.5 2-2.5 4M12 16.5h.01"/>',
  trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 3v5m-4 2h8m-6-2h4"/>',
  play: '<path d="m7 4 13 8-13 8Z" fill="currentColor" stroke-linejoin="round"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v5l3 1M9 2h6m-3 0v3m6 1 2-2"/>',
  strike: '<path d="m12 21-8-8C-2 6 7 1 12 7c5-6 14-1 8 6Z"/><path d="m13.5 6-3 5 3 2-3 5"/>',
  ticket: '<path d="M4 3h16v18l-3-2-2 2-3-2-3 2-2-2-3 2ZM8 8h8m-8 4h6"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14m-8 4v6m4-6v6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  up: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  book:'<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2Zm9 2v14"/>',
  no:'<circle cx="12" cy="12" r="9"/><path d="m6 18 12-12"/>',
  shop:'<path d="M3 11h18l-2-7H5Zm1 0v9h16v-9M8 4l-1 7m5-7v7m4-7 1 7M8 20v-6h5v6"/>',
  sound:'<path d="M3 9h4l5-5v16l-5-5H3Zm12-1q4 4 0 8m3-11q7 7 0 14"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3Zm13 0 5 6m0-6-5 6"/>',
  radio:'<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.5 6.5 0 0 0 0 9m9-9a6.5 6.5 0 0 1 0 9M4.5 4.5a10.5 10.5 0 0 0 0 15m15-15a10.5 10.5 0 0 1 0 15"/>'
}
export function icon(name) {
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>'
}
