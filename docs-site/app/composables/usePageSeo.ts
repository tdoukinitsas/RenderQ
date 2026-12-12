import seo from '../data/seo.json';

// Search, social and AI metadata for one page.
export type PageKey = keyof typeof seo.pages;

interface SeoPage {
  path: string;
  og: string;
  title: string;
  socialTitle: string;
  description: string;
  imageAlt: string;
  published?: string;
}

const { site } = seo;
const WEBSITE_ID = `${site.url}#website`;
const APP_ID = `${site.url}#software`;
const AUTHOR = { '@type': 'Person', name: site.author.name, url: site.author.url };

const crumbs = (items: [string, string][]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

function schemaFor(key: PageKey, page: SeoPage, version: string) {
  const url = site.url + page.path;
  const image = `${site.url}og/${page.og}.jpg`;
  const whatsNew = site.url + seo.pages.whatsNew.path;

  if (key === 'home') {
    return [
      { '@type': 'WebSite', '@id': WEBSITE_ID, url: site.url, name: site.name, description: page.description, inLanguage: 'en' },
      {
        '@type': 'SoftwareApplication',
        '@id': APP_ID,
        name: site.name,
        url: site.url,
        description: site.summary,
        applicationCategory: 'MultimediaApplication',
        applicationSubCategory: 'Render queue',
        operatingSystem: 'Windows 10, Windows 11, macOS 10.15 or later, Linux',
        softwareVersion: version,
        downloadUrl: site.releases,
        releaseNotes: whatsNew,
        screenshot: `${site.url}screenshots/main.webp`,
        image,
        license: site.license,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: seo.features,
        author: AUTHOR,
        sameAs: [site.repo],
      },
      {
        '@type': 'FAQPage',
        '@id': `${site.url}#faq`,
        url,
        mainEntity: seo.faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
    ];
  }

  if (key === 'whatsNew') {
    return [
      { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: page.title, description: page.description, isPartOf: { '@id': WEBSITE_ID }, about: { '@id': APP_ID }, inLanguage: 'en' },
      crumbs([[site.name, site.url], ["What's New", url]]),
    ];
  }

  return [
    {
      '@type': 'TechArticle',
      '@id': `${url}#article`,
      url,
      mainEntityOfPage: url,
      headline: page.title,
      description: page.description,
      image,
      author: AUTHOR,
      ...(page.published ? { datePublished: page.published } : {}),
      about: { '@type': 'SoftwareApplication', name: site.name, url: site.url, applicationCategory: 'MultimediaApplication', operatingSystem: 'Windows, macOS, Linux' },
      isPartOf: { '@type': 'WebSite', name: site.name, url: site.url },
      inLanguage: 'en',
    },
    crumbs([[site.name, site.url], ["What's New", whatsNew], [page.socialTitle.split(':')[0]!, url]]),
  ];
}

export const usePageSeo = (key: PageKey) => {
  const { version } = useSite();
  const page: SeoPage = seo.pages[key];
  const url = site.url + page.path;
  const image = `${site.url}og/${page.og}.jpg`;

  useHead({
    title: page.title,
    link: [{ rel: 'canonical', href: url }],
    script: [{
      key: 'structured-data',
      type: 'application/ld+json',
      // Escaped so nothing in the data can close the script tag early.
      innerHTML: JSON.stringify({ '@context': 'https://schema.org', '@graph': schemaFor(key, page, version) }).replace(/</g, '\\u003c'),
    }],
  });

  useSeoMeta({
    description: page.description,
    author: site.author.name,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
    ogSiteName: site.name,
    ogType: key === 'home' || key === 'whatsNew' ? 'website' : 'article',
    ogLocale: 'en_GB',
    ogUrl: url,
    ogTitle: page.socialTitle,
    ogDescription: page.description,
    ogImage: image,
    ogImageSecureUrl: image,
    ogImageType: 'image/jpeg',
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageAlt: page.imageAlt,
    twitterCard: 'summary_large_image',
    twitterTitle: page.socialTitle,
    twitterDescription: page.description,
    twitterImage: image,
    twitterImageAlt: page.imageAlt,
  });
};
