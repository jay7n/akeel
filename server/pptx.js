import JSZip from 'jszip';

/**
 * The bundled pptx renderer applies shape-fill alpha but (as of pptx-viewer
 * 4.18.2) ignores alpha on *text* fills: a run with <a:alpha val="28000"/>
 * renders fully opaque, which turns the deck's soft "Echo" layer into a hard
 * double. We bake that alpha into the RGB (blended over white) before the file
 * is stored, so the slide looks the way PowerPoint shows it.
 */
const TEXT_BLOCK = /<a:(rPr|defRPr|endParaRPr)\b[^>]*>[\s\S]*?<\/a:\1>/g;
const ALPHA_FILL = /<a:srgbClr val="([0-9A-Fa-f]{6})"><a:alpha val="(\d+)"\/><\/a:srgbClr>/g;

function blendOnWhite(hex, alpha) {
  const a = Math.max(0, Math.min(1, Number(alpha) / 100000));
  const n = parseInt(hex, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const mix = (c) => Math.round(c * a + 255 * (1 - a));
  return ((mix(r) << 16) | (mix(g) << 8) | mix(b)).toString(16).padStart(6, '0').toUpperCase();
}

function rewriteTextAlpha(xml) {
  let changed = false;
  const out = xml.replace(TEXT_BLOCK, (block) =>
    block.replace(ALPHA_FILL, (_m, hex, val) => {
      changed = true;
      return `<a:srgbClr val="${blendOnWhite(hex, val)}"/>`;
    })
  );
  return { xml: out, changed };
}

export async function bakeTextAlpha(buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer);
    let changed = false;
    const names = Object.keys(zip.files).filter((n) =>
      /^ppt\/(slides|slideLayouts|slideMasters)\/.*\.xml$/.test(n)
    );
    for (const name of names) {
      const file = zip.file(name);
      if (!file) continue;
      const xml = await file.async('string');
      const res = rewriteTextAlpha(xml);
      if (res.changed) {
        zip.file(name, res.xml);
        changed = true;
      }
    }
    if (!changed) return { buffer, changed: false };
    const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return { buffer: out, changed: true };
  } catch (e) {
    console.warn('[pptx] bakeTextAlpha failed:', e && e.message);
    return { buffer, changed: false };
  }
}
