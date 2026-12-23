// Page metadata for public pages. Each public page exports generateMetadata() and returns pageMetadata(...).
// The host owns indexing: robots.txt, sitemap.xml, llms.txt, the X-Robots-Tag header, and the canonical
// tag. This module writes none of those, so the kit and the host cannot disagree about indexing.
import type { Metadata } from 'expo-router/server';

import { appName } from '@/components/ui/shell/nav-items';

type PageMetadataInput = {
  /** The page title, without the app name. */
  title: string;
  /** One or two sentences for search results and link previews. */
  description: string;
  /** Open Graph type. Most pages are "website"; an article page is "article". */
  type?: 'website' | 'article';
  /** Absolute or root-relative image URL for link previews. */
  image?: { url: string; alt: string };
};

/** Title, description, Open Graph, and Twitter card tags. No canonical or robots tags (the host owns them). */
export function pageMetadata({ title, description, type = 'website', image }: PageMetadataInput): Metadata {
  const fullTitle = title === appName ? title : `${title} · ${appName}`;
  return {
    title: fullTitle,
    description,
    openGraph: {
      title: fullTitle,
      description,
      type,
      siteName: appName,
      ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}),
    },
    twitter: { card: image ? 'summary_large_image' : 'summary', title: fullTitle, description },
  };
}

/**
 * JSON for a <script type="application/ld+json"> element. "<" becomes \u003c, so no string in the
 * data can close the script element; ">", "&", U+2028, and U+2029 are escaped as well.
 */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** schema.org FAQPage for a list of questions and answers. */
export function faqJsonLd(items: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({ '@type': 'Question', name: i.question, acceptedAnswer: { '@type': 'Answer', text: i.answer } })),
  };
}

/** schema.org ItemList, for listing pages such as the market. */
export function itemListJsonLd(name: string, items: { name: string; url?: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...(item.url ? { url: item.url } : {}),
    })),
  };
}

/**
 * schema.org Product with one Offer per plan, for a pricing page. `unit` says what the price buys, for example
 * "per user per month, billed yearly": a bare number reads as a one-time price.
 */
export function offersJsonLd(
  product: string,
  plans: { name: string; price: number; currency: string; description?: string; unit?: string }[]
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product,
    offers: plans.map((plan) => ({
      '@type': 'Offer',
      name: plan.name,
      price: plan.price.toFixed(2),
      priceCurrency: plan.currency,
      ...(plan.unit
        ? {
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: plan.price.toFixed(2),
              priceCurrency: plan.currency,
              unitText: plan.unit,
            },
          }
        : {}),
      ...(plan.description ? { description: plan.description } : {}),
    })),
  };
}
