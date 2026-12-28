import type { Database, Tenant, Category, Product, Customer, Order } from '../types/domain'
import { customWeightFloor } from '../services/commerce'

const stores = [
  ['lakshmi', 'sri-lakshmi-kirana', 'Sri Lakshmi Kirana Store', 'lakshmi.admin'],
  ['fresh', 'fresh-mart', 'Fresh Mart', 'fresh.admin'],
  ['venkat', 'venkateswara-supermarket', 'Venkateswara Supermarket', 'venkat.admin'],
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
      status: index < 2 ? 'Pending' : index === 2 ? 'Packing' : 'Delivered', payment: 'Cash on Delivery',
      date: new Date(Date.now() - index * 86400000 - tenantIndex * 3600000).toISOString(),
    }
  }))
  return { tenants, categories, products, customers, orders, carts: {}, intents: {}, stock: [], superSettings: { name: 'DailyBasket', email: 'support@example.test' } }
}
