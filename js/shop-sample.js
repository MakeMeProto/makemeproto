/* Sample products for the TEST site only (shop.html?sample=1 on *.github.io).
   Lets us see the Shop design before real products are added in the app. Never used on makemeproto.com. */
window.MMP_SHOP_SAMPLE = (() => {
  const img = (f) => "assets/shop-sample/" + f;
  const P = (o) => Object.assign({ was: 0, materials: ["PLA"], colours: [], options: [], images: [], featured: false, size: "", grams: 0, hours: 0, ships: "About 10 days", personalise: "", tags: [], orders: 0, added: "2026-11-20", description: "" }, o, { thumbs: o.images || [] });
  return {
    ok: true,
    offers: [{ code: "FIRST10", text: "10% off your first order", min: 499, products: [], once: true }, { code: "LAMP150", text: "₹150 off lamps", min: 0, products: ["P-SAMPLE01"], once: false }],
    promo: { deal: { id: "P-SAMPLE01", slug: "moon-lamp", title: "Moon lamp", thumb: "assets/shop-sample/moon-lamp.jpg", price: 699, was: 1099, ends: new Date(Date.now() + 5.5 * 3600e3).toISOString() } },
    categories: ["Home decor", "Lamps", "Gifts", "Desk & office", "Keychains", "Planters", "Toys & games", "Tools & parts"],
    products: [
      P({ id: "P-SAMPLE01", slug: "moon-lamp", title: "Moon lamp", category: "Lamps", price: 899, was: 1099, featured: true, orders: 23, stock: 3, week: 12, added: "2026-11-25",
        images: [img("moon-lamp.jpg"), img("moon-lamp-2.jpg")], materials: ["PLA"], size: "15 cm across", grams: 180, hours: 11,
        colours: [{ name: "Warm white", hex: "#FAECC8", photo: 1 }, { name: "Cool white", hex: "#F4F6FA", photo: 2 }],
        specs: [{ k: "Height", v: "16 cm" }, { k: "Width", v: "15 cm" }, { k: "Base diameter", v: "8 cm" }, { k: "Top part height", v: "13 cm" }, { k: "Base height", v: "3 cm" },
          { k: "Finish Type", v: "Matte, real crater texture" }, { k: "Light", v: "Warm LED with USB cable" }, { k: "Switch", v: "Touch on / off" }, { k: "Care", v: "Wipe with a soft dry cloth" }],
        options: [{ name: "Small (10 cm)", add: 0 }, { name: "Medium (15 cm)", add: 300 }, { name: "Large (20 cm)", add: 700 }],
        description: "A glowing moon with real craters, printed in thin translucent layers.\nREAL CRATER DETAIL: Mapped from real moon photos, so every crater is where it should be.\nWARM LED INCLUDED: Comes with a warm LED and a USB cable, ready to switch on.\nTOUCH SWITCH: Tap the base to turn it on or off.\nTHREE SIZES: Small, medium or large, to fit a bedside or a shelf.\nMADE TO ORDER: 3D printed in our Ahmedabad studio.", tags: ["night light", "gift", "bedroom"] }),
      P({ id: "P-SAMPLE02", slug: "wavy-planter", title: "Wavy planter", category: "Planters", price: 449, orders: 14, stock: 8, week: 4, featured: true, added: "2026-11-22",
        images: [img("planter.jpg"), img("planter-2.jpg")], materials: ["PLA", "PETG"], size: "12 × 12 × 11 cm", grams: 120, hours: 6,
        colours: [{ name: "Filament orange", hex: "#FF5A1F" }, { name: "Mint", hex: "#1FBF8F" }, { name: "Matte black", hex: "#141414" }, { name: "Sand", hex: "#E3D3B5" }, { name: "Sky blue", hex: "#7EC8F2" }],
        description: "Soft waves that catch the light. Has a drainage hole; PETG is better for outdoor use.", tags: ["succulent", "balcony"] }),
      P({ id: "P-SAMPLE03", slug: "name-keychain", title: "Name keychain", category: "Keychains", price: 149, orders: 41, week: 9, added: "2026-11-18",
        images: [img("keychain.jpg"), img("keychain-2.jpg")], personalise: "Name on the keychain", size: "6 × 2.5 cm", grams: 6, hours: 0.5,
        colours: [{ name: "Black + white", hex: "#141414" }, { name: "Orange + white", hex: "#FF5A1F" }, { name: "Blue + white", hex: "#3B6CFF" }],
        options: [{ name: "1 piece", add: 0 }, { name: "Pack of 5", add: 500 }], description: "Your name in raised letters, two colours. Great for return gifts.", tags: ["return gift", "custom", "bag tag"] }),
      P({ id: "P-SAMPLE04", slug: "desk-organiser", title: "Desk organiser", category: "Desk & office", price: 699, added: "2026-11-27",
        images: [img("organiser.jpg")], materials: ["PLA", "PETG"], size: "20 × 10 × 12 cm", grams: 210, hours: 9,
        colours: [{ name: "Blue", hex: "#3B6CFF" }, { name: "White", hex: "#F4F1EA" }, { name: "Matte black", hex: "#141414" }],
        description: "Four tubes for pens, brushes and tools. Felt pads underneath.", tags: ["office", "study table"] }),
      P({ id: "P-SAMPLE05", slug: "phone-stand", title: "Foldable phone stand", category: "Desk & office", price: 249, orders: 9, added: "2026-11-10",
        materials: ["PETG"], colours: [{ name: "Matte black", hex: "#141414" }, { name: "Grey", hex: "#8E8E8E" }], description: "Three angles, folds flat into your bag." }),
      P({ id: "P-SAMPLE06", slug: "dino-fidget", title: "Articulated dino", category: "Toys & games", price: 349, was: 399, orders: 17, added: "2026-11-15",
        materials: ["PLA"], colours: [{ name: "Silk gold", hex: "#C9A227" }, { name: "Green", hex: "#2E8B57" }, { name: "Rainbow silk", hex: "#E5336B" }], size: "18 cm long", description: "Printed in one piece, every joint moves. Kids love it." }),
      P({ id: "P-SAMPLE07", slug: "bottle-opener", title: "Wall bottle opener", category: "Tools & parts", price: 299, materials: ["PETG"], added: "2026-11-12", description: "Strong PETG with a steel insert." }),
      P({ id: "P-SAMPLE08", slug: "ganesha", title: "Mini Ganesha idol", category: "Gifts", price: 399, orders: 6, stock: 2, featured: false, added: "2026-11-24",
        materials: ["PLA"], colours: [{ name: "Silk gold", hex: "#C9A227" }, { name: "White marble", hex: "#EFEDE7" }], options: [{ name: "8 cm", add: 0 }, { name: "12 cm", add: 250 }], description: "A detailed little idol for the car dashboard or study table." }),
      P({ id: "P-SAMPLE09", slug: "hero-mask", model: true, title: "Hero mask", category: "Gifts", price: 2999, was: 5000, orders: 5, added: "2026-12-10", materials: ["PLA"],
        colours: [{ name: "Red", hex: "#C8102E" }, { name: "White", hex: "#F4F6FA" }], tags: ["mask", "cosplay"],
        description: "A full-size wearable hero mask, 3D printed and hand-painted. Pick your head size so it fits." }),
      P({ id: "P-SAMPLE10", slug: "photo-lamp", title: "Custom photo lithophane lamp", category: "Lamps", price: 1999, was: 2499, added: "2026-12-20", photoUpload: true,
        images: [img("moon-lamp.jpg")], colours: [{ name: "White", hex: "#F5F3EE" }], specs: [{ k: "Your photo", v: "Any clear photo; we check it first" }, { k: "Light", v: "Warm LED inside" }],
        description: "Your favourite photo, printed into the shade. Switch it on and the picture appears." }),
    ],
  };
})();
