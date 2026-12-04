import { DBClient } from "../db.js";

const nailServiceTemplates = [
  {
    name: "Classic Manicure",
    description:
      "Nail trimming, shaping, cuticle care, hand massage, and regular polish.",
    imageUrl: "/uploads/services/classic-manicure.png",
    basePrice: 12000,
    durationMinutes: 35,
    isActive: true,
  },
  {
    name: "Gel Manicure",
    description:
      "Nail shaping, cuticle care, and UV-cured long-wear gel polish.",
    imageUrl: "/uploads/services/gel-manicure.png",
    basePrice: 20000,
    durationMinutes: 45,
    isActive: true,
  },
  {
    name: "Spa Pedicure",
    description:
      "Warm foot soak, callus removal, sugar scrub exfoliation, massage, and polish.",
    imageUrl: "/uploads/services/spa-pedicure.png",
    basePrice: 25000,
    durationMinutes: 50,
    isActive: true,
  },
  {
    name: "Gel Pedicure",
    description:
      "Complete pedicure finished with chip-resistant UV gel color.",
    imageUrl: null,
    basePrice: 28000,
    durationMinutes: 55,
    isActive: true,
  },
  {
    name: "Acrylic Full Set",
    description:
      "Custom-length acrylic nail extensions with shaping and single-color finish.",
    imageUrl: "/uploads/services/acrylic-full-set.png",
    basePrice: 40000,
    durationMinutes: 75,
    isActive: true,
  },
  {
    name: "Acrylic Refill",
    description:
      "Maintenance fill for grown-out acrylic extensions, reshaping, and fresh color.",
    imageUrl: null,
    basePrice: 25000,
    durationMinutes: 50,
    isActive: true,
  },
  {
    name: "Soft Gel Extensions (Gel-X)",
    description:
      "Lightweight full-cover soft gel tips sculpted for a natural look.",
    imageUrl: "/uploads/services/gel-x-extensions.png",
    basePrice: 45000,
    durationMinutes: 60,
    isActive: true,
  },
  {
    name: "Builder Gel Overlay (BIAB)",
    description:
      "Strengthening builder-in-a-bottle overlay to protect and grow natural nails.",
    imageUrl: null,
    basePrice: 30000,
    durationMinutes: 50,
    isActive: true,
  },
  {
    name: "Custom Nail Art",
    description:
      "Hand-painted designs, chrome, ombre, or rhinestone accents.",
    imageUrl: "/uploads/services/custom-nail-art.png",
    basePrice: 15000,
    durationMinutes: 30,
    isActive: true,
  },
  {
    name: "Gel / Acrylic Removal",
    description:
      "Gentle soak-off removal followed by nail buffing and cuticle oil.",
    imageUrl: null,
    basePrice: 8000,
    durationMinutes: 25,
    isActive: true,
  },
];

const variantTemplates: Record<
  string,
  Array<{
    name: string;
    imageUrl: string | null;
    additionalPrice: number;
    durationMinutes: number;
    isActive: boolean;
  }>
> = {
  "Classic Manicure": [
    {
      name: "Standard Polish",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 35,
      isActive: true,
    },
    {
      name: "French Finish",
      imageUrl: null,
      additionalPrice: 3000,
      durationMinutes: 45,
      isActive: true,
    },
  ],
  "Gel Manicure": [
    {
      name: "Single Solid Color",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 45,
      isActive: true,
    },
    {
      name: "French Tips",
      imageUrl: null,
      additionalPrice: 5000,
      durationMinutes: 60,
      isActive: true,
    },
  ],
  "Spa Pedicure": [
    {
      name: "Standard Spa",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 50,
      isActive: true,
    },
    {
      name: "Extended Massage & Mask",
      imageUrl: null,
      additionalPrice: 8000,
      durationMinutes: 65,
      isActive: true,
    },
  ],
  "Gel Pedicure": [
    {
      name: "Single Solid Color",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 55,
      isActive: true,
    },
    {
      name: "French Tips",
      imageUrl: null,
      additionalPrice: 5000,
      durationMinutes: 70,
      isActive: true,
    },
  ],
  "Acrylic Full Set": [
    {
      name: "Short",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 75,
      isActive: true,
    },
    {
      name: "Medium",
      imageUrl: null,
      additionalPrice: 8000,
      durationMinutes: 90,
      isActive: true,
    },
    {
      name: "Long",
      imageUrl: null,
      additionalPrice: 15000,
      durationMinutes: 110,
      isActive: true,
    },
  ],
  "Acrylic Refill": [
    {
      name: "2-Week Refill",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 50,
      isActive: true,
    },
    {
      name: "3–4 Week Refill & Reshape",
      imageUrl: null,
      additionalPrice: 5000,
      durationMinutes: 65,
      isActive: true,
    },
  ],
  "Soft Gel Extensions (Gel-X)": [
    {
      name: "Short / Almond or Coffin",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 60,
      isActive: true,
    },
    {
      name: "Medium / Long Sculpted",
      imageUrl: null,
      additionalPrice: 10000,
      durationMinutes: 80,
      isActive: true,
    },
  ],
  "Builder Gel Overlay (BIAB)": [
    {
      name: "Natural Sheer Tint",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 50,
      isActive: true,
    },
    {
      name: "With Gel Color Finish",
      imageUrl: null,
      additionalPrice: 5000,
      durationMinutes: 65,
      isActive: true,
    },
  ],
  "Custom Nail Art": [
    {
      name: "Simple Accent (2–4 nails)",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 30,
      isActive: true,
    },
    {
      name: "Full Set Art",
      imageUrl: null,
      additionalPrice: 12000,
      durationMinutes: 60,
      isActive: true,
    },
    {
      name: "3D & Rhinestones",
      imageUrl: null,
      additionalPrice: 18000,
      durationMinutes: 75,
      isActive: true,
    },
  ],
  "Gel / Acrylic Removal": [
    {
      name: "Gel Soak-Off",
      imageUrl: null,
      additionalPrice: 0,
      durationMinutes: 25,
      isActive: true,
    },
    {
      name: "Acrylic / Gel-X Removal",
      imageUrl: null,
      additionalPrice: 4000,
      durationMinutes: 35,
      isActive: true,
    },
  ],
};

export const serviceSeeds = async (db: DBClient) => {
  console.log("service seeding start.......");

  const nailCategory = await db.orm.public.Category
    .where({name:"Nail"})
    .first();

  if (!nailCategory) {
    throw new Error('Category "Nail" not found. Run categorySeeds first.');
  }

  const services = nailServiceTemplates.map((service) => ({
    categoryId: nailCategory.id,
    ...service,
  }));

  await db.orm.public.Service.createAll(services, { onConflict: "skip" });
  console.log("service seeding end!!!");
};

export const serviceVariantSeeds = async (db: DBClient) => {
  console.log("service variant seeding start.......");
  const existingServices = await db.orm.public.Service
    .where((s) => s.name.in(Object.keys(variantTemplates)))
    .all();

  const serviceIdByName = new Map(
    existingServices.map((s) => [s.name, s.id])
  );

  const variantsToCreate = Object.entries(variantTemplates).flatMap(
    ([serviceName, variants]) => {
      const serviceId = serviceIdByName.get(serviceName);
      if (!serviceId) return [];

      return variants.map((variant) => ({
        serviceId,
        ...variant,
      }));
    }
  );

  if (variantsToCreate.length > 0) {
    await db.orm.public.ServiceVariant.createAll(variantsToCreate, {
      onConflict: "skip",
    });
  }
};