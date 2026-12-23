// Demo plans, prices, and questions for the pricing page. Every name and price is invented. The buttons on
// this page charge nothing: connect a payment recipe (for example stripe-checkout) to sell for real.
import type { FaqItem } from '@/components/ui/components/faq';

export type Billing = 'monthly' | 'yearly';

export type Plan = {
  id: 'starter' | 'team' | 'business';
  name: string;
  summary: string;
  /** Price per user a month, in US dollars, for each billing period. */
  price: Record<Billing, number>;
  features: string[];
  cta: string;
  featured: boolean;
};

// The host app name, so the pricing title, description, and Product JSON-LD name the real app.
export { APP_NAME as PRODUCT_NAME } from '@/app-info';
export const YEARLY_SAVING = '20%';
export const TRIAL_DAYS = 14;

export const PLANS: Plan[] = [
  {
    id: 'starter',
    name: 'Starter',
    summary: 'For individuals getting organized.',
    price: { monthly: 0, yearly: 0 },
    features: ['Up to 3 projects', 'Basic reports', 'Community support'],
    cta: 'Start free',
    featured: false,
  },
  {
    id: 'team',
    name: 'Team',
    summary: 'For teams that ship together.',
    price: { monthly: 24, yearly: 19 },
    features: ['Unlimited projects', 'Shared views and automations', 'Priority support', 'Audit log'],
    cta: `Start ${TRIAL_DAYS}-day trial`,
    featured: true,
  },
  {
    id: 'business',
    name: 'Business',
    summary: 'For companies with more to manage.',
    price: { monthly: 59, yearly: 49 },
    features: ['Everything in Team', 'SSO and SCIM', 'Custom roles', 'Uptime commitment'],
    cta: 'Talk to sales',
    featured: false,
  },
];

/** One row of the comparison: a feature and its value per plan. true is included, false is not. */
export type CompareRow = { feature: string; values: Record<Plan['id'], string | boolean> };

export const COMPARE: CompareRow[] = [
  { feature: 'Projects', values: { starter: '3', team: 'Unlimited', business: 'Unlimited' } },
  { feature: 'Automations', values: { starter: false, team: true, business: true } },
  { feature: 'Audit log', values: { starter: false, team: true, business: true } },
  { feature: 'SSO and SCIM', values: { starter: false, team: false, business: true } },
  { feature: 'Support', values: { starter: 'Community', team: 'Priority', business: 'Dedicated' } },
];

/** The demo testimonial on the hero photo. The person is invented. */
export const HERO_QUOTE = { text: 'The Team plan paid for itself in the first month.', name: 'Mara Kim', role: 'Finance lead' };

export const PAYWALL_POINTS = ['Unlimited projects and shared views', 'Automations that run while you sleep', 'Priority support from real people'];

export const FAQ: FaqItem[] = [
  { question: 'Can I try it before I pay?', answer: `Yes. Every paid plan starts with a ${TRIAL_DAYS}-day trial. You add payment details only when you choose to continue.` },
  { question: 'Can I change plans later?', answer: 'Yes. Upgrade or downgrade at any time. We prorate the difference on your next invoice.' },
  { question: 'Where is my data stored?', answer: 'In the region you pick when you create your workspace. You can export everything at any time.' },
  { question: 'Do you offer discounts for nonprofits?', answer: 'Yes. Registered nonprofits get 50% off any paid plan.' },
];

export function priceLabel(plan: Plan, billing: Billing): { amount: string; per: string } {
  const amount = `$${plan.price[billing]}`;
  if (plan.price[billing] === 0) return { amount, per: 'forever' };
  return { amount, per: billing === 'yearly' ? 'per user / month, billed yearly' : 'per user / month' };
}
