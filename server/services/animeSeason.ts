/**
 * AniList lists every anime season as its own title whose episodes start at 1. The TMDB-based servers number
 * episodes across the whole show, so "Season 2, episode 3" has to be found there. It is located by air date:
 * the TMDB episode broadcast when the AniList entry started is that entry's episode 1. A show that has no such
 * episode is the wrong show, whatever its title says.
 */
import type { TmdbEpisodeRef } from '../../shared/types.js';
import { queryAniList } from './anilist.js';
import { createSwrCache } from './responseCache.js';
import { fetchShowEpisodes, isTmdbConfigured, searchAnimatedShows, type ShowEpisode } from './tmdb.js';

/** AniList dates are Japanese broadcast days; TMDB can be a day or two off. */
const MAX_DAYS_APART = 3;
const MAX_PREQUEL_HOPS = 8;

interface Entry {
  id: number;
  title?: { english?: string | null; romaji?: string | null };
  startDate?: { year?: number | null; month?: number | null; day?: number | null };
  relations?: { edges?: Array<{ relationType: string; node: { id: number; format?: string | null } }> };
}

const ENTRY_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    title { english romaji }
    startDate { year month day }
    relations { edges { relationType node { id format } } }
  }
}`;

type Placement =
  | { tmdbId: number; episodes: ShowEpisode[]; start: number }
  | { tmdbId: null; hasPrequel: boolean };

const cache = createSwrCache<Placement>();

async function fetchEntry(id: number): Promise<Entry> {
  const entry = (await queryAniList<{ Media?: Entry }>(ENTRY_QUERY, { id }))?.Media;
  if (!entry) throw new Error(`AniList entry ${id} unavailable`);
  return entry;
}

const prequelsOf = (entry: Entry) => (entry.relations?.edges ?? []).filter((e) => e.relationType === 'PREQUEL');

/** "Attack on Titan Season 3 Part 2" -> "Attack on Titan" */
export function seriesTitle(title: string): string {
  const base = title
    .replace(/[\s:–-]*\b(?:(?:the )?final season|season \d+|\d+(?:st|nd|rd|th) season|part \d+|cour \d+)\b.*$/i, '')
    .replace(/\s+(?:II|III|IV)$/, '')
    .trim();
  return base || title;
}

/** Position of the episode that aired when the entry started, or -1 if the show has none. */
export function findStartIndex(episodes: ShowEpisode[], startMs: number): number {
  let best = -1;
  let bestDays = Infinity;
  episodes.forEach((e, index) => {
    const days = e.airDate ? Math.abs(Date.parse(e.airDate) - startMs) / 86_400_000 : Infinity;
    // Strictly closer only, so a double premiere starts at its first episode.
    if (days <= MAX_DAYS_APART && days < bestDays) {
      best = index;
      bestDays = days;
    }
  });
  return best;
}

async function place(anilistId: number, knownTmdbId: number | null): Promise<Placement> {
  const entry = await fetchEntry(anilistId);
  const unplaced: Placement = { tmdbId: null, hasPrequel: prequelsOf(entry).length > 0 };
  const { year, month, day } = entry.startDate ?? {};
  if (!year || !month || !day || !isTmdbConfigured()) return unplaced;
  const startMs = Date.UTC(year, month - 1, day);

  const tried = new Set<number>();
  let lookupFailed = false;
  const tryShows = async (ids: number[]): Promise<Placement | null> => {
    for (const tmdbId of ids) {
      if (tried.has(tmdbId)) continue;
      tried.add(tmdbId);
      const episodes = await fetchShowEpisodes(tmdbId);
      if (!episodes) {
        lookupFailed = true;
        continue;
      }
      const start = findStartIndex(episodes, startMs);
      if (start >= 0) return { tmdbId, episodes, start };
    }
    return null;
  };

  let found = await tryShows(knownTmdbId ? [knownTmdbId] : []);

  // Then search by this entry's series name, and by its prequels' names if that isn't enough.
  const seen = new Set([anilistId]);
  let node = entry;
  for (let hop = 0; !found && hop <= MAX_PREQUEL_HOPS; hop++) {
    const title = node.title?.english || node.title?.romaji;
    if (title) {
      const ids = await searchAnimatedShows(seriesTitle(title));
      if (ids) found = await tryShows(ids);
      else lookupFailed = true;
    }
    const earlier = prequelsOf(node).filter((e) => !seen.has(e.node.id));
    const next = earlier.find((e) => e.node.format === 'TV' || e.node.format === 'ONA') ?? earlier[0];
    if (found || !next) break;
    seen.add(next.node.id);
    node = await fetchEntry(next.node.id);
  }

  if (found) return found;
  // A failed lookup says nothing about the show, so it mustn't be remembered as "no match".
  if (lookupFailed) throw new Error(`TMDB lookup failed for AniList ${anilistId}`);
  return unplaced;
}

/**
 * Where episode `episode` of an AniList entry sits on TMDB.
 *  - a reference: ask the TMDB-based servers for exactly this
 *  - `null`: a later season that can't be matched, so those servers would play the wrong episode
 *  - `undefined`: the first entry of its series and unmatched; the plain numbering is the best guess
 */
export async function locateAnimeEpisode(
  anilistId: number,
  episode: number,
  knownTmdbId: number | null,
): Promise<TmdbEpisodeRef | null | undefined> {
  let placement: Placement;
  try {
    placement = await cache.get(String(anilistId), () => place(anilistId, knownTmdbId), {
      ttlMs: 60 * 60_000,
      staleMs: 24 * 60 * 60_000,
    });
  } catch (err) {
    console.warn('[animeSeason]', err instanceof Error ? err.message : err);
    return null;
  }
  if (placement.tmdbId === null) return placement.hasPrequel ? null : undefined;
  const hit = placement.episodes[placement.start + episode - 1];
  return hit ? { tmdbId: placement.tmdbId, season: hit.season, episode: hit.episode } : null;
}
