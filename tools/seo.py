#!/usr/bin/env python3
"""Adds (or refreshes) the share-preview and search tags in every page's <head>:
canonical link, Open Graph (WhatsApp, Facebook, LinkedIn, Instagram DMs) and Twitter/X card.
The home and contact pages also get the business details Google reads (LocalBusiness structured data).
Also writes sitemap.xml and robots.txt, so Google finds every page.
Title and description come from the page's own <title> and meta description.
WhatsApp, Facebook and LinkedIn get the small square assets/og/thumb.png (compact preview);
X gets the wide assets/og/<page>.png (or index.png).

    python3 tools/seo.py           # update all pages
    python3 tools/seo.py --check   # fail if any page is out of date (used in CI)
"""
import html, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://makemeproto.com/"
START, END = "<!-- @seo -->", "<!-- @end-seo -->"
SKIP = {"404.html"}
NO_INDEX = {"404.html", "product.html", "cart.html", "wishlist.html", "checkout.html", "order-success.html", "review.html"}   # product.html only works with a product in the address

# Google Maps listing of MakeMeProto (the Business Profile's map link; g.page is its short link).
MAPS = "https://maps.google.com/?cid=7007942026395775734"
GPAGE = "https://g.page/r/Cfby2bEkNkFhEAI"
# Cities we deliver to: named in the business details and on the Ahmedabad page, for "3D printing in <city>" searches.
CITIES = ["Ahmedabad", "Gandhinagar", "Vadodara", "Surat", "Rajkot", "Mehsana", "Anand", "Bhavnagar"]

# What Google shows about the business. Keep it the same as the Google Business Profile.
BUSINESS = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": SITE + "#business",
    "name": "MakeMeProto",
    "alternateName": ["makemeproto", "Make Me Proto", "MakeMeProto 3D Printing", "MakeMeProto Ahmedabad", "makemeproto.com", "MakeMyProto"],
    "description": "3D design and 3D printing in Ahmedabad: prototypes, replacement parts, custom gifts, student projects and ready-made prints, delivered across India.",
    "url": SITE,
    "logo": SITE + "assets/brand/makemeproto-icon-4k.png",
    "image": SITE + "assets/og/index.png",
    "telephone": "+91-84870-72210",
    "email": "contact@makemeproto.com",
    "address": {"@type": "PostalAddress", "addressLocality": "Ahmedabad", "addressRegion": "Gujarat", "addressCountry": "IN"},
    # the Google Maps listing (Business Profile), so Google ties the website to the map pin and the reviews
    "hasMap": MAPS,
    "areaServed": [{"@type": "City", "name": c, "containedInPlace": {"@type": "State", "name": "Gujarat"}} for c in CITIES]
                  + [{"@type": "State", "name": "Gujarat"}, {"@type": "Country", "name": "India"}],
    "parentOrganization": {"@id": SITE + "#org"},
    "priceRange": "₹300+",
    # Every public profile of the business, so Google links them to this one business.
    # Add the IndiaMART and TradeIndia company pages here once those sites publish them.
    "sameAs": [
        MAPS,
        GPAGE,
        "https://www.instagram.com/makemeproto",
        "https://www.linkedin.com/company/makemeproto",
        "https://www.facebook.com/makemeproto",
        "https://www.justdial.com/Mehsana/Makemeproto/9999P2762-2762-261121153635-I1P3_BZDET",
    ],
    "knowsAbout": ["3D printing", "3D modeling", "CAD design", "Rapid prototyping", "Product design", "PLA", "PETG", "ABS", "TPU"],
    "openingHoursSpecification": [{"@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], "opens": "10:00", "closes": "19:00"}],
    "hasOfferCatalog": {"@type": "OfferCatalog", "name": "3D design and printing services", "itemListElement": [
        {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "3D printing service"},
         "priceSpecification": {"@type": "UnitPriceSpecification", "price": 5, "priceCurrency": "INR", "unitText": "per gram (PLA)"}},
        {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Rapid prototyping"},
         "priceSpecification": {"@type": "PriceSpecification", "minPrice": 300, "priceCurrency": "INR"}},
        {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "3D CAD modeling"},
         "priceSpecification": {"@type": "UnitPriceSpecification", "price": 300, "priceCurrency": "INR", "unitText": "per hour"}},
    ]},
}
LD_PAGES = {"index", "contact"}
GEO_PAGES = {"index", "contact", "3d-printing-ahmedabad"}

# The brand itself (logo, founders, profiles): what Google uses for the brand panel when someone searches "makemeproto".
ORG = {"@context": "https://schema.org", "@type": "Organization", "@id": SITE + "#org", "name": "MakeMeProto",
       "alternateName": ["makemeproto", "Make Me Proto", "MakeMyProto"], "url": SITE,
       "logo": {"@type": "ImageObject", "url": SITE + "assets/brand/makemeproto-icon-4k.png"},
       "description": "MakeMeProto is a 3D design and 3D printing studio in Ahmedabad, Gujarat, India.",
       "email": "contact@makemeproto.com", "foundingLocation": {"@type": "Place", "name": "Ahmedabad, Gujarat, India"},
       "founder": [{"@type": "Person", "name": "Deepak Dadheech"}, {"@type": "Person", "name": "Bal Krishan Swami"}],
       "contactPoint": [{"@type": "ContactPoint", "telephone": "+91-84870-72210", "contactType": "customer service", "areaServed": "IN",
                         "availableLanguage": ["English", "Hindi", "Gujarati"]}],
       "sameAs": [MAPS, GPAGE, "https://www.instagram.com/makemeproto", "https://www.linkedin.com/company/makemeproto", "https://www.facebook.com/makemeproto"]}

# Tells Google the site's name, so results show "MakeMeProto" above the address (home page only), plus a search box for the shop.
WEBSITE = {"@context": "https://schema.org", "@type": "WebSite", "name": "MakeMeProto", "alternateName": ["makemeproto", "Make Me Proto", "makemeproto.com", "MakeMyProto"],
           "url": SITE, "publisher": {"@id": SITE + "#org"},
           "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint", "urlTemplate": SITE + "shop.html?q={search_term_string}"},
                               "query-input": "required name=search_term_string"}}


# Pages that answer questions get FAQ structured data, read from their own <details><summary> blocks.
FAQ_PAGES = {"guide", "custom-3d-printing", "3d-printing-ahmedabad",
             "3d-printing-cost-india", "how-to-get-a-prototype-made", "3d-printing-for-college-projects"}
# Guide articles: reachable from links inside the site and from Google, but not in the menu or footer.
ARTICLES = {"3d-printing-cost-india": "2026-12-15", "how-to-get-a-prototype-made": "2026-12-15", "3d-printing-for-college-projects": "2026-12-15"}
# Landing pages also say what the service is, who offers it and where.
SERVICE = {
    "custom-3d-printing": ("Custom 3D printing", {"@type": "Country", "name": "India"}),
    "3d-printing-ahmedabad": ("3D printing service in Ahmedabad and Gujarat", [{"@type": "City", "name": c} for c in CITIES] + [{"@type": "State", "name": "Gujarat"}]),
}


def strip(s):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", s)).split())


def faq_ld(page_html):
    qa = re.findall(r"<summary>(.*?)</summary>\s*<div class=\"faq__a\">(.*?)</div>", page_html, re.S)
    return {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": strip(q), "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in qa]}


def service_ld(key, desc):
    name, area = SERVICE[key]
    return {"@context": "https://schema.org", "@type": "Service", "name": name, "serviceType": "3D printing", "description": desc,
            "provider": {"@id": SITE + "#business"}, "areaServed": area, "url": SITE + key + ".html",
            "offers": {"@type": "Offer", "priceCurrency": "INR", "priceSpecification": {"@type": "UnitPriceSpecification", "price": 5, "priceCurrency": "INR", "unitText": "per gram (PLA)"}}}


def article_ld(key, title, desc):
    h1 = title.split(" | ")[0]
    return {"@context": "https://schema.org", "@type": "Article", "headline": html.unescape(h1), "description": desc,
            "datePublished": ARTICLES[key], "dateModified": ARTICLES[key], "inLanguage": "en-IN",
            "author": {"@id": SITE + "#business"}, "publisher": {"@id": SITE + "#business"},
            "mainEntityOfPage": SITE + key + ".html", "image": SITE + "assets/og/index.png"}


def is_verification(page):
    """Google Search Console's ownership file (googleXXXX.html): must stay exactly as Google gave it."""
    return re.fullmatch(r"google[0-9a-f]+\.html", page.name) is not None


def block(page, page_html):
    title = re.search(r"<title>(.*?)</title>", page_html, re.S).group(1).strip()
    desc = re.search(r'<meta name="description" content="([^"]*)">', page_html).group(1)
    key = page.stem
    url = SITE + ("" if key == "index" else page.name)
    img = key if (ROOT / "assets/og" / f"{key}.png").exists() else "index"
    return "\n".join([
        START,
    ] + ([] if key == "product" else [f'  <link rel="canonical" href="{url}">']) + [   # product.html: shop.js sets each product's own address
        '  <meta property="og:type" content="website">',
        '  <meta property="og:site_name" content="MakeMeProto">',
        '  <meta property="og:locale" content="en_IN">',
        f'  <meta property="og:title" content="{title}">',
        f'  <meta property="og:description" content="{desc}">',
    ] + ([] if key == "product" else [f'  <meta property="og:url" content="{url}">']) + [
        f'  <meta property="og:image" content="{SITE}assets/og/thumb.png">',
        '  <meta property="og:image:width" content="256">',
        '  <meta property="og:image:height" content="256">',
        '  <meta property="og:image:alt" content="MakeMeProto">',
        '  <meta name="twitter:card" content="summary_large_image">',
        f'  <meta name="twitter:image" content="{SITE}assets/og/{img}.png">',
        '  <meta name="theme-color" content="#FF5A1F">',
    ] + (['  <meta name="geo.region" content="IN-GJ">', '  <meta name="geo.placename" content="Ahmedabad, Gujarat, India">'] if key in GEO_PAGES else [])
      + ([f'  <script type="application/ld+json">{json.dumps(ORG, ensure_ascii=False)}</script>'] if key == "index" else [])
      + ([f'  <script type="application/ld+json">{json.dumps(BUSINESS, ensure_ascii=False)}</script>'] if key in LD_PAGES else [])
      + ([f'  <script type="application/ld+json">{json.dumps(WEBSITE, ensure_ascii=False)}</script>'] if key == "index" else [])
      + ([f'  <script type="application/ld+json">{json.dumps(service_ld(key, html.unescape(desc)), ensure_ascii=False)}</script>'] if key in SERVICE else [])
      + ([f'  <script type="application/ld+json">{json.dumps(article_ld(key, title, html.unescape(desc)), ensure_ascii=False)}</script>'] if key in ARTICLES else [])
      + ([f'  <script type="application/ld+json">{json.dumps(faq_ld(page_html), ensure_ascii=False)}</script>'] if key in FAQ_PAGES else []) + [
        "  " + END,
    ])


def site_files():
    """sitemap.xml and robots.txt, made from the pages that exist."""
    pages = [p for p in sorted(ROOT.glob("*.html")) if p.name not in NO_INDEX and not is_verification(p)]
    pages.sort(key=lambda p: (p.stem != "index", p.stem))
    locs = [SITE + ('' if p.stem == 'index' else p.name) for p in pages]
    # Product pages only exist once shop.js loads a product, so Google learns them from this list.
    # tools/product-pages.txt: one shop/<name>.html per line. The deploy workflow rebuilds the product part of the sitemap from the live shop.
    listed = ROOT / "tools" / "product-pages.txt"
    if listed.exists():
        locs += [SITE + line.strip() for line in listed.read_text().splitlines() if line.strip()]
    urls = "\n".join(f"  <url><loc>{html.escape(u)}</loc></url>" for u in locs)
    sitemap = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n'
    robots = f"User-agent: *\nAllow: /\nDisallow: /backend/\n\nSitemap: {SITE}sitemap.xml\n"
    return {"sitemap.xml": sitemap, "robots.txt": robots}


def main():
    check = "--check" in sys.argv
    stale = []
    for page in sorted(ROOT.glob("*.html")):
        if page.name in SKIP or is_verification(page):
            continue
        html = page.read_text()
        new_block = block(page, html)
        if START in html:
            new = re.sub(re.escape(START) + r".*?" + re.escape(END), new_block, html, flags=re.S)
        else:
            new = re.sub(r'(<meta name="description" content="[^"]*">)', r"\1\n  " + new_block.replace("\\", "\\\\"), html, count=1)
        if new != html:
            stale.append(page.name)
            if not check:
                page.write_text(new)
    for name, text in site_files().items():
        f = ROOT / name
        if not f.exists() or f.read_text() != text:
            stale.append(name)
            if not check:
                f.write_text(text)
    if check and stale:
        print("Share tags out of date in:", ", ".join(stale), "\nRun: python3 tools/seo.py")
        sys.exit(1)
    print(("Checked" if check else "Updated"), "share tags", "" if check else f"({len(stale)} pages changed)")


if __name__ == "__main__":
    main()
