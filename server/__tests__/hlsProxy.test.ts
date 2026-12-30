import { Readable } from 'node:stream';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const upstream = vi.hoisted(() => ({ status: 200, type: '', chunks: [] as Buffer[] }));

vi.mock('../security/safeFetch.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../security/safeFetch.js')>()),
  safeRequest: async (url: string) => ({
    status: upstream.status,
    headers: { 'content-type': upstream.type },
    stream: Readable.from(upstream.chunks, { objectMode: false }),
    url,
  }),
}));

const { createApp } = await import('../app.js');

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

function relay(path: string, type: string, chunks: Array<string | Buffer>, status = 200) {
  Object.assign(upstream, { type, status, chunks: chunks.map((c) => Buffer.from(c)) });
  return fetch(`${base}/api/hls/proxy?url=${encodeURIComponent(`https://cdn.example.com/v/${path}`)}`);
}

describe('HLS relay', () => {
  it('rewrites a playlist that is named and typed as an image', async () => {
    // Split inside the #EXTM3U marker, as a network read may.
    const res = await relay('playlist.jpg', 'image/jpeg', ['#EXT', 'M3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\nseg_000.jpg\n']);
    expect(res.headers.get('content-type')).toContain('mpegurl');
    const text = await res.text();
    expect(text).toContain(`URI="/api/hls/proxy?url=${encodeURIComponent('https://cdn.example.com/v/init.mp4')}`);
    expect(text).toContain(`/api/hls/proxy?url=${encodeURIComponent('https://cdn.example.com/v/seg_000.jpg')}`);
  });

  it('passes a media segment through byte for byte', async () => {
    const chunks = [Buffer.from([0x47, 0x40]), Buffer.alloc(70_000, 7), Buffer.from([1, 2, 3])];
    const res = await relay('seg_000.jpg', 'image/jpeg', chunks);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.concat(chunks))).toBe(true);
  });

  it('passes through a body shorter than the marker', async () => {
    const res = await relay('key.bin', 'application/octet-stream', ['abc']);
    expect(await res.text()).toBe('abc');
  });

  it('does not treat a byte range as a playlist', async () => {
    const res = await relay('video.mp4', 'video/mp4', ['#EXTM3U\nraw'], 206);
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('#EXTM3U\nraw');
  });

  it('still rejects a declared playlist that is not one', async () => {
    const res = await relay('master.m3u8', 'application/vnd.apple.mpegurl', ['<html>blocked</html>']);
    expect(res.status).toBe(502);
  });
});
