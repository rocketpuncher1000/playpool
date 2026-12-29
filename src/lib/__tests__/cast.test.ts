import { describe, expect, it, vi } from 'vitest';
import { castGuideFor } from '../cast';

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const SAFARI_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0';

describe('castGuideFor', () => {
  it('points desktop Chrome/Edge at the browser cast menu', () => {
    const g = castGuideFor(CHROME_WIN);
    expect(g.title).toMatch(/Cast this tab/);
    expect(g.steps.join(' ')).toMatch(/Cast tab/);
  });
  it('points Android (PWA and app) at Quick Settings', () => {
    expect(castGuideFor(CHROME_ANDROID).steps.join(' ')).toMatch(/Quick Settings/);
    expect(castGuideFor(CHROME_ANDROID, 5, true).steps.join(' ')).toMatch(/Quick Settings/);
    expect(castGuideFor(CHROME_ANDROID).steps.join(' ')).toMatch(/Chrome menu/);
    expect(castGuideFor(CHROME_ANDROID, 5, true).steps.join(' ')).not.toMatch(/Chrome menu/);
  });
  it('uses AirPlay on iPhone, iPad (desktop UA) and Safari', () => {
    expect(castGuideFor(SAFARI_IOS).title).toMatch(/AirPlay/);
    expect(castGuideFor(SAFARI_MAC, 5).title).toMatch(/AirPlay/); // iPadOS reports a Mac UA with touch
    expect(castGuideFor(SAFARI_MAC, 0).title).toMatch(/AirPlay/);
  });
  it('does not send Firefox users to a menu that does not exist', () => {
    expect(castGuideFor(FIREFOX).steps.join(' ')).toMatch(/no built-in cast/i);
  });
});

describe('startCast', () => {
  const load = async (native: boolean, opened: boolean) => {
    vi.resetModules();
    vi.doMock('../native', () => ({ isNative: () => native, openNativeCastSettings: async () => opened }));
    return (await import('../cast')).startCast;
  };
  const video = (remote?: { prompt: () => Promise<void> }, extra: object = {}) => ({ remote, ...extra }) as unknown as HTMLVideoElement;
  const domError = (name: string) => new DOMException('x', name);

  it('shows the browser picker when the video supports Remote Playback', async () => {
    const startCast = await load(false, false);
    expect(await startCast(video({ prompt: async () => undefined }))).toBe('picker');
  });
  it('treats a dismissed picker as cancelled, not as a reason to show steps', async () => {
    const startCast = await load(false, false);
    expect(await startCast(video({ prompt: async () => { throw domError('NotAllowedError'); } }))).toBe('cancelled');
  });
  it('falls back when the stream cannot be remote-played (MSE sources)', async () => {
    const startCast = await load(false, false);
    expect(await startCast(video({ prompt: async () => { throw domError('NotSupportedError'); } }))).toBe('manual');
  });
  it('uses AirPlay on Safari', async () => {
    const startCast = await load(false, false);
    let shown = 0;
    expect(await startCast(video(undefined, { webkitShowPlaybackTargetPicker: () => { shown++; } }))).toBe('picker');
    expect(shown).toBe(1);
  });
  it('opens the system Cast screen in the Android app for embeds', async () => {
    const startCast = await load(true, true);
    expect(await startCast(null)).toBe('system');
  });
  it('shows manual steps when the device has no Cast screen', async () => {
    const startCast = await load(true, false);
    expect(await startCast(null)).toBe('manual');
    const web = await load(false, false);
    expect(await web(null)).toBe('manual');
  });
  it('skips the picker for videos that opt out of remote playback', async () => {
    const startCast = await load(true, true);
    expect(await startCast(video({ prompt: async () => undefined }, { disableRemotePlayback: true }))).toBe('system');
  });
});
