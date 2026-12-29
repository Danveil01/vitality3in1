export type Banner = { title: string; subtitle: string; image: string };

export type Product = {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  image: string;
  status: "available" | "coming_soon";
  points: string[];
  priceSingle: number | null;
  priceBulk: number | null;
  bulkFrom: number;
  priceTruckDelivery: number | null;
};

export type Post = {
  slug: string;
  title: string;
  category: string;
  date: string;
  image: string;
  excerpt: string;
  published: boolean;
  body: string;
};

export type Content = {
  site: {
    brandName: string;
    tagline: string;
    logo: string;
    phones: string[];
    whatsapp: string;
    emails: string[];
    location: string;
    deliveryZones: string[];
    workingDays: string;
    workingHours: string;
    copyright: string;
    cta: { title: string; text: string; button: string };
  };
  home: {
    hero: {
      title: string;
      lines: string[];
      image: string;
      primaryButton: string;
      secondaryButton: string;
    };
    productsSection: { title: string; subtitle: string };
    why: {
      title: string;
      subtitle: string;
      image: string;
      items: { icon: string; label: string; title: string; text: string }[];
    };
    process: {
      title: string;
      image: string;
      steps: { title: string; points: string[] }[];
    };
  };
  about: {
    banner: Banner;
    heritage: {
      title: string;
      image: string;
      paragraphs: string[];
      /** Optional titles for the cards under the first paragraph (defaults are used if missing). */
      cardTitles?: string[];
    };
    trusted: { title: string; subtitle: string; items: { title: string; text: string }[] };
    vision: { title: string; subtitle: string; text: string };
    mission: { title: string; subtitle: string; text: string };
  };
  products: Product[];
  productsPage: {
    banner: Banner;
    delivery: { title: string; subtitle: string; image: string; paragraphs: string[] };
  };
  blog: { banner: Banner; categories: string[]; posts: Post[] };
  contact: {
    banner: Banner;
    formTitle: string;
    formText: string;
    website: string;
    mapQuery: string;
    mapLink?: string;
    hours: { day: string; time: string }[];
    hoursNote: string;
  };
  order: {
    banner: Banner;
    formTitle: string;
    formText: string;
    deliveryFee: number | null;
    deliveryFeeNote: string;
    helpText: string;
  };
};

export type OrderStatus = "new" | "confirmed" | "unreachable" | "delivered" | "cancelled";

export type OrderItem = {
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number | null;
};

export type Order = {
  id: string;
  ref: string;
  createdAt: string;
  status: OrderStatus;
  source: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  deliveryDate: string;
  notes: string;
  subtotal: number | null;
  items: OrderItem[];
  /** The customer's number is on the blocked list. */
  blocked: boolean;
};

export type BlockedPhone = { phone: string; reason: string; createdAt: string };

export type Message = {
  id: string;
  createdAt: string;
  read: boolean;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
};

export type Subscriber = { email: string; createdAt: string };

export type TeamMember = {
  id: string;
  email: string;
  fullName: string;
  role: "super_admin" | "admin" | "staff" | "production" | "editor" | "sales";
  /** Parts a "staff" member may use (e.g. "trips:edit"). */
  permissions: string[];
  active: boolean;
  /** "invited" = email sent, password not set yet. */
  status: "active" | "invited" | "deactivated";
  createdAt: string;
};
