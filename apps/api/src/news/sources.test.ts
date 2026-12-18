import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed } from './sources';

const feed = { name: 'Example', url: 'https://example.com/rss', lang: 'en', tier: 'high' as const };

test('parses RSS 2.0 items with media and HTML descriptions', () => {
  const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>X</title>
    <item><title>Laurent joins Harbor City</title><link>https://example.com/a</link><description>&lt;p&gt;The &lt;b&gt;deal&lt;/b&gt; is done&lt;/p&gt;</description>
      <pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate><media:content url="https://img.example.com/a.jpg" medium="image"/></item>
    <item><title>No link</title></item>
    <item><title>Second</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;
  const items = parseFeed(xml, feed);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://example.com/a');
  assert.equal(items[0].summary, 'The deal is done');
  assert.equal(items[0].imageUrl, 'https://img.example.com/a.jpg');
  assert.equal(items[0].publishedAt.toISOString(), '2026-12-18T10:00:00.000Z');
  assert.equal(items[0].source, 'Example');
});

test('parses Atom entries', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">Kingsmoor linked with striker</title>
    <link rel="alternate" href="https://example.com/b"/><updated>2026-12-17T08:00:00Z</updated><summary>Talks have started.</summary></entry></feed>`;
  const [a] = parseFeed(xml, feed);
  assert.equal(a.url, 'https://example.com/b');
  assert.equal(a.title, 'Kingsmoor linked with striker');
  assert.equal(a.summary, 'Talks have started.');
});
