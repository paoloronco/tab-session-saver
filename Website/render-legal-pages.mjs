import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
// Reuse the site's existing Markdown renderer at build time, so legal text needs no browser JavaScript.
const source=read('site.js');
const renderer=source.slice(source.indexOf('function escapeHtml'),source.indexOf('function docFromLocation'));
assert(renderer.startsWith('function escapeHtml')&&renderer.includes('function renderMarkdown'));
const render=markdown=>vm.runInNewContext(renderer+'\nrenderMarkdown(markdown)',{markdown},{timeout:1000});
const docs=[
  {key:'privacy',label:'Privacy',title:'Tabs Session Saver Privacy Policy',file:'privacy-policy.md',route:'/privacy',description:'How Tabs Session Saver accesses, uses, stores and shares data, including optional Google Sign-In and Cloud Sync.'},
  {key:'terms',label:'Terms',title:'Tabs Session Saver Terms of Service',file:'terms-of-service.md',route:'/terms',description:'Terms for using the Tabs Session Saver extension and its optional services.'},
  {key:'oauth',label:'OAuth',title:'Tabs Session Saver Google Sign-In Disclosure',file:'oauth-app-disclosure.md',route:'/oauth-disclosure',description:'What Google Sign-In authorizes for optional Cloud Sync and how account information is used.'},
  {key:'deletion',label:'Deletion',title:'Tabs Session Saver Data Deletion',file:'data-deletion-instructions.md',route:'/data-deletion',description:'How to delete local sessions and request deletion of Cloud Sync or newsletter data.'},
];
const template=read('privacy.html');
for(const doc of docs){
  const markdown=read('legal/'+doc.file).replace(/^# [^\n]+\n+/,'');
  const content=render(markdown);
  const nav='<nav class="legal-tabs" aria-label="Legal documents">\n'+docs.map(d=>`        <a href="${d.route}"${d.key===doc.key?' aria-current="page"':''}>${d.label}</a>`).join('\n')+'\n      </nav>';
  let html=template.replace(/<title>.*?<\/title>/,`<title>${doc.title}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/,`<meta name="description" content="${doc.description}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/,`<link rel="canonical" href="https://tabsessionsaver.paoloronco.it${doc.route}" />`)
    .replace(/\s*<script src="site\.js" defer><\/script>/,'')
    .replace(/<section class="page-hero legal-hero">[\s\S]*?<\/section>/,`<section class="page-hero legal-hero"><div class="page-hero-inner"><p class="eyebrow">Tabs Session Saver · Legal</p><h1>${doc.title}</h1><p>${doc.description}</p></div></section>`)
    .replace(/<(?:div|nav) class="legal-tabs"[\s\S]*?<\/(?:div|nav)>/,nav)
    .replace(/<article id="legal-document"[^>]*>[\s\S]*?<\/article>/,`<article id="legal-document" class="legal-document">\n${content}\n      </article>`);
  assert(!html.includes('Loading legal document')&&!html.includes('script src="site.js"'));
  assert(html.includes('aria-current="page"')&&html.includes('<h1>'+doc.title+'</h1>'));
  if(doc.key==='privacy')assert(html.includes('Google API Services User Data Policy')&&html.includes('Cloudflare D1')&&html.includes('info@paoloronco.it'));
  fs.writeFileSync(path.join(root,doc.route.slice(1)+'.html'),html);
  if(doc.key==='privacy')fs.writeFileSync(path.join(root,'legal.html'),html);
}
console.log('Rendered and checked four standalone legal pages and the legal center.');
