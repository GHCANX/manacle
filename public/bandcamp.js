// Bandcamp embedded player, built from Bandcamp's official EmbeddedPlayer URL format:
//   https://bandcamp.com/EmbeddedPlayer/{album|track}={id}/size=…/bgcol=…/linkcol=…/…/transparent=true/
// The numeric id comes from the release page's "Share / Embed" dialog (or its page source).

const BASE = 'https://bandcamp.com/EmbeddedPlayer';

// Colours are hex without '#', matched to the site palette.
const THEME = { bgcol: '0b0b12', linkcol: 'e0362c' };

/** Player presets.
 *  slim: the 42px "small" player. One row: play button, track, progress. Fits the dashboard.
 *  full: the "large" player with small artwork and the full tracklist. */
export const PRESETS = {
  slim: { size: 'small', artwork: 'none', height: () => 42 },
  // Large + artwork=small: ~120px header, ~33px per track row, plus padding.
  full: { size: 'large', artwork: 'small', tracklist: 'true', height: (n) => 120 + 33 * Math.max(n, 1) + 30 },
};

/** Builds the EmbeddedPlayer URL. `item` is { type: 'album' | 'track', id: number }. */
export function embedUrl(item, preset, cue) {
  const { size, artwork, tracklist = 'false' } = PRESETS[preset];
  const params = [
    `${item.type}=${item.id}`,
    `size=${size}`,
    `bgcol=${THEME.bgcol}`,
    `linkcol=${THEME.linkcol}`,
    `artwork=${artwork}`,
    `tracklist=${tracklist}`,
    'transparent=true',
  ];
  // t=N cues album track N (1-based).
  if (cue && item.type === 'album') params.push(`t=${cue}`);
  return `${BASE}/${params.join('/')}/`;
}

/** Returns an <iframe> for the release, or null if it has no Bandcamp item. */
export function bandcampPlayer(release, preset = 'slim', cue) {
  if (!release.bandcamp_item) return null;
  const frame = document.createElement('iframe');
  frame.src = embedUrl(release.bandcamp_item, preset, cue);
  frame.title = `${release.title} on Bandcamp`;
  frame.loading = 'lazy';
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.setAttribute('frameborder', '0');
  frame.setAttribute('seamless', '');
  frame.style.height = `${PRESETS[preset].height(release.tracks?.length ?? 1)}px`;
  // Content shown by browsers that don't render iframes.
  const a = Object.assign(document.createElement('a'), { href: release.bandcamp_url, textContent: `${release.title} by Manacle` });
  frame.append(a);
  return frame;
}
