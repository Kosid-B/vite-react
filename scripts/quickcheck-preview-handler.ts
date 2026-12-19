import type { IncomingMessage, ServerResponse } from 'node:http';
import { calcPageHtml } from '../src/lib/calcPage';
import { blogPostHtml } from '../src/lib/seoData';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const host = process.env.VERCEL_URL ?? '';
  if (process.env.VERCEL_ENV !== 'preview' || !/^[a-z0-9-]+\.vercel\.app$/.test(host)) {
    res.statusCode = 404;
    res.end();
    return;
  }

  const origin = 'https://' + host;
  const url = new URL(req.url ?? '/', origin);
  const article = url.pathname === '/blog/pricing-no-loss' || url.searchParams.get('view') === 'article';
  url.searchParams.delete('view');
  const html = article ? blogPostHtml(origin, 'pricing-no-loss') : calcPageHtml(origin, url.search);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(html);
}
