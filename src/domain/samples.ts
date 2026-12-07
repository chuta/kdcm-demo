// Sample configuration for the "Add a commodity" prefill (D48). Illustrative figures only, loosely
// based on the East African standard for maize grains; to be confirmed before any real use.
import type { OnboardInput } from "./commands/catalogue";

export const MAIZE_SAMPLE: OnboardInput = {
  commodity: { name: "Maize", code: "MAI", unit: "90 kg bag", kgPerUnit: 90 },
  category: {
    name: "White maize",
    code: "MZW",
    grades: [
      { code: "Grade 1", description: "Lowest foreign matter and broken grains (illustrative)" },
      { code: "Grade 2", description: "Moderate foreign matter and broken grains (illustrative)" },
      { code: "Grade 3", description: "Highest tolerances still fit for trade (illustrative)" },
    ],
  },
  parameters: [
    { key: "moisture_pct", name: "Moisture", unit: "%", min: 0, max: 13.5 },
    { key: "foreign_matter_pct", name: "Foreign matter", unit: "%", min: 0, max: 1 },
    { key: "broken_grain_pct", name: "Broken grains", unit: "%", min: 0, max: 6 },
    { key: "aflatoxin_ppb", name: "Total aflatoxin", unit: "ppb", min: 0, max: 10 },
  ],
  certification: { newScheme: { name: "Grain grading and aflatoxin test", body: "Accredited grain laboratory (simulated)", validityDays: 90 } },
  contract: {
    name: "Kenyan white maize, spot",
    qualityCriteria: "White maize; moisture at most 13.5%; foreign matter at most 1%; total aflatoxin at most 10 ppb",
    priceStep: 0.5,
    priceLimitPct: 0.1,
    minBags: 50,
    maxBags: 2000,
    deliveryCenters: ["Karibu Warehousing and Dry Mill, Nairobi"],
    deliveryPeriodDays: 14,
    settlementDays: 3,
    matchingMode: "continuous",
  },
};
