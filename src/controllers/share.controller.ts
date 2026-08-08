import { Request, Response } from 'express';
import { Venue } from '../models/Venue.model';
import { asyncHandler } from '../utils/asyncHandler';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

// Public landing page for shared venue links (https://eturf.app/v/:venueId).
// Attempts to hand off to the app via the eturf:// scheme; falls back to a
// "not on the app stores yet" message since the app isn't published yet.
export const renderVenueShare = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findById(req.params.venueId).select('name address coverImage').lean();

  if (!venue) {
    res.status(404).send('<!doctype html><html><body><h1>Venue not found</h1></body></html>');
    return;
  }

  const name = escapeHtml(venue.name);
  const address = escapeHtml(venue.address);
  const image = venue.coverImage ?? '';
  const deepLink = `eturf://v/${venue._id}`;

  res.type('html').send(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${name} — Eturf</title>
<meta property="og:title" content="${name} — Eturf" />
<meta property="og:description" content="${address}. Book your slot now on Eturf." />
${image ? `<meta property="og:image" content="${image}" />` : ''}
<style>
  body { font-family: -apple-system, Roboto, sans-serif; background: #F5F6F7; margin: 0; padding: 24px; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .card { background: #fff; border-radius: 20px; overflow: hidden; max-width: 360px; box-shadow: 0 8px 24px rgba(0,0,0,0.08); }
  .card img { width: 100%; height: 180px; object-fit: cover; display: block; }
  .card .body { padding: 20px; }
  .card h1 { font-size: 20px; margin: 0 0 4px; color: #1A202C; }
  .card p { font-size: 14px; color: #718096; margin: 0 0 16px; }
  .btn { display: block; text-align: center; background: #1A6B3A; color: #fff; text-decoration: none; padding: 14px; border-radius: 12px; font-weight: 600; }
  .hint { text-align: center; font-size: 12px; color: #A0AEC0; margin-top: 12px; margin-bottom: 0; }
</style>
</head>
<body>
  <div class="card">
    ${image ? `<img src="${image}" alt="${name}" />` : ''}
    <div class="body">
      <h1>${name}</h1>
      <p>${address}</p>
      <a class="btn" href="${deepLink}">Open in Eturf App</a>
      <p class="hint">Don't have the app yet? We're not on the App Store / Google Play just yet — check back soon.</p>
    </div>
  </div>
  <script>
    // Best-effort auto-open if the app is installed. No-op (stays on this page) if not.
    window.location.href = "${deepLink}";
  </script>
</body>
</html>`);
});
