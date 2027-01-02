const catalog = {
  'custom-letter': {
    name: 'List personalizowany',
    variants: {
      small: { name: 'Mały list', amount: 1000 },
      large: { name: 'Duży list', amount: 1500 }
    }
  },
  'custom-poem': {
    name: 'Wiersz personalizowany',
    variants: {
      small: { name: 'Mały wiersz', amount: 800 },
      large: { name: 'Duży wiersz', amount: 1200 }
    }
  },
  'bottle-letters': {
    name: 'Listy w butelce',
    variants: {
      'three-small': { name: 'Zestaw 3 małych listów', amount: 1500 },
      'one-large': { name: 'Jeden duży list', amount: 1800 }
    }
  },
  'open-when': { name: 'Otwórz, gdy…', amount: 12900 },
  'anniversary-set': { name: 'Zestaw na rocznicę', amount: 13900 },
  'comfort-set': { name: 'Zestaw na trudniejsze dni', amount: 10900 }
};

const personalizationFields = {
  recipient: 80,
  occasion: 80,
  style: 80,
  envelope: 80,
  dedication: 1000
};

function normalizePersonalization(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  return Object.fromEntries(Object.entries(personalizationFields)
    .map(([field, maxLength]) => [field, typeof value[field] === 'string' ? value[field].trim().slice(0, maxLength) : ''])
    .filter(([, text]) => text));
}

export function resolveCartItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    throw new Error('Koszyk musi zawierać od 1 do 30 pozycji.');
  }

  return items.map(item => {
    const productId = item?.productId;
    const product = typeof productId === 'string' && Object.hasOwn(catalog, productId) ? catalog[productId] : null;
    const quantity = Number(item?.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error('Koszyk zawiera nieprawidłowy produkt lub ilość.');
    }

    const variantId = item?.variantId;
    const variant = product.variants
      ? typeof variantId === 'string' && Object.hasOwn(product.variants, variantId) ? product.variants[variantId] : undefined
      : variantId == null ? null : undefined;
    if (variant === undefined || (product.variants && !variant)) {
      throw new Error('Wybierz prawidłowy wariant produktu.');
    }

    const name = variant ? `${product.name} — ${variant.name}` : product.name;
    return {
      productId,
      variantId: variant ? variantId : null,
      name,
      unitAmount: variant ? variant.amount : product.amount,
      quantity,
      personalization: normalizePersonalization(item.personalization)
    };
  });
}
export function listCatalog() {
  return Object.entries(catalog).map(([id, item]) => ({ id, name:item.name, prices:item.variants ? Object.values(item.variants).map(v=>({name:v.name,amount:v.amount})) : [{name:item.name,amount:item.amount}] }));
}
