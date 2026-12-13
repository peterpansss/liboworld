#!/usr/bin/env node
/**
 * Postbuild: generate per-route static HTML stubs with route-specific
 * <title>, <meta>, OG tags, canonical, and JSON-LD pre-injected into <head>.
 *
 * The body is still the standard SPA shell (`<div id="root"></div>` + bundle),
 * so the client takes over after first paint. Crawlers (Google, Facebook,
 * Twitter, LinkedIn, Slack, Discord) read meta tags from the static <head>
 * before any JS runs, which solves the social-share-preview problem.
 *
 * Routes covered in PR 1:
 *   /exercises/<slug>   → dist/exercises/<slug>/index.html
 *
 * Future PRs can extend this to /workouts/* and /blog/*.
 *
 * Run: node scripts/prerender-meta.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST = path.join(REPO_ROOT, 'react-app', 'dist');
const SITE_URL = 'https://liboworld.com';
const VIDEO_UPLOAD_DATE_FALLBACK = '2026-01-01';
const DEFAULT_OG_IMAGE = `${SITE_URL}/brand/libo-og-image.jpg`;

// ── Helpers replicated from src/utils/exerciseInfo.ts (kept in sync manually).
//    These need no react/vite to run, just plain string transforms.
const BODY_FOCUS_MUSCLE_MAP = {
  Chest: ['Chest', 'Front Delts', 'Triceps'],
  Back: ['Lats', 'Rhomboids', 'Rear Delts', 'Biceps'],
  Shoulders: ['Front Delts', 'Side Delts', 'Rear Delts', 'Traps'],
  Biceps: ['Biceps', 'Forearms'],
  Triceps: ['Triceps', 'Chest'],
  Legs: ['Quads', 'Hamstrings', 'Glutes', 'Calves'],
  Glutes: ['Glutes', 'Hamstrings', 'Hip Flexors'],
  Core: ['Abs', 'Obliques', 'Lower Back'],
  Hamstrings: ['Hamstrings', 'Glutes', 'Lower Back'],
  Calves: ['Calves'],
  Forearms: ['Forearms', 'Biceps'],
  Traps: ['Traps', 'Rear Delts', 'Rhomboids'],
  'Full Body': ['Quads', 'Glutes', 'Core', 'Shoulders', 'Back'],
  Quads: ['Quads', 'Glutes', 'Calves'],
};
const MUSCLE_KEYS = Object.keys(BODY_FOCUS_MUSCLE_MAP);

function getPrimaryMuscleGroup(bodyFocus) {
  const parts = bodyFocus.split(/[\/&,]+/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (BODY_FOCUS_MUSCLE_MAP[part]) return part;
    const key = MUSCLE_KEYS.find(
      (k) =>
        part.toLowerCase().includes(k.toLowerCase()) ||
        k.toLowerCase().includes(part.toLowerCase()),
    );
    if (key) return key;
  }
  return parts[0] ?? bodyFocus;
}

/**
 * Absolute preview image URL for an exercise, or null.
 *
 * 1. The site's own frame at /images/thumbnails/exercises/<video-basename>.jpg,
 *    but only if that file was actually built into dist. 144 exercises (mostly
 *    L/R side-children) have no such file, and pointing og:image at it gave a
 *    404 (served as text/html), so shared links previewed with no image.
 * 2. The row's own `thumbnailUrl` (R2, videos.liboworld.com/thumbnails/...),
 *    which every one of those 144 has.
 */
function exerciseThumbUrl(ex) {
  if (ex.videoUrl) {
    const basename = ex.videoUrl
      .split('?')[0]
      .split('/')
      .pop()
      ?.replace(/\.mp4$/i, '');
    if (basename) {
      const rel = `/images/thumbnails/exercises/${basename}.jpg`;
      if (fs.existsSync(path.join(DIST, rel))) return `${SITE_URL}${rel}`;
    }
  }
  if (typeof ex.thumbnailUrl === 'string' && /^https:\/\//.test(ex.thumbnailUrl)) {
    return ex.thumbnailUrl;
  }
  return null;
}

function instructionsFromSetupNotes(setupNotes) {
  if (!setupNotes) return [];
  return setupNotes
    .split(/\.\s+/)
    .map((s) => s.trim().replace(/\.$/, ''))
    .filter((s) => s.length > 5)
    .map((s) => s + '.');
}

function exerciseDescription(ex) {
  const notes = (ex.setupNotes || '').trim();
  if (notes) return notes.length > 240 ? notes.slice(0, 237) + '…' : notes;
  return `${ex.name}: ${ex.bodyFocus} exercise using ${ex.equipment}. ${ex.diff} difficulty.`;
}

function buildExerciseGraph(ex, primaryMuscle) {
  const steps = instructionsFromSetupNotes(ex.setupNotes).map((text, i) => ({
    '@type': 'HowToStep',
    position: i + 1,
    name: `Step ${i + 1}`,
    text,
  }));
  const absoluteThumb = exerciseThumbUrl(ex);

  const howTo = {
    '@type': 'HowTo',
    '@id': `${SITE_URL}/exercises/${ex.id}#howto`,
    name: `How to do ${ex.name}`,
    description: exerciseDescription(ex),
    step: steps,
    tool: [{ '@type': 'HowToTool', name: ex.equipment }],
  };
  if (absoluteThumb) howTo.image = absoluteThumb;

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    '@id': `${SITE_URL}/exercises/${ex.id}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Exercises',
        item: `${SITE_URL}/exercises`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: primaryMuscle,
        item: `${SITE_URL}/exercises?muscle=${encodeURIComponent(primaryMuscle)}`,
      },
      {
        '@type': 'ListItem',
        position: 4,
        name: ex.name,
        item: `${SITE_URL}/exercises/${ex.id}`,
      },
    ],
  };

  const graph = [howTo, breadcrumb];

  if (ex.videoUrl) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${SITE_URL}/exercises/${ex.id}#video`,
      name: `${ex.name} demo`,
      description: exerciseDescription(ex),
      thumbnailUrl: absoluteThumb || undefined,
      contentUrl: ex.videoUrl,
      uploadDate: VIDEO_UPLOAD_DATE_FALLBACK,
    });
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}

// ── Build the head injection string ──
function buildHeadInjection({
  title,
  description,
  canonical,
  ogImage,
  ogType,
  jsonLd,
}) {
  const escaped = (s) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const metaTags = [
    `<title>${escaped(title)}</title>`,
    `<meta name="description" content="${escaped(description)}" />`,
    `<link rel="canonical" href="${escaped(canonical)}" />`,
    `<meta property="og:title" content="${escaped(title)}" />`,
    `<meta property="og:description" content="${escaped(description)}" />`,
    `<meta property="og:url" content="${escaped(canonical)}" />`,
    `<meta property="og:image" content="${escaped(ogImage)}" />`,
    `<meta property="og:type" content="${escaped(ogType)}" />`,
    `<meta property="og:site_name" content="Libo" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escaped(title)}" />`,
    `<meta name="twitter:description" content="${escaped(description)}" />`,
    `<meta name="twitter:image" content="${escaped(ogImage)}" />`,
  ];
  // JSON-LD: don't escape — it's already a JSON string. Strip </script> as a safety measure.
  const jsonLdSafe = JSON.stringify(jsonLd).replace(/<\/script>/gi, '<\\/script>');
  metaTags.push(`<script type="application/ld+json">${jsonLdSafe}</script>`);

  return metaTags.join('\n    ');
}

// ── Inject into the base index.html template ──
function injectHead(template, injection) {
  // Strip the existing <title> and generic <meta name="description"> so per-route values win.
  let html = template
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/<meta\s+name="description"[^>]*\/?>/, '');
  // Insert before </head>
  return html.replace('</head>', `    ${injection}\n  </head>`);
}

// ── Best-workouts facet pages ───────────────────────────────────────────
// `/best-workouts/<facet>` is a programmatic SEO landing page that lists
// 3-5 curated workouts matching one filter (muscle / equipment / setting /
// duration / goal). The data sidecar is built by generate-workout-facets.mjs.

function buildFacetGraph(slug, entry, workoutsById, intro) {
  const workouts = entry.workoutIds
    .map((id) => workoutsById.get(id))
    .filter(Boolean)
    .slice(0, 5);

  const itemList = {
    '@type': 'ItemList',
    '@id': `${SITE_URL}/best-workouts/${slug}#list`,
    name: `Best ${entry.label} Workouts`,
    numberOfItems: workouts.length,
    itemListElement: workouts.map((w, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `${SITE_URL}/workouts/${w.id}`,
      name: w.name,
    })),
  };

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    '@id': `${SITE_URL}/best-workouts/${slug}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Workouts', item: `${SITE_URL}/workouts` },
      { '@type': 'ListItem', position: 3, name: `Best ${entry.label} Workouts`, item: `${SITE_URL}/best-workouts/${slug}` },
    ],
  };

  const collectionPage = {
    '@type': 'CollectionPage',
    '@id': `${SITE_URL}/best-workouts/${slug}`,
    name: `Best ${entry.label} Workouts`,
    description: intro || `${workouts.length} curated ${entry.label.toLowerCase()} workouts to follow along in the Libo app.`,
    mainEntity: { '@id': `${SITE_URL}/best-workouts/${slug}#list` },
  };

  return { '@context': 'https://schema.org', '@graph': [collectionPage, itemList, breadcrumb] };
}

function prerenderFacets(template) {
  const facetsPath = path.join(DIST, 'workout-facets.json');
  const copyPath = path.join(DIST, 'workout-facet-copy.json');
  const workoutsPath = path.join(DIST, 'workouts.json');

  if (!fs.existsSync(facetsPath) || !fs.existsSync(workoutsPath)) {
    console.warn('prerender-meta: workout-facets.json or workouts.json missing — skipping /best-workouts/* prerender');
    return 0;
  }

  const facetData = JSON.parse(fs.readFileSync(facetsPath, 'utf8'));
  const intros = fs.existsSync(copyPath) ? JSON.parse(fs.readFileSync(copyPath, 'utf8')) : {};
  const workouts = JSON.parse(fs.readFileSync(workoutsPath, 'utf8'));
  const workoutsById = new Map(workouts.map((w) => [w.id, w]));

  let count = 0;
  for (const [slug, entry] of Object.entries(facetData.facets || {})) {
    const intro = (intros[slug] || '').trim();
    const description = intro
      ? (intro.length > 158 ? intro.slice(0, 155) + '…' : intro)
      : `${entry.workoutIds.length} curated ${entry.label.toLowerCase()} workouts to follow along in the Libo app.`;

    const injection = buildHeadInjection({
      title: `Best ${entry.label} Workouts: ${Math.min(entry.workoutIds.length, 5)} Free Routines | Libo`,
      description,
      canonical: `${SITE_URL}/best-workouts/${slug}`,
      ogImage: DEFAULT_OG_IMAGE,
      ogType: 'website',
      jsonLd: buildFacetGraph(slug, entry, workoutsById, intro),
    });

    const html = injectHead(template, injection);
    const outDir = path.join(DIST, 'best-workouts', slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
    count++;
  }

  return count;
}

// Apache (Netcup hosting) serves a directory request like `/exercises/`
// by looking for an `index.html` inside it. When the prerender step writes
// `/exercises/<slug>/index.html` or `/best-workouts/<facet>/index.html`
// it creates the parent dir without ever placing an index.html at the
// dir root — apache then returns **403 Forbidden** because directory
// listings are disabled. The .htaccess SPA fallback only kicks in for
// missing files, not for existing dirs without an index.
//
// Fix: for every parent path that gets prerendered children, write a
// shell index.html (the SPA root template) at the parent so apache
// serves the React app and lets it route client-side.
function ensureParentIndex(parentDir, template) {
  const target = path.join(parentDir, 'index.html');
  if (fs.existsSync(target)) return;
  fs.mkdirSync(parentDir, { recursive: true });
  fs.writeFileSync(target, template);
}

function main() {
  const indexHtmlPath = path.join(DIST, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    console.error(`prerender-meta: ${indexHtmlPath} missing — run \`vite build\` first.`);
    process.exit(1);
  }
  const template = fs.readFileSync(indexHtmlPath, 'utf8');

  const exercisesPath = path.join(DIST, 'exercises.json');
  const exercises = JSON.parse(fs.readFileSync(exercisesPath, 'utf8'));

  let count = 0;
  for (const ex of exercises) {
    if (!ex.id) continue;
    const primaryMuscle = getPrimaryMuscleGroup(ex.bodyFocus);
    const ogImage = exerciseThumbUrl(ex) || DEFAULT_OG_IMAGE;
    const description =
      ex.setupNotes && ex.setupNotes.length > 158
        ? ex.setupNotes.replace(/\s+/g, ' ').slice(0, 155) + '…'
        : (ex.setupNotes || '').replace(/\s+/g, ' ').trim() ||
          `Learn how to perform ${ex.name}, a ${ex.diff} ${ex.bodyFocus.toLowerCase()} exercise using ${ex.equipment.toLowerCase()}.`;

    const injection = buildHeadInjection({
      title: `${ex.name}: How to Perform | Libo`,
      description,
      canonical: `${SITE_URL}/exercises/${ex.id}`,
      ogImage,
      ogType: 'article',
      jsonLd: buildExerciseGraph(ex, primaryMuscle),
    });

    const html = injectHead(template, injection);
    const outDir = path.join(DIST, 'exercises', ex.id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
    count++;
  }

  console.log(`prerender-meta: wrote ${count} exercise route stubs into dist/exercises/<slug>/index.html`);
  ensureParentIndex(path.join(DIST, 'exercises'), template);

  const facetCount = prerenderFacets(template);
  if (facetCount > 0) {
    console.log(`prerender-meta: wrote ${facetCount} best-workouts facet route stubs into dist/best-workouts/<facet>/index.html`);
    ensureParentIndex(path.join(DIST, 'best-workouts'), template);
  }

  // Shared-routine links (/w/:id) are user-generated, so the ids aren't
  // enumerable at build time and the host is static (no SSR). Emit ONE
  // share-flavored, branded OG stub at dist/w/index.html — the Apache SPA
  // fallback serves it for any /w/<id>, so a crawler/unfurler sees a Libo card
  // (not the generic homepage). Per-share dynamic OG (unique title/image per
  // workout) needs an edge function — see the shared-routine notes. Visitors
  // still get the real routine + correct per-workout runtime <SeoHead>.
  {
    const sharedInjection = buildHeadInjection({
      title: 'Shared workout · Libo',
      description:
        'A workout shared on Libo: exercises, sets & reps. Open to view it, or get the app to train it. Made with Libo.',
      canonical: `${SITE_URL}/w/`,
      ogImage: DEFAULT_OG_IMAGE,
      ogType: 'article',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'Shared workout · Libo',
        url: `${SITE_URL}/w/`,
      },
    });
    const sharedDir = path.join(DIST, 'w');
    fs.mkdirSync(sharedDir, { recursive: true });
    fs.writeFileSync(path.join(sharedDir, 'index.html'), injectHead(template, sharedInjection));
    console.log('prerender-meta: wrote shared-routine OG stub into dist/w/index.html');
  }
}

main();
