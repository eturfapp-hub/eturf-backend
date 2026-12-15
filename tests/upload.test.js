// ET-039: image sniffing and Cloudinary URL helpers (pure functions).
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { sniffImage, mimeMatchesContent } = require('../src/utils/imageSniff');
process.env.CLOUDINARY_CLOUD_NAME ??= 'demo'; // cloudinaryUrl imports env
process.env.CLOUDINARY_API_KEY ??= 'k'; process.env.CLOUDINARY_API_SECRET ??= 's';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:1/x'; process.env.JWT_SECRET ??= require('crypto').randomBytes(48).toString('hex');
const { isOwnCloudinaryUrl, publicIdFromUrl } = require('../src/utils/cloudinaryUrl');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPG = Buffer.from('ffd8ffe000104a464946', 'hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')]);
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)]);

test('real image signatures are recognised', () => {
  assert.equal(sniffImage(PNG), 'png'); assert.equal(sniffImage(JPG), 'jpeg');
  assert.equal(sniffImage(WEBP), 'webp'); assert.equal(sniffImage(HEIC), 'heic');
});

test('non-images are not: html, svg, gif, php, pdf, zip, empty, truncated', () => {
  for (const s of ['<html><script>alert(1)</script>', '<?xml version="1.0"?><svg onload="x()">', 'GIF89a....', '<?php system($_GET[0]); ?>', '%PDF-1.7', 'PK\u0003\u0004', '']) {
    assert.equal(sniffImage(Buffer.from(s, 'latin1')), null, s);
  }
  assert.equal(sniffImage(PNG.subarray(0, 4)), null);
  assert.equal(sniffImage(Buffer.concat([Buffer.from('RIFF....WAVE')])), null, 'RIFF but not WEBP');
  assert.equal(sniffImage(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(8)])), null, 'mp4 is not an image');
});

test('the claimed MIME type must match the real content', () => {
  assert.ok(mimeMatchesContent('image/png', sniffImage(PNG)));
  assert.ok(mimeMatchesContent('image/heif', sniffImage(HEIC)));
  assert.equal(mimeMatchesContent('image/jpeg', sniffImage(PNG)), false);
  assert.equal(mimeMatchesContent('image/png', null), false);
  assert.equal(mimeMatchesContent('text/html', sniffImage(PNG)), false);
});

test('only images on OUR Cloudinary account are accepted; public ids are derived safely', () => {
  const ok = 'https://res.cloudinary.com/demo/image/upload/v1712345/eturf/venues/abc123.jpg';
  assert.ok(isOwnCloudinaryUrl(ok, 'demo'));
  for (const bad of ['https://res.cloudinary.com/other/image/upload/v1/eturf/venues/a.jpg', 'http://res.cloudinary.com/demo/image/upload/v1/eturf/a.jpg', 'https://evil.example/demo/image/upload/v1/eturf/a.jpg', 'https://res.cloudinary.com.evil.example/demo/image/upload/v1/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '', 'not a url', null, 42]) {
    assert.equal(isOwnCloudinaryUrl(bad, 'demo'), false, String(bad));
  }
  assert.equal(publicIdFromUrl(ok, 'demo'), 'eturf/venues/abc123');
  assert.equal(publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/eturf/avatars/x.png', 'demo'), 'eturf/avatars/x');
  assert.equal(publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/v1/someone-elses-folder/x.jpg', 'demo'), null, 'outside our folder: never delete');
  assert.equal(publicIdFromUrl('https://res.cloudinary.com/other/image/upload/v1/eturf/x.jpg', 'demo'), null);
  assert.equal(publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/v1/eturf/../secret.jpg', 'demo'), null);
});
