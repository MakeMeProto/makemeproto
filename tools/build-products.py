#!/usr/bin/env python3
"""Makes one real web page per shop product, so Google can find and rank each design on its own:
shop/<name>.html (for example shop/moon-lamp.html), with the product's own title, description, photo,
price and Product details for Google written into the page, plus the visible name, price and description.
The page then loads the normal product page script, so visitors get the same interactive page as before.

Products come from the live backend (the same list the Shop shows). The sitemap gets every product page.

    python3 tools/build-products.py                 # into this folder (used by the deploy workflow)
    python3 tools/build-products.py --out DIR       # into another copy of the site (e.g. the test site)
    python3 tools/build-products.py --sample        # use js/shop-sample.js instead of the live backend (test sites)

Runs in .github/workflows/deploy.yml on every push to main and every hour, so a product added in the app
gets its page within the hour. Until then shop/<name>.html falls back to product.html (see 404.html).
"""
import html, json, pathlib, re, subprocess, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://makemeproto.com/"


def esc(s):
    return html.escape(str(s or ""), quote=True)


def slugify(t):
    s = re.sub(r"[^a-z0-9]+", "-", str(t or "").lower()).strip("-")[:60]
    return s or "product"


def page_names(products):
    """The same rule as pageNames() in backend/forms/Code.gs: slug, or slug-<last 4 of id> for a repeat."""
    seen, out = set(), []
    for p in products:
        if p.get("page"):
            out.append(p)
            seen.add(p["page"])
            continue
        base = p.get("slug") or slugify(p.get("title"))
        page = base if base not in seen else f"{base}-{str(p.get('id', ''))[-4:].lower()}"
        seen.add(base)
        out.append({**p, "page": page})
    return out


def live_products():
    main = (ROOT / "js" / "main.js").read_text()
    m = re.search(r'endpoint:\s*"([^"]+)"', main)
    if not m:
        sys.exit("No backend address in js/main.js")
    req = urllib.request.Request(m.group(1), data=json.dumps({"form": "products"}).encode(), headers={"Content-Type": "text/plain;charset=utf-8"})
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.loads(r.read().decode())
    if not d.get("ok"):
        sys.exit("The backend didn't return products")
    return d.get("products") or []


def sample_products():
    js = "global.window={};global.document={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.MMP_SHOP_SAMPLE))"
    out = subprocess.run(["node", "-e", js, str(ROOT / "js" / "shop-sample.js")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)["products"]


def inr(n):
    try:
        n = round(float(n))
    except (TypeError, ValueError):
        return ""
    s = str(int(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        s = head + "," + tail
    return "₹" + s


def page_html(template, p):
    name, page = p.get("title", "Product"), p["page"]
    url = f"{SITE}shop/{page}.html"
    desc = re.sub(r"\s+", " ", p.get("description") or f"{name}, 3D printed in Ahmedabad and delivered across India.").strip()
    meta_desc = (desc[:150].rsplit(" ", 1)[0] + "…") if len(desc) > 155 else desc
    title = f"{name}: 3D Printed {p.get('category') or 'Design'} | MakeMeProto"
    imgs = [u for u in (p.get("images") or p.get("thumbs") or []) if u]
    img = imgs[0] if imgs else SITE + "assets/og/index.png"
    in_stock = (p.get("stock") or 0) > 0
    ld = {"@context": "https://schema.org", "@type": "Product", "name": name, "description": desc, "image": imgs or [img], "sku": p.get("id"),
          "category": p.get("category"), "brand": {"@type": "Brand", "name": "MakeMeProto"}, "url": url,
          "offers": {"@type": "Offer", "priceCurrency": "INR", "price": p.get("price"), "url": url,
                     "availability": "https://schema.org/InStock" if in_stock else "https://schema.org/MadeToOrder",
                     "seller": {"@id": SITE + "#business"},
                     "shippingDetails": {"@type": "OfferShippingDetails", "shippingDestination": {"@type": "DefinedRegion", "addressCountry": "IN"}}}}
    crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Shop", "item": SITE + "shop.html"},
        {"@type": "ListItem", "position": 2, "name": name, "item": url}]}
    head = "\n".join([
        "<!-- @product-seo -->",
        f"  <title>{esc(title)}</title>",
        f'  <meta name="description" content="{esc(meta_desc)}">',
        f'  <link rel="canonical" href="{url}">',
        '  <meta property="og:type" content="product">',
        '  <meta property="og:site_name" content="MakeMeProto">',
        '  <meta property="og:locale" content="en_IN">',
        f'  <meta property="og:title" content="{esc(name)} | MakeMeProto">',
        f'  <meta property="og:description" content="{esc(meta_desc)}">',
        f'  <meta property="og:url" content="{url}">',
        f'  <meta property="og:image" content="{esc(img)}">',
        '  <meta name="twitter:card" content="summary_large_image">',
        f'  <meta name="twitter:image" content="{esc(img)}">',
        f'  <meta property="product:price:amount" content="{esc(p.get("price"))}">',
        '  <meta property="product:price:currency" content="INR">',
        f'  <script type="application/ld+json" id="productLd">{json.dumps(ld, ensure_ascii=False)}</script>',
        f'  <script type="application/ld+json">{json.dumps(crumbs, ensure_ascii=False)}</script>',
        "  <!-- @end-product-seo -->",
    ])
    s = template
    # one <base> so every relative address (css, js, links, even ones the scripts build) works from inside shop/
    s = re.sub(r"(<meta charset=\"[^\"]*\">)", r'\1\n  <base href="../">', s, count=1)
    s = re.sub(r"<title>.*?</title>\s*", "", s, count=1, flags=re.S)
    s = re.sub(r'<meta name="description" content="[^"]*">\s*', "", s, count=1)
    s = re.sub(r"<!-- @seo -->.*?<!-- @end-seo -->", head, s, count=1, flags=re.S)
    s = s.replace('<body data-page="product">', f'<body data-page="product" data-product-id="{esc(p.get("id"))}">', 1)
    # what Google reads straight away (the script replaces it with the full page a moment later)
    specs = "".join(f"<li><b>{esc(x.get('k'))}:</b> {esc(x.get('v'))}</li>" for x in (p.get("specs") or []) if x.get("k"))
    pre = (f'<div class="pdp__gallery"><div class="pdp__main">'
           f'{f"<img src={chr(34)}{esc(img)}{chr(34)} alt={chr(34)}{esc(name)}{chr(34)} width={chr(34)}900{chr(34)} height={chr(34)}900{chr(34)}>" if imgs else ""}</div></div>'
           f'<div class="pdp__info"><p class="pcard__cat mono">{esc(p.get("category"))}</p><h1 class="pdp__title">{esc(name)}</h1>'
           f'<p class="pdp__price">{inr(p.get("price"))}</p><p>{esc(desc)}</p>{f"<ul>{specs}</ul>" if specs else ""}'
           f'<p>3D printed by MakeMeProto in Ahmedabad and delivered across India.</p></div>')
    s, n = re.subn(r'(<div class="pdp__grid" id="pdp" aria-busy="true">).*?(</div>\s*</div>\s*</section>)', lambda m: m.group(1) + pre + "</div>\n      </div>\n    </section>", s, count=1, flags=re.S)
    if not n:
        sys.exit("Couldn't find the product box in product.html")
    s = s.replace('<nav class="crumbs mono" aria-label="Breadcrumb" id="pdpCrumbs"><a href="shop.html">Shop</a></nav>',
                  f'<nav class="crumbs mono" aria-label="Breadcrumb" id="pdpCrumbs"><a href="shop.html">Shop</a><span aria-hidden="true">/</span><span aria-current="page">{esc(name)}</span></nav>', 1)
    return s


def feed_xml(products):
    """google-products.xml: the product list Google Merchant Center reads (free listings in Google Shopping,
    Images and Search). Merchant Center fetches it once a day; the hourly build keeps it up to date."""
    x = lambda v: html.escape(str(v if v is not None else ""), quote=False)
    items = []
    # Google suspends new Merchant accounts for products named after film/comic characters (trademark policy),
    # so those stay on the website but out of the Google list.
    franchise = re.compile(r"deadpool|daredevil|wolverine|thor|hulk|spider|marvel|avenger|batman|iron ?man|captain america|venom|joker|naruto|pok[eé]mon|disney|star wars|harry potter", re.I)
    for p in products:
        if franchise.search(" ".join([str(p.get("title") or ""), str(p.get("description") or "")])):
            continue
        try:
            price = float(p.get("price") or 0)
        except (TypeError, ValueError):
            price = 0
        if price <= 0:
            continue
        try:
            was = float(p.get("was") or 0)
        except (TypeError, ValueError):
            was = 0
        imgs = [u if u.startswith("http") else SITE + u.lstrip("/") for u in (p.get("images") or p.get("thumbs") or []) if u]
        if not imgs:
            continue   # Google won't list a product without a photo
        url = f"{SITE}shop/{p['page']}.html"
        desc = re.sub(r"\s+", " ", p.get("description") or f"{p.get('title')}, 3D printed in Ahmedabad and delivered across India.").strip()
        bits = [
            f"<g:id>{x(p.get('id'))}</g:id>",
            f"<g:title>{x(str(p.get('title'))[:150])}</g:title>",
            f"<g:description>{x(desc[:5000])}</g:description>",
            f"<g:link>{x(url)}</g:link>",
            f"<g:image_link>{x(imgs[0])}</g:image_link>",
            *[f"<g:additional_image_link>{x(u)}</g:additional_image_link>" for u in imgs[1:11]],
            "<g:availability>in_stock</g:availability>",   # made to order: shown as in stock, with the handling time set in Merchant Center
            f"<g:price>{(was if was > price else price):.2f} INR</g:price>",
            *([f"<g:sale_price>{price:.2f} INR</g:sale_price>"] if was > price else []),
            "<g:brand>MakeMeProto</g:brand>",
            "<g:condition>new</g:condition>",
            "<g:identifier_exists>no</g:identifier_exists>",
            f"<g:product_type>{x(p.get('category') or 'Shop')}</g:product_type>",
            *([f"<g:material>{x('/'.join(p['materials'][:3]))}</g:material>"] if p.get("materials") else []),
        ]
        items.append("    <item>\n      " + "\n      ".join(bits) + "\n    </item>")
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n'
            f"    <title>MakeMeProto Shop</title>\n    <link>{SITE}shop.html</link>\n    <description>3D printed designs by MakeMeProto, Ahmedabad</description>\n"
            + "\n".join(items) + "\n  </channel>\n</rss>\n"), len(items)


def main():
    out = ROOT
    if "--out" in sys.argv:
        out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1]).resolve()
    products = page_names(sample_products() if "--sample" in sys.argv else live_products())
    template = (ROOT / "product.html").read_text()
    shop = out / "shop"
    shop.mkdir(parents=True, exist_ok=True)
    for old in shop.glob("*.html"):
        old.unlink()
    for p in products:
        (shop / f"{p['page']}.html").write_text(page_html(template, p))
    # sitemap: the site's pages plus every product page (product.html?id=… lines are replaced)
    sm = out / "sitemap.xml"
    if sm.exists():
        text = re.sub(r"\s*<url><loc>[^<]*(?:product\.html|/shop/)[^<]*</loc></url>", "", sm.read_text())
        urls = "".join(f"\n  <url><loc>{SITE}shop/{html.escape(p['page'])}.html</loc></url>" for p in products)
        sm.write_text(text.replace("\n</urlset>", urls + "\n</urlset>"))
    feed, n = feed_xml(products)
    (out / "google-products.xml").write_text(feed)
    print(f"{len(products)} product pages in {shop}, {n} in google-products.xml")


if __name__ == "__main__":
    main()
