import type { Database, Tenant, Category, Product, Customer, Order } from '../types/domain'
import { customWeightFloor } from '../services/commerce'
import { demoPhotoKeys } from './demoPhotoKeys'

const stores = [
  ['lakshmi', 'lakshmi', 'Sri Lakshmi Kirana Store', 'lakshmi.admin'],
  ['fresh', 'freshmart', 'Fresh Mart', 'fresh.admin'],
  ['venkat', 'venkateswara', 'Venkateswara Supermarket', 'venkat.admin'],
]
const catalog = [
  ['grains', 'Rice, Atta & Dal', ['Basmati Rice', 'Whole Wheat Atta', 'Toor Dal', 'Sona Masoori Rice', 'Moong Dal', 'Chana Dal', 'Poha', 'Ragi Flour']],
  ['oils', 'Oil & Ghee', ['Sunflower Oil', 'Cow Ghee', 'Groundnut Oil', 'Mustard Oil', 'Rice Bran Oil', 'Coconut Oil']],
  ['dairy', 'Dairy & Breakfast', ['Toned Milk', 'Salted Butter', 'Fresh Paneer', 'Plain Curd', 'Rolled Oats', 'Corn Flakes', 'Cheddar Slices']],
  ['snacks', 'Snacks & Biscuits', ['Salted Potato Chips', 'Marie Biscuits', 'Roasted Makhana', 'Banana Chips', 'Jeera Khakhra', 'Masala Peanuts', 'Cream Crackers', 'Multigrain Rusks']],
  ['spices', 'Spices & Masalas', ['Turmeric Powder', 'Garam Masala', 'Cumin Seeds', 'Kashmiri Chilli Powder', 'Coriander Powder', 'Black Pepper', 'Sambar Powder']],
  ['drinks', 'Beverages', ['Mango Juice', 'Instant Coffee', 'Assam Tea', 'Lemon Squash', 'Coconut Water', 'Chocolate Drink Mix', 'Green Tea']],
  ['care', 'Personal Care', ['Daily Shampoo', 'Bath Soap', 'Herbal Toothpaste', 'Hand Wash', 'Hair Oil', 'Toothbrush']],
  ['home', 'Household Essentials', ['Floor Cleaner', 'Dishwash Gel', 'Laundry Powder', 'Paper Towels', 'Garbage Bags', 'Scrub Pads', 'Disinfectant Spray']],
  ['flour', 'Wheat & Flour', ['Stoneground Wheat Flour', 'Besan', 'Jowar Flour', 'Semolina']],
  ['bath', 'Shampoos & Soaps', ['Aloe Shampoo', 'Sandalwood Soap', 'Sensitive Skin Soap']],
  ['cleaning', 'Cleaning Products', ['Glass Cleaner', 'Toilet Cleaner', 'Kitchen Degreaser']],
  ['produce', 'Fruits & Vegetables', ['Bananas', 'Apples', 'Tomatoes', 'Potatoes', 'Spinach', 'Green Beans']],
] as const
const brands = ['Harvest Trail', 'Good Pantry', 'Morning Fields', 'Daily Crunch', 'Spice Route', 'Orchard Cup', 'Nirmal Care', 'Clean Home', 'Harvest Trail', 'Nirmal Care', 'Clean Home', 'Morning Fields']
const packs = [['1', 'Kg'], ['1', 'Litre'], ['500', 'Gram'], ['150', 'Gram'], ['100', 'Gram'], ['500', 'Millilitre'], ['1', 'Piece'], ['1', 'Packet'], ['1', 'Kg'], ['1', 'Piece'], ['500', 'Millilitre'], ['500', 'Gram']] as const

function photo(key: string) {
  if (demoPhotoKeys.has(key)) return `${import.meta.env.BASE_URL}demo-products/${key}.webp`
}

function seedProductKey(product: Product) {
  if (!stores.some(([id]) => id === product.tenantId)) return
  const category = catalog.find(([key]) => product.categoryId === `${product.tenantId}-${key}`)
  if (!category) return
  const [key, , names] = category
  const index = names.findIndex(name => name === product.name)
  if (index >= 0 && product.id === `${product.tenantId}-${key}-${index}`) return `${key}-${index}`
}

export function addDemoCatalogPhotos(db: Database) {
  if (db.demoPhotoCount === demoPhotoKeys.size) return
  for (const product of db.products) {
    if (product.image || product.images?.length || product.archived) continue
    const key = seedProductKey(product)
    const reference = key && photo(key)
    if (reference) {
      product.image = reference
      product.images = [reference]
    }
  }
  for (const category of db.categories) {
    if (category.image || category.archived || !stores.some(([id]) => id === category.tenantId)) continue
    const group = catalog.find(([key, name]) => category.id === `${category.tenantId}-${key}` && category.name === name)
    if (group) category.image = photo(group[0] + '-0')
  }
  db.demoPhotoCount = demoPhotoKeys.size
}

const demoReviews: Record<string, { rating: number; text: string }> = {
  'grains-0': { rating: 5, text: 'The grains stayed separate after cooking and worked well for pulao.' },
  'grains-1': { rating: 5, text: 'Easy to knead. The rotis were soft even after cooling.' },
  'grains-2': { rating: 4, text: 'Cooked evenly and was good for a simple weekday dal.' },
  'grains-3': { rating: 4, text: 'Light enough for everyday meals with dal and curd.' },
  'grains-4': { rating: 5, text: 'Cooked quickly for khichdi and had a mild flavor.' },
  'grains-5': { rating: 4, text: 'Held its shape in curry after an overnight soak.' },
  'grains-7': { rating: 4, text: 'Fine texture and easy to whisk into a breakfast porridge.' },
  'oils-0': { rating: 4, text: 'A mild oil for everyday cooking. The cap goes back on securely.' },
  'dairy-0': { rating: 5, text: 'Worked well in tea and coffee without tasting too heavy.' },
  'snacks-0': { rating: 4, text: 'Crisp chips with a simple salty flavor. The pack was easy to reseal.' },
  'spices-0': { rating: 5, text: 'A small pinch gave the dal a bright color and an earthy aroma.' },
  'drinks-0': { rating: 4, text: 'Sweet and fruity when served chilled. The mango flavor comes through.' },
  'care-0': { rating: 4, text: 'A light scent and an easy-to-use bottle.' },
  'home-0': { rating: 4, text: 'Easy to dilute in a bucket and the scent was mild.' },
  'flour-0': { rating: 5, text: 'Made a smooth dough without needing much extra water.' },
  'bath-0': { rating: 4, text: 'Rinsed out easily and the scent was fairly mild.' },
  'cleaning-0': { rating: 4, text: 'The trigger was comfortable to use and mirrors wiped clean.' },
  'produce-0': { rating: 5, text: 'The bananas ripened evenly and were good for breakfast.' },
}

export function getDemoReview(product: Product) {
  const key = seedProductKey(product)
  return key ? demoReviews[key] : undefined
}

export function createSeed(): Database {
  const tenants: Tenant[] = stores.map(([id, slug, name, username], index) => ({
    id, slug, name, username, owner: ['Anita Rao', 'Ravi Patel', 'Meera Iyer'][index], mobile: '900000010' + index,
    whatsapp: '900000020' + index, email: id + '@example.test', address: 'Market Road, Hyderabad', logo: '',
    active: true, available: true, delivery: 35 + index * 5, minimum: 100, freeAbove: 499, hours: '8:00 AM – 9:00 PM',
  }))
  const categories: Category[] = tenants.flatMap(tenant => catalog.map(([key, name], sort) => ({
    id: tenant.id + '-' + key, tenantId: tenant.id, name, sort, active: true,
    subcategories: key === 'grains' ? ['Rice', 'Flour', 'Pulses'] : ['Everyday essentials'],
  })))
  const products: Product[] = tenants.flatMap((tenant, tenantIndex) => catalog.flatMap(([key, , names], group) => names.map((name, index) => {
    const id = tenant.id + '-' + key + '-' + index
    const price = index === 0 && group === 0 ? 70 + tenantIndex * 3 : 35 + group * 9 + index * 13 + tenantIndex * 3
    return {
      id, tenantId: tenant.id, name, description: name + ' from ' + brands[group] + '. A reliable choice for your everyday grocery shop.',
      brand: brands[group], sku: key.toUpperCase() + '-' + (100 + index), categoryId: tenant.id + '-' + key,
      subcategory: key === 'grains' ? (name.includes('Rice') ? 'Rice' : name.includes('Dal') ? 'Pulses' : name.includes('Flour') || name.includes('Atta') ? 'Flour' : '') : 'Everyday essentials',
      image: '', min: 1, max: 12, low: 5, active: true, featured: index === 0,
      customWeightMinGrams: key === 'grains' || key === 'flour' ? customWeightFloor : null,
      variants: (name.includes('Shampoo') ? [1, 2, 5] : group === 0 && index === 0 ? [1, 5, 10] : [1]).map((multiplier, variantIndex) => ({
        id: id + '-v' + variantIndex, size: name.includes('Shampoo') ? String(multiplier * 100) : multiplier > 1 ? String(multiplier) : packs[group][0],
        unit: name.includes('Shampoo') ? 'Millilitre' : packs[group][1],
        mrp: (price + 10 + index * 2) * multiplier, price: price * multiplier, stock: variantIndex ? 18 : index === 4 ? 3 : index === 6 ? 0 : 30 + index,
      })),
    }
  })))
  const customers: Customer[] = tenants.map(tenant => ({
    id: tenant.id + '-customer', tenantId: tenant.id, name: 'Asha Demo', email: 'asha@example.test', mobile: '9000000001',
    addresses: [{ id: 'home', house: '14B', street: 'Garden Lane', landmark: '', area: 'Green Park', city: 'Hyderabad', state: 'Telangana', pin: '500081' }],
  }))
  const orders: Order[] = tenants.flatMap((tenant, tenantIndex) => Array.from({ length: 8 }, (_, index) => {
    const customer = customers[tenantIndex]
    const product = products.filter(item => item.tenantId === tenant.id)[index]
    const variant = product.variants[0]
    const quantity = index % 3 + 2
    const subtotal = quantity * variant.mrp
    const merchandise = quantity * variant.price
    const delivery = merchandise >= tenant.freeAbove ? 0 : tenant.delivery
    return {
      id: 'DB-' + (1000 + tenantIndex * 100 + index), tenantId: tenant.id, customerId: customer.id, name: customer.name,
      mobile: customer.mobile, address: customer.addresses[0], instructions: '', notes: '',
      items: [{ productId: product.id, variantId: variant.id, quantity, name: product.name, pack: variant.size + ' ' + variant.unit, price: variant.price, mrp: variant.mrp }],
      subtotal, discount: subtotal - merchandise, delivery, total: merchandise + delivery,
      status: index < 2 ? 'Order received' : index === 2 ? 'Packed' : 'Delivered', payment: 'Cash on Delivery',
      date: new Date(Date.now() - index * 86400000 - tenantIndex * 3600000).toISOString(),
    }
  }))
  const db: Database = { tenants, categories, products, customers, orders, carts: {}, intents: {}, stock: [], superSettings: { name: 'DailyBasket', email: 'support@example.test' } }
  addDemoCatalogPhotos(db)
  return db
}
