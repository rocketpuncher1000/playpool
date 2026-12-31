import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShowEpisode } from '../services/tmdb.js';
import { resolveEmbedProviders } from '../services/providers.js';

const data = vi.hoisted(() => ({
  entries: {} as Record<number, unknown>,
  shows: {} as Record<number, ShowEpisode[] | null>,
  search: {} as Record<string, number[]>,
}));

vi.mock('../services/anilist.js', () => ({
  queryAniList: async (_query: string, { id }: { id: number }) => ({ Media: data.entries[id] }),
}));
vi.mock('../services/tmdb.js', () => ({
  isTmdbConfigured: () => true,
  searchAnimatedShows: async (title: string) => data.search[title] ?? [],
  fetchShowEpisodes: async (id: number) => data.shows[id] ?? null,
}));

const { locateAnimeEpisode, seriesTitle } = await import('../services/animeSeason.js');

/** Weekly episodes of one TMDB season, numbered from `first`. */
const season = (n: number, from: string, count: number, first = 1): ShowEpisode[] =>
  Array.from({ length: count }, (_, i) => ({
    season: n,
    episode: first + i,
    airDate: new Date(Date.parse(from) + i * 7 * 86_400_000).toISOString().slice(0, 10),
  }));

const entry = (id: number, title: string, date: string, prequel?: number) => {
  const [year, month, day] = date.split('-').map(Number);
  return {
    id,
    title: { english: title },
    startDate: { year, month, day },
    relations: { edges: prequel ? [{ relationType: 'PREQUEL', node: { id: prequel, format: 'TV' } }] : [] },
  };
};

// Ids are unique per test because placements are cached by AniList id.
beforeEach(() => {
  data.entries = {};
  data.shows = {};
  data.search = {};
});

describe('locateAnimeEpisode', () => {
  it('finds a sequel that TMDB lists as its own season', async () => {
    data.entries[1] = entry(1, 'Show Season 2', '2017-04-01', 100);
    data.shows[50] = [...season(1, '2013-04-07', 25), ...season(2, '2017-04-01', 12)];
    expect(await locateAnimeEpisode(1, 3, 50)).toEqual({ tmdbId: 50, season: 2, episode: 3 });
  });

  it('finds a sequel that TMDB folds into one long season, a day off', async () => {
    data.entries[2] = entry(2, 'Show Season 2', '2023-07-07', 100);
    data.shows[51] = [...season(1, '2020-10-03', 24), ...season(1, '2023-07-06', 23, 25)];
    expect(await locateAnimeEpisode(2, 3, 51)).toEqual({ tmdbId: 51, season: 1, episode: 27 });
  });

  it('counts across season boundaries in a long-running entry', async () => {
    data.entries[3] = entry(3, 'Long Show', '1999-10-20');
    data.shows[52] = [...season(1, '1999-10-20', 61), ...season(2, '2001-03-21', 50, 62)];
    expect(await locateAnimeEpisode(3, 100, 52)).toEqual({ tmdbId: 52, season: 2, episode: 100 });
  });

  it('rejects a show with no episode on that date and searches for the right one', async () => {
    data.entries[4] = entry(4, 'Hero Show Season 2', '2017-04-01', 100);
    data.shows[60] = season(1, '2025-04-07', 26); // spin-off matched by title
    data.shows[61] = [...season(1, '2016-04-03', 13), ...season(2, '2017-04-01', 25)];
    data.search['Hero Show'] = [60, 61];
    expect(await locateAnimeEpisode(4, 1, 60)).toEqual({ tmdbId: 61, season: 2, episode: 1 });
  });

  it('follows prequels when the sequel has an unrelated name', async () => {
    data.entries[5] = entry(5, 'Show: The Later Arc', '2021-12-05', 6);
    data.entries[6] = entry(6, 'Original', '2019-04-06');
    data.shows[70] = [...season(1, '2019-04-06', 26), ...season(3, '2021-12-05', 11)];
    data.search['Original'] = [70];
    expect(await locateAnimeEpisode(5, 2, null)).toEqual({ tmdbId: 70, season: 3, episode: 2 });
  });

  it('returns null for a sequel it cannot place', async () => {
    data.entries[7] = entry(7, 'Show Season 3', '2030-01-01', 100);
    data.entries[100] = entry(100, 'Show', '2013-04-07');
    data.shows[80] = season(1, '2013-04-07', 25);
    expect(await locateAnimeEpisode(7, 1, 80)).toBeNull();
  });

  it('leaves an unmatched first season alone', async () => {
    data.entries[8] = entry(8, 'Fresh Show', '2030-01-01');
    expect(await locateAnimeEpisode(8, 1, null)).toBeUndefined();
  });

  it('returns null for an episode TMDB does not list', async () => {
    data.entries[9] = entry(9, 'Show', '2013-04-07');
    data.shows[90] = season(1, '2013-04-07', 12);
    expect(await locateAnimeEpisode(9, 13, 90)).toBeNull();
  });

  it('does not remember a failed lookup', async () => {
    data.entries[10] = entry(10, 'Show Season 2', '2017-04-01', 100);
    data.entries[100] = entry(100, 'Show', '2013-04-07');
    data.shows[91] = null;
    expect(await locateAnimeEpisode(10, 1, 91)).toBeNull();
    data.shows[91] = season(2, '2017-04-01', 12);
    expect(await locateAnimeEpisode(10, 1, 91)).toEqual({ tmdbId: 91, season: 2, episode: 1 });
  });
});

describe('seriesTitle', () => {
  it.each([
    ['Attack on Titan Season 3 Part 2', 'Attack on Titan'],
    ['Attack on Titan Final Season', 'Attack on Titan'],
    ['HAIKYU!! 2nd Season', 'HAIKYU!!'],
    ['SPY x FAMILY Cour 2', 'SPY x FAMILY'],
    ['Mob Psycho 100 II', 'Mob Psycho 100'],
    ['Mob Psycho 100', 'Mob Psycho 100'],
  ])('%s -> %s', (from, to) => {
    expect(seriesTitle(from)).toBe(to);
  });
});

describe('anime sequel links', () => {
  const resolve = (tmdbEpisode: { tmdbId: number; season: number; episode: number } | null | undefined) =>
    resolveEmbedProviders({
      mediaType: 'anime',
      externalId: '20958',
      season: 1,
      episode: 3,
      audio: 'sub',
      tmdbId: 1429,
      malId: 25777,
      tmdbEpisode,
    });
  const url = (r: ReturnType<typeof resolve>, id: string) => r.providers.find((p) => p.id === id)?.embedUrl;

  it('asks TMDB servers for the matched season and MAL servers for the entry episode', () => {
    const r = resolve({ tmdbId: 1429, season: 2, episode: 15 });
    expect(url(r, 'cinesrc')).toBe('https://cinesrc.st/embed/tv/1429?s=2&e=15');
    expect(url(r, 'vidfast')).toContain('/tv/1429/2/15');
    expect(url(r, 'twoembed')).toContain('&s=2&e=15');
    expect(url(r, 'vidsrcme')).toContain('season=2&episode=15');
    expect(url(r, 'megaplay')).toContain('/mal/25777/3/sub');
    expect(url(r, 'vidlink')).toContain('/anime/25777/3/sub');
  });

  it('turns TMDB servers off when the season could not be matched', () => {
    const r = resolve(null);
    for (const id of ['cinesrc', 'vidfast', 'vidcore', 'twoembed', 'vidsrcme', 'vidsrcto', 'vidsrcsh']) {
      expect(url(r, id)).toBeNull();
    }
    expect(r.providers.find((p) => p.id === 'cinesrc')?.reason).toContain('this season');
    expect(url(r, 'megaplay')).toBeTruthy();
    expect(url(r, 'vidlink')).toBeTruthy();
  });
});
