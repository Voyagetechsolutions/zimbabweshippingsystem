import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { canonicalHost, shippingLandingPages } from '@/utils/shippingLandingPages';

export default function ShippingLanding() {
  const pathname = useLocation().pathname.replace(/\/$/, '');
  const page = shippingLandingPages[pathname as keyof typeof shippingLandingPages];
  return <>
    <Helmet>
      <title>{page.title} | Zimbabwe Shipping</title>
      <meta name="description" content={page.description} />
      <link rel="canonical" href={`${canonicalHost}${pathname}`} />
    </Helmet>
    <Navbar />
    <main className="mx-auto min-h-[55vh] max-w-3xl space-y-7 px-6 py-20">
      <h1 className="text-4xl font-bold tracking-tight">{page.title}</h1>
      <p className="text-lg text-muted-foreground">{page.description}</p>
      <div className="flex flex-wrap gap-4"><Link className="rounded-lg bg-primary px-5 py-3 text-primary-foreground" to="/book">Book a collection</Link><Link className="my-auto underline" to="/pricing">Check pricing</Link></div>
      {page.sections.map(([heading, body]) => <section key={heading} className="space-y-2 border-t pt-5"><h2 className="text-2xl font-semibold">{heading}</h2><p>{body}</p></section>)}
      <Link className="underline" to="/shipping-guidelines">Read the shipping guidelines</Link>
    </main>
    <Footer />
  </>;
}
