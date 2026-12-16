const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const websiteRoot = path.join(__dirname, '..', 'Website');

function readWebsiteFile(filename) {
  return fs.readFileSync(path.join(websiteRoot, filename), 'utf8');
}

test('direct legal routes serve pre-rendered documents and mark the active page', () => {
  const redirects = readWebsiteFile('_redirects');
  const routeFiles = {
    '/privacy': 'privacy.html',
    '/terms': 'terms.html',
    '/oauth-disclosure': 'oauth-disclosure.html',
    '/data-deletion': 'data-deletion.html'
  };

  for (const [route, filename] of Object.entries(routeFiles)) {
    const html = readWebsiteFile(filename);
    assert.match(redirects, new RegExp(`${route} /${filename} 200`));
    assert.match(html, new RegExp(`https://tabsessionsaver\\.paoloronco\\.it${route}`));
    assert.ok(html.includes(`href="${route}" aria-current="page"`));
    const article = html.match(/<article id="legal-document"[^>]*>([\s\S]*?)<\/article>/);
    assert.ok(article, filename);
    assert.match(article[1], /<h2>[^<]+<\/h2>/, filename);
    assert.match(article[1], /<p>[^<]+/, filename);
    assert.doesNotMatch(html, /Loading legal document|<script src="site\.js"/, filename);
  }
});

test('legal renderer recognizes clean and html legal paths', () => {
  const script = readWebsiteFile('site.js');

  assert.match(script, /path === "\/terms\.html"/);
  assert.match(script, /path === "\/oauth-disclosure\.html"/);
  assert.match(script, /path === "\/data-deletion\.html"/);
});
