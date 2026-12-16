import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ProductDetail from '../../../components/site/product-detail';
import FeatureDetail from '../../../components/site/feature-detail';
import { findLandingProduct, landingProducts } from '../../../lib/landing-products';
import { findLandingFeature, landingFeatures } from '../../../lib/landing-features';
import '../../landing-v2.css';
import { siteOrigin } from '../../../lib/site-origin';

type ProductParams = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return [...landingProducts, ...landingFeatures].map(product => ({ slug: product.slug })); }
export async function generateMetadata({ params }: ProductParams): Promise<Metadata> {
  const slug = (await params).slug;
  const product = findLandingProduct(slug) ?? findLandingFeature(slug);
  if (!product) notFound();
  return { title: `${product.title} — Rentia`, description: product.description, alternates: { canonical: `${siteOrigin()}/producto/${product.slug}` } };
}
export default async function ProductDetailPage({ params }: ProductParams) {
  const { slug } = await params;
  if (findLandingProduct(slug)) return <ProductDetail slug={slug}/>;
  if (findLandingFeature(slug)) return <FeatureDetail slug={slug}/>;
  notFound();
}
