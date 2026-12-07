import { config } from './config.js';

export const waLink = (text, number = config().whatsapp) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

export function orderMessage({ ref, items, fulfilment, customer }) {
  const lines = items.map((i, n) => `${n + 1}. ${i.name} × ${i.qty}`);
  return [
    `Hello Uganda Crop Care, I would like a quote for this order.`,
    '',
    `Reference: ${ref}`,
    '',
    ...lines,
    '',
    `Fulfilment: ${fulfilment}`,
    `Name: ${customer.name}`,
    `Phone: ${customer.phone}`,
    `District: ${customer.district}`,
    customer.email ? `Email: ${customer.email}` : null,
    customer.notes ? `Notes: ${customer.notes}` : null,
    '',
    'Please confirm price, availability and payment. Thank you.',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

export const productMessage = (name) => `Hello Uganda Crop Care, is ${name} available, and what is the price?`;

export const bookingMessage = (f) =>
  [
    'Hello Uganda Crop Care, I would like to book a service.',
    '',
    `Service: ${f.service}`,
    `Name: ${f.name}`,
    `Phone: ${f.phone}`,
    `District: ${f.district}`,
    f.crops ? `Crop(s): ${f.crops}` : null,
    f.acres ? `Farm size: ${f.acres} acres` : null,
    f.date ? `Preferred date: ${f.date}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');

export const contactMessage = (f) =>
  `Hello Uganda Crop Care, ${f.subject ? f.subject + '. ' : ''}${f.message || ''}\n\nFrom: ${f.name} (${f.phone})`;
