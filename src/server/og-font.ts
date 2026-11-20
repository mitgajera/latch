// General Sans for generated images, fetched once per server instance from the same CDN the site
// uses. If it cannot be loaded quickly the image falls back to the renderer's built in font.
const FONT_URLS = {
  500: "https://cdn.fontshare.com/wf/3RZHWSNONLLWJK3RLPEKUZOMM56GO4LJ/BPDRY7AHVI3MCDXXVXTQQ76H3UXA63S3/SB2OEB6IKZPRR6JT4GFJ2TFT6HBB6AZN.ttf",
  600: "https://cdn.fontshare.com/wf/K46YRH762FH3QJ25IQM3VAXAKCHEXXW4/ISLWQPUZHZF33LRIOTBMFOJL57GBGQ4B/3ZLMEXZEQPLTEPMHTQDAUXP5ZZXCZAEN.ttf",
} as const;

export interface OgFont {
  name: string;
  data: ArrayBuffer;
  weight: 500 | 600;
  style: "normal";
}

let loading: Promise<OgFont[]> | null = null;

async function fetchFont(weight: 500 | 600): Promise<OgFont> {
  const response = await fetch(FONT_URLS[weight], { signal: AbortSignal.timeout(3_000) });
  if (!response.ok) throw new Error(`font ${weight} returned ${response.status}`);
  return { name: "General Sans", data: await response.arrayBuffer(), weight, style: "normal" };
}

export function displayFonts(): Promise<OgFont[]> {
  loading ??= Promise.all([fetchFont(500), fetchFont(600)]).catch(() => {
    loading = null; // try again on a later request
    return [];
  });
  return loading;
}
