import { isNative, openNativeCastSettings } from './native';

/**
 * Casting to a TV from a web page.
 *
 * Most of PlayPool's playback is a third-party player inside a cross-origin iframe. A page can't reach into
 * that player, hand its stream to a Chromecast or AirPlay receiver, or even read its URL, so for those the only
 * route that works for every server is mirroring the screen/tab, which the OS or browser has to start.
 * What the app can do is take the viewer straight to the right place:
 *   1. HLS.js Direct plays in a <video> PlayPool owns: ask the browser for its Remote Playback picker
 *      (Chromecast in Chrome/Edge, AirPlay in Safari).
 *   2. In the Android app, open the system "Cast screen" panel (Chromecast, Smart View, Miracast).
 *   3. Anywhere else, show the exact steps for that browser/OS.
 */

export type CastOutcome =
  /** A browser cast/AirPlay picker was shown for the video. */
  | 'picker'
  /** The picker was shown and dismissed. */
  | 'cancelled'
  /** Android's system Cast screen was opened. */
  | 'system'
  /** Nothing programmatic is possible here; show the manual steps. */
  | 'manual';

interface RemotePlaybackLike {
  prompt(): Promise<void>;
}
type CastableVideo = HTMLVideoElement & {
  remote?: RemotePlaybackLike;
  webkitShowPlaybackTargetPicker?: () => void;
};

/** Remote Playback / AirPlay results that mean "this video can't be cast", as opposed to "user said no". */
const UNSUPPORTED_ERRORS = new Set(['NotSupportedError', 'NotFoundError', 'InvalidStateError', 'TypeError', 'SecurityError']);

async function promptForVideo(video: CastableVideo): Promise<'picker' | 'cancelled' | 'unsupported'> {
  if (video.disableRemotePlayback) return 'unsupported';
  if (video.remote && typeof video.remote.prompt === 'function') {
    try {
      await video.remote.prompt();
      return 'picker';
    } catch (error) {
      const name = error instanceof DOMException || error instanceof Error ? error.name : '';
      return UNSUPPORTED_ERRORS.has(name) ? 'unsupported' : 'cancelled';
    }
  }
  if (typeof video.webkitShowPlaybackTargetPicker === 'function') {
    video.webkitShowPlaybackTargetPicker();
    return 'picker';
  }
  return 'unsupported';
}

/** Must be called from a click/tap handler: browsers only allow the cast picker on a user gesture. */
export async function startCast(video: HTMLVideoElement | null): Promise<CastOutcome> {
  if (video) {
    const result = await promptForVideo(video as CastableVideo);
    if (result !== 'unsupported') return result;
  }
  if (isNative() && (await openNativeCastSettings())) return 'system';
  return 'manual';
}

export interface CastGuideContent {
  title: string;
  steps: string[];
  note?: string;
}

/** Step-by-step instructions for the platform's own cast control. Pure so it can be tested. */
export function castGuideFor(userAgent: string, maxTouchPoints = 0, native = false): CastGuideContent {
  const ua = userAgent.toLowerCase();
  const android = ua.includes('android');
  const ios = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && maxTouchPoints > 1);
  const note = 'Keep PlayPool open on this screen while you watch. Rotate to landscape or use full screen for the best picture.';

  if (android) {
    return {
      title: 'Cast to your TV',
      steps: native
        ? [
            'Open Quick Settings (swipe down twice from the top).',
            'Tap Cast, Smart View or Screen cast.',
            'Choose your TV, then return to PlayPool and press play.',
          ]
        : [
            'Open Quick Settings (swipe down twice) and tap Cast, Smart View or Screen cast, or use the Chrome menu → Cast.',
            'Choose your TV.',
            'Return to PlayPool and press play.',
          ],
      note,
    };
  }
  if (ios) {
    return {
      title: 'AirPlay to your TV',
      steps: [
        'Open Control Center (swipe down from the top-right corner).',
        'Tap Screen Mirroring and choose your Apple TV or AirPlay-enabled TV.',
        'Return to PlayPool and press play.',
      ],
      note,
    };
  }
  if (ua.includes('firefox')) {
    return {
      title: 'Cast from your computer',
      steps: [
        'Firefox has no built-in cast. Open PlayPool in Chrome or Edge to cast a tab, or use your TV’s or OS’s screen-mirroring.',
        'On Windows press Win + K; on macOS use Control Center → Screen Mirroring.',
      ],
    };
  }
  if (ua.includes('safari') && !ua.includes('chrome') && !ua.includes('chromium') && !ua.includes('edg/')) {
    return {
      title: 'AirPlay to your TV',
      steps: [
        'Open Control Center and choose Screen Mirroring, then pick your Apple TV or AirPlay-enabled TV.',
        'Return to PlayPool and press play.',
      ],
      note,
    };
  }
  return {
    title: 'Cast this tab to your TV',
    steps: [
      'Open the browser menu (⋮ in Chrome, … in Edge) and choose Cast, save and share → Cast… (Edge: More tools → Cast media to device).',
      'Pick your TV or Chromecast. If asked for a source, choose Cast tab.',
      'Press play in PlayPool; the picture and sound appear on the TV.',
    ],
    note,
  };
}
