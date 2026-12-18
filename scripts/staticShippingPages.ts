import type { Plugin } from 'vite';
import { canonicalHost, shippingLandingPages } from '../src/utils/shippingLandingPages';

const html = (value: string) => value.replace(/[&<>"']/g, match => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[match] || match);

export function staticShippingPages(): Plugin {
  return {
    name: 'static-shipping-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const template = bundle['index.html'];
      if (template?.type !== 'asset' || typeof template.source !== 'string') return;
      for (const [route, page] of Object.entries(shippingLandingPages)) {
        const title = html(`${page.title} | Zimbabwe Shipping`);
        const description = html(page.description);
        const content = `<main class="mx-auto max-w-3xl space-y-7 px-6 py-20"><h1 class="text-4xl font-bold">${html(page.title)}</h1><p>${description}</p><p><a href="/book">Book a collection</a> · <a href="/pricing">Check pricing</a></p>${page.sections.map(([heading, body]) => `<section><h2 class="text-2xl font-semibold">${html(heading)}</h2><p>${html(body)}</p></section>`).join('')}<a href="/shipping-guidelines">Read the shipping guidelines</a></main>`;
        this.emitFile({ type: 'asset', fileName: `${route.slice(1)}.html`, source: template.source
          .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
          .replace(/(<meta (?:property|name)="(?:og:title|twitter:title)" content=")[^"]*/g, `$1${title}`)
          .replace(/(<meta (?:property|name)="(?:description|og:description|twitter:description)" content=")[^"]*/g, `$1${description}`)
          .replace('</head>', `<link rel="canonical" data-react-helmet="true" href="${canonicalHost}${route}"></head>`)
          .replace('<div id="root"></div>', `<div id="root">${content}</div>`) });
      }
    },
  };
}
