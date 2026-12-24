-- Vitality: starting website content and products.
-- Run after the migration (SQL Editor > New query > Run). Safe to re-run: it does not overwrite existing content.

insert into public.site_content (id, data) values ('main', $json${
  "site": {
    "brandName": "Vitality",
    "tagline": "Pure water & ice, chilled & delivered fresh. Hydration for every moment",
    "logo": "/images/dove.png",
    "phones": [
      "0537930223",
      "0543609550"
    ],
    "whatsapp": "233537930223",
    "emails": [
      "info@vitalitywatergh.com",
      "vitalitypurifiedmineralwater@gmail.com"
    ],
    "location": "L3 Tomfoo Kwabena Ave, Techiman",
    "deliveryZones": [
      "Bono East Region",
      "Bono Region & Beyond"
    ],
    "workingDays": "Mon-Sat",
    "workingHours": "6:00 AM-6:00 PM",
    "copyright": "© 2019–{year} Vitality Purified Water. All rights reserved.",
    "cta": {
      "title": "Ready to order clean water today?",
      "text": "Same day delivery across Bono East, Bono region · Minimum 1 bag",
      "button": "Place an order"
    }
  },
  "home": {
    "hero": {
      "title": "Hydration Redefined",
      "lines": [
        "Experience the pure, refreshing taste of Vitality Purified Natural Mineral Water",
        "Sourced for clarity and delivered for your health."
      ],
      "image": "/images/hero-sachets.png",
      "primaryButton": "Order Now",
      "secondaryButton": "See Pricing"
    },
    "productsSection": {
      "title": "Our Product",
      "subtitle": "Hydration for every moment from daily life to special events."
    },
    "why": {
      "title": "Why Vitality",
      "subtitle": "You'll love fresh taste of our natural water",
      "image": "/images/trolley.png",
      "items": [
        {
          "icon": "tag",
          "label": "Best Prices for Everyone",
          "title": "Affordable Bulk & Wholesale",
          "text": "We produce fresh, pure water at the source for the best prices, with even cheaper rates available for resellers and distributors."
        },
        {
          "icon": "truck",
          "label": "Fast & Reliable Delivery",
          "title": "On-Time Delivery",
          "text": "We produce fresh daily and deliver fast and reliably to your doorstep."
        },
        {
          "icon": "shield",
          "label": "Safe & Hygienic Packaging",
          "title": "Machine-Sealed",
          "text": "Every sachet is machine-sealed at the source, ensuring it is hygienic and untouched until you open it."
        },
        {
          "icon": "snow",
          "label": "Chilled & Ready to Sell",
          "title": "Ready to Serve",
          "text": "Our chilled sachets are cold and ready for immediate sale or drinking."
        },
        {
          "icon": "ice",
          "label": "High-Performance Ice Blocks",
          "title": "Long-Lasting Ice Cubes",
          "text": "Our ice blocks melt slowly and are perfect for keeping beverages, fish and meat cold for hours."
        }
      ]
    },
    "process": {
      "title": "Our Process",
      "image": "/images/delivery-man.png",
      "steps": [
        {
          "title": "Water Sourcing & Treatment",
          "points": [
            "Raw water sourced from boreholes or municipal supply",
            "Sand, carbon & sediment filtration",
            "Reverse Osmosis (RO) purification",
            "UV sterilization: bacteria & virus free"
          ]
        },
        {
          "title": "Packaging Process",
          "points": [
            "Food-grade LDPE film for sachet machines",
            "Machine forms, fills & heat-seals each sachet",
            "500ml sachets packed 30 to a bag"
          ]
        },
        {
          "title": "Quality Control",
          "points": [
            "Tested to Ghana Standards Authority requirements",
            "Regular microbiology & safety checks",
            "Seals and clarity checked on every batch"
          ]
        },
        {
          "title": "Storage & Delivery",
          "points": [
            "Stored in a clean, dry stock area",
            "Chilled options prepared on order",
            "Delivered by our own trucks across Bono & Bono East"
          ]
        }
      ]
    }
  },
  "about": {
    "banner": {
      "title": "About Us",
      "subtitle": "The Vitality Way: pure, refreshing mineral water trusted by homes, businesses and communities since 2019",
      "image": "/images/page-banner.png"
    },
    "heritage": {
      "title": "Our Heritage",
      "image": "/images/sachet-splash.png",
      "paragraphs": [
        "Vitality Purified Mineral Water, a proud member of the Exquisite Group of Companies, was established in 2019 with a firm conviction: that pure, reliable water is a necessity for everyone. Born from a purpose to provide genuine quality, we have grown into a trusted presence in homes, offices, and communities. We view our role not just as a business, but as a responsibility to uphold the highest standards of safety before our water ever reaches you.",
        "Leveraging the deep industrial expertise and operational discipline of the Exquisite Group, we integrate modern technical frameworks and rigorous quality control into every production workflow. From convenient sachet packs to bulk mineral water solutions, we refuse to compromise on the purity that our consumers deserve.",
        "Refreshing our community is our way of doing business. We are committed to supporting the local economy and empowering a vibrant, healthy life through superior hydration. Since 2019, our promise has remained unchanged: to provide pure mineral water for the life you are living right now."
      ]
    },
    "trusted": {
      "title": "Vitality, a trusted brand in sachet water",
      "subtitle": "Everything we do is built around your family's health",
      "items": [
        {
          "title": "100% Natural Water",
          "text": "Vitality water comes from a natural well source, naturally filtered through layers of earth for exceptional purity and taste."
        },
        {
          "title": "Rich with elements",
          "text": "Rich in essential minerals and natural elements for a pure, refreshing taste."
        },
        {
          "title": "Non-crafted Taste",
          "text": "Vitality is naturally mineral-rich and pure, keeping it refreshing by remaining completely additive-free."
        },
        {
          "title": "The heart of Vitality",
          "text": "Refreshing our community and contributing to Ghana's local economy through responsible business."
        }
      ]
    },
    "vision": {
      "title": "Our vision",
      "subtitle": "Excellence redefined",
      "text": "To be the most reliable source of safe and healthy mineral water in Ghana, fostering a future where pure hydration is the foundation of every healthy life and making Vitality a household name for trust and quality."
    },
    "mission": {
      "title": "Our mission",
      "subtitle": "Innovation in every drop",
      "text": "To produce and deliver safe, affordable, mineral-rich water through modern purification, strict quality control and dependable door-to-door service, while creating jobs and supporting the communities we serve."
    }
  },
  "productsPage": {
    "banner": {
      "title": "Our Product",
      "subtitle": "We deliver high quality sachet water with flexible options for individuals, businesses, and events",
      "image": "/images/page-banner.png"
    },
    "delivery": {
      "title": "Door-to-Door Delivery",
      "subtitle": "Pure Water. Delivered Fresh to Your Door.",
      "image": "/images/truck.png",
      "paragraphs": [
        "We understand that you depend on us, which is why we handle every order of Vitality Purified Mineral Water with the utmost care. From our base in Techiman, we provide fast, safe, and reliable delivery across the Bono and Bono East Regions and beyond.",
        "We pride ourselves on absolute punctuality: when you schedule a time, we will be at your doorstep exactly when expected.",
        "If your plans change, simply let us know and we will happily reschedule to ensure your total satisfaction."
      ]
    }
  },
  "blog": {
    "banner": {
      "title": "Our Blog",
      "subtitle": "Stay updated with the latest news, tips and updates from Vitality Purified Mineral Water",
      "image": "/images/blue-banner.png"
    },
    "categories": [
      "Company Updates",
      "Water & Health",
      "Environment",
      "Water Tips",
      "Delivery & Services",
      "Behind the Scenes"
    ],
    "posts": [
      {
        "slug": "importance-of-drinking-purified-water-daily",
        "title": "The Importance of Drinking Purified Water Daily",
        "category": "Water & Health",
        "date": "2025-04-06",
        "image": "/images/blog-hydration.png",
        "excerpt": "Learn how clean, purified water can improve your health and boost your daily performance.",
        "published": true,
        "body": "Water makes up more than half of the human body, and almost every system in it depends on a steady supply. What many people forget is that the quality of that water matters just as much as the quantity.\n\n## Why purified water?\nUntreated water can carry sediment, bacteria and other contaminants that you cannot see or taste. At Vitality, every drop goes through filtration, reverse osmosis and UV sterilization before it is machine-sealed, so what reaches you is clean, safe and consistent.\n\n## What staying hydrated does for you\n- Helps you stay alert and focused through the day\n- Supports digestion and healthy skin\n- Helps your body control its temperature in the heat\n- Keeps your energy up at work, school and play\n\n## Make it a habit\nKeep a few sachets close by, at your desk, in the car or in your bag. Drink a little throughout the day rather than a lot at once, and drink more when it is hot or when you are active.\n\nPure water is one of the simplest things you can do for your health every day. Vitality makes it easy, affordable and delivered to your door."
      },
      {
        "slug": "improving-our-delivery-experience",
        "title": "Improving Our Delivery Experience",
        "category": "Delivery & Services",
        "date": "2025-04-05",
        "image": "/images/blog-delivery.png",
        "excerpt": "We are committed to getting your orders to you on time, every time.",
        "published": true,
        "body": "Whether you are a household, a shop or a reseller, a late delivery costs you. That is why we keep working on how your water gets from our stock area to your doorstep.\n\n## Our own trucks, our own team\nOur delivery trucks and drivers are part of the Vitality team. They know the roads around Techiman and across the Bono and Bono East regions, and they handle every bag with care.\n\n## Scheduled to suit you\nTell us when you want your water and we will be there. If your plans change, just call or message us and we will happily reschedule.\n\n## Ordering is simple\nYou can place an order on our website, call us, or send us a message on WhatsApp. Minimum order is just one bag, and bulk buyers get better prices.\n\nThank you for trusting Vitality with your hydration. We will keep getting better at bringing it to you."
      },
      {
        "slug": "our-commitment-to-a-cleaner-environment",
        "title": "Our Commitment to a Cleaner Environment",
        "category": "Environment",
        "date": "2025-04-06",
        "image": "/images/blog-environment.png",
        "excerpt": "We use eco-friendly practices to protect our planet for future generations.",
        "published": true,
        "body": "Sachet water keeps millions of people hydrated every day, but empty sachets should never end up in our gutters and streams. We take our part in keeping our communities clean seriously.\n\n## What we do\n- Use food-grade film that can be collected for recycling\n- Reduce waste in production by keeping our machines well maintained\n- Encourage our resellers to collect empty sachets\n\n## What you can do\nDispose of empty sachets in a bin, never on the street. Where recycling collection is available, keep sachets clean and dry and hand them in.\n\nA cleaner environment means cleaner water sources for all of us. Together we can keep Ghana beautiful."
      },
      {
        "slug": "signs-you-are-not-drinking-enough-water",
        "title": "Signs You're Not Drinking Enough Water",
        "category": "Water Tips",
        "date": "2025-04-06",
        "image": "/images/sachet-splash.png",
        "excerpt": "Dehydration can affect your body more than you think. Here are signs to watch out for.",
        "published": true,
        "body": "In our warm climate it is easy to lose more water than you take in. Your body usually tells you when you need more; you just have to listen.\n\n## Common signs\n- Feeling thirsty or having a dry mouth\n- Dark yellow urine\n- Headaches or feeling tired for no clear reason\n- Feeling dizzy when you stand up\n- Difficulty concentrating\n\n## Easy fixes\nDrink water regularly through the day, before you feel very thirsty. Drink more when you are working outdoors, exercising or when the weather is hot.\n\nIf symptoms are severe or do not improve after drinking water, please see a health professional."
      },
      {
        "slug": "vitality-water-expands-production-capacity",
        "title": "Vitality Water Expands Production Capacity",
        "category": "Company Updates",
        "date": "2025-04-01",
        "image": "/images/stock-area.png",
        "excerpt": "Draft: add the real details of the production expansion before publishing.",
        "published": false,
        "body": "Draft post. Replace this text with the details of the expansion before switching 'Published' on in the dashboard."
      }
    ]
  },
  "contact": {
    "banner": {
      "title": "Contact Us",
      "subtitle": "We'd love to hear from you. Get in touch with us for inquiries, orders, partnerships or any other questions.",
      "image": "/images/contact-banner.png"
    },
    "formTitle": "Get In Touch",
    "formText": "Fill out the form below and our team will get back to you as soon as possible.",
    "website": "",
    "mapQuery": "Techiman, Ghana",
    "mapLink": "https://share.google/CQr3WL7Zwr5ur9vVz",
    "hours": [
      {
        "day": "Monday - Friday",
        "time": "6:00 AM - 6:00 PM"
      },
      {
        "day": "Saturday",
        "time": "6:00 AM - 6:00 PM"
      },
      {
        "day": "Sunday",
        "time": "Closed"
      }
    ],
    "hoursNote": "We are always ready to serve you."
  },
  "order": {
    "banner": {
      "title": "Order Now",
      "subtitle": "Place your order for our premium purified mineral water. We deliver clean, safe and refreshing water to your doorstep.",
      "image": "/images/blue-banner.png"
    },
    "formTitle": "Place Your Order",
    "formText": "Fill in the form below and we will get back to you to confirm your order.",
    "deliveryFee": null,
    "deliveryFeeNote": "Confirmed when we call you",
    "helpText": "Need help? Call us on {phone}"
  }
}$json$::jsonb)
on conflict (id) do nothing;

insert into public.products (id, name, short_name, tagline, image, status, points, price_single, price_bulk, bulk_from, price_truck_delivery, sort_order) values
  ('sachet', 'Vitality Sachet Water Bag', 'Sachet bag', 'Clean. Safe. Everyday hydration', '/images/stock-area.png', 'available', array['Available for bulk orders, great for resellers', '100% natural mineral water, purified & sealed', 'Perfect for hydration everyday', 'For everyone, everywhere']::text[], 6, 5.5, 10, 5.5, 0),
  ('chilled', 'Chilled Sachet Water Bags', 'Chilled Sachet bag', 'Really chilled. Really refreshing', '/images/bulk-pack.png', 'coming_soon', array['Pre-chilled in the fridge, served ice cold on purchase', 'For events, parties & outdoor gatherings', 'Great for resellers: buy chilled, sell instantly', 'No waiting: ready to sell the moment you arrive']::text[], null, null, 10, null, 1),
  ('ice', 'Ice Blocks', 'Ice block/cubes', 'Keeping everything cool, longer.', '/images/ice-cooler.png', 'coming_soon', array['Pure ice cubes, hygienically packed per bag', 'Ideal for drinks, beverages and cooling', 'Perfect for vendors & water sellers', 'Versatile for all your cooling needs']::text[], null, null, 10, null, 2)
on conflict (id) do nothing;
