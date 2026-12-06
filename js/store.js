const STORAGE_KEY = 'parlor-v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const STATUS_LABELS = { booked: 'Booked', inservice: 'In service', done: 'Completed', noshow: 'No-show', cancelled: 'Cancelled' };
export const BLOCKING = ['booked', 'inservice', 'done'];
export const METHODS = ['Cash', 'GCash', 'Card'];
export const STAFF_COLORS = ['#c4617b', '#5f9c7c', '#c9923a', '#5a7fb0', '#8a5a9c', '#3f9aa0'];

const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const pad = (value) => String(value).padStart(2, '0');

export const $ = (selector) => document.querySelector(selector);
export const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
export const find = (list, id) => list.find((item) => item.id === id);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const formatPeso = (amount) => pesos.format(amount);
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
export const startOfDay = (ts) => new Date(new Date(ts).setHours(0, 0, 0, 0)).getTime();
export const toDateInput = (ts) => { const date = new Date(ts); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
export const toTimeInput = (ts) => { const date = new Date(ts); return `${pad(date.getHours())}:${pad(date.getMinutes())}`; };
export const fromDateTime = (date, time) => new Date(`${date}T${time}`).getTime();
export const formatClock = (hhmm) => { const [hour, minute] = hhmm.split(':').map(Number); return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`; };
export const formatTime = (ts) => formatClock(toTimeInput(ts));
export const formatDate = (ts) => new Date(ts).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
export const formatLongDate = (ts) => new Date(ts).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const formatSaleNo = (no) => `No. ${String(no).padStart(5, '0')}`;
export const endOf = (appointment) => appointment.start + appointment.minutes * MINUTE_MS;
export const staffName = (data, id) => find(data.staff, id)?.name ?? 'Removed staff';
export const clientName = (data, id) => find(data.clients, id)?.name ?? 'Walk-in';

export function getTimeSlots(settings) {
  const slots = [];
  for (let minutes = settings.open * 60; minutes < settings.close * 60; minutes += 30) slots.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  return slots;
}

export function findConflict(data, { staffId, start, minutes, ignoreId }) {
  const end = start + minutes * MINUTE_MS;
  return data.appointments.find((item) => item.id !== ignoreId && item.staffId === staffId && BLOCKING.includes(item.status) && item.start < end && endOf(item) > start) ?? null;
}

export function isWithinHours(settings, start, minutes) {
  const day = startOfDay(start);
  return start >= day + settings.open * HOUR_MS && start + minutes * MINUTE_MS <= day + settings.close * HOUR_MS;
}

export function computeSale(data, { staffId, serviceIds, products, discount, pointsUsed, tip }) {
  const staff = find(data.staff, staffId);
  const services = serviceIds.map((id) => find(data.services, id)).filter(Boolean)
    .map((service) => ({ type: 'service', refId: service.id, name: service.name, price: service.price, qty: 1 }));
  const goods = products.filter((entry) => entry.qty > 0).map(({ id, qty }) => {
    const product = find(data.products, id);
    return { type: 'product', refId: id, name: product.name, price: product.price, qty };
  });
  const items = [...services, ...goods];
  const subtotal = sum(items, (item) => item.price * item.qty);
  const reduction = Math.min(discount + pointsUsed, subtotal);
  const total = subtotal - reduction + tip;
  const commission = Math.round((sum(services, (item) => item.price) * (staff?.rate ?? 0)) / 100);
  return { items, subtotal, discount, pointsUsed, tip, total, commission };
}

export function getClientStats(data, clientId) {
  const sales = data.sales.filter((sale) => sale.clientId === clientId);
  const spent = sum(sales, (sale) => sale.total - sale.tip);
  return {
    visits: sales.length,
    spent,
    points: Math.floor(spent / 100) * data.settings.pointsPer100 - sum(sales, (sale) => sale.pointsUsed),
    last: sales.length ? Math.max(...sales.map((sale) => sale.at)) : null,
  };
}

export const salesSince = (data, ts) => data.sales.filter((sale) => sale.at >= ts);
export const revenueOf = (sales) => sum(sales, (sale) => sale.total - sale.tip);
export const monthStart = () => { const date = new Date(); date.setDate(1); return startOfDay(date.getTime()); };
export const getLowStock = (data) => data.products.filter((product) => product.stock <= product.low);

export function getDailyRevenue(data, days) {
  const today = startOfDay(Date.now());
  return Array.from({ length: days }, (_, index) => {
    const day = today - (days - 1 - index) * DAY_MS;
    const total = revenueOf(data.sales.filter((sale) => startOfDay(sale.at) === day));
    return { day, total };
  });
}

export function getStaffStats(data, since) {
  const sales = salesSince(data, since);
  return data.staff.map((member) => {
    const own = sales.filter((sale) => sale.staffId === member.id);
    return { member, count: own.length, revenue: revenueOf(own), commission: sum(own, (sale) => sale.commission) };
  });
}

export function getTopServices(data, since) {
  const totals = new Map();
  salesSince(data, since).forEach((sale) => sale.items.filter((item) => item.type === 'service').forEach((item) => {
    const entry = totals.get(item.name) ?? { name: item.name, count: 0, revenue: 0 };
    entry.count += 1;
    entry.revenue += item.price;
    totals.set(item.name, entry);
  }));
  return [...totals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
}

export function addLog(data, message) {
  data.log.unshift({ at: Date.now(), message });
  data.log = data.log.slice(0, 100);
}

function createSeed() {
  const today = startOfDay(Date.now());
  const settings = { name: "N's Parlor", open: 9, close: 19, pointsPer100: 1, nextNo: 1 };
  const staff = [['Cleric', 'Senior stylist', 35], ['Librarian', 'Nail technician', 30], ['Shepherd', 'Colorist', 35], ['Cartographer', 'Esthetician', 30]]
    .map(([name, role, rate], index) => ({ id: uid(), name, role, rate, color: STAFF_COLORS[index] }));
  const services = [
    ['Haircut', 'Hair', 30, 250], ['Blow dry', 'Hair', 30, 200], ['Hair color', 'Hair', 120, 1800], ['Rebond', 'Hair', 180, 2800],
    ['Hot oil treatment', 'Hair', 45, 350], ['Manicure', 'Nails', 45, 200], ['Pedicure', 'Nails', 60, 250], ['Gel polish', 'Nails', 60, 550],
    ['Facial', 'Skin', 60, 650], ['Foot spa', 'Spa', 45, 400], ['Body massage', 'Spa', 60, 600], ['Eyebrow threading', 'Beauty', 15, 120],
  ].map(([name, category, minutes, price]) => ({ id: uid(), name, category, minutes, price }));
  const products = [
    ['Shampoo 250ml', 280, 14, 5], ['Conditioner 250ml', 300, 12, 5], ['Hair serum', 450, 3, 4], ['Hair wax', 320, 9, 4],
    ['Nail polish', 150, 20, 6], ['Polish remover', 90, 6, 5], ['Face mask', 120, 4, 5], ['Hand cream', 200, 11, 4],
  ].map(([name, price, stock, low]) => ({ id: uid(), name, price, stock, low }));
  const clients = ['Creeper', 'Villager', 'Enderman', 'Zombie', 'Skeleton', 'Herobrine', 'Blaze', 'Ghast', 'Piglin', 'Witch', 'Drowned', 'Pillager', 'Slime', 'Iron Golem']
    .map((name, index) => ({ id: uid(), name, phone: `09${17 + (index % 4)} 555 ${String(101 + index * 7).padStart(4, '0')}`, notes: '' }));

  const data = { settings, staff, services, products, clients, appointments: [], sales: [], log: [] };
  const byName = (name) => services.find((service) => service.name === name);

  const addSale = (at, clientId, staffId, list, goods, tip, apptId = null) => {
    const sale = computeSale(data, { staffId, serviceIds: list.map((service) => service.id), products: goods, discount: 0, pointsUsed: 0, tip });
    const record = { id: uid(), no: settings.nextNo, at, clientId, staffId, apptId, method: METHODS[settings.nextNo % 3], ...sale };
    settings.nextNo += 1;
    data.sales.push(record);
    return record;
  };

  let seed = 11;
  const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let day = 30; day >= 1; day -= 1) {
    const count = 2 + Math.floor(random() * 4);
    for (let index = 0; index < count; index += 1) {
      const chosen = [pick(services)];
      const extra = pick(services);
      if (random() > 0.55 && extra !== chosen[0]) chosen.push(extra);
      const goods = random() > 0.7 ? [{ id: pick(products).id, qty: 1 }] : [];
      addSale(today - day * DAY_MS + (10 + index * 2) * HOUR_MS, pick(clients).id, pick(staff).id, chosen, goods, pick([0, 0, 20, 50]));
    }
  }

  const addAppt = (dayOffset, hour, minute, staffIndex, clientIndex, names, status) => {
    const list = names.map(byName);
    const appt = {
      id: uid(), clientId: clients[clientIndex].id, staffId: staff[staffIndex].id, serviceIds: list.map((service) => service.id),
      start: today + dayOffset * DAY_MS + hour * HOUR_MS + minute * MINUTE_MS, minutes: sum(list, (service) => service.minutes), status, notes: '', saleId: null,
    };
    if (status === 'done') appt.saleId = addSale(endOf(appt), appt.clientId, appt.staffId, list, [], 20, appt.id).id;
    data.appointments.push(appt);
  };

  addAppt(0, 9, 0, 0, 0, ['Haircut'], 'done');
  addAppt(0, 9, 30, 1, 1, ['Manicure', 'Pedicure'], 'done');
  addAppt(0, 10, 30, 2, 2, ['Hair color'], 'inservice');
  addAppt(0, 11, 0, 0, 3, ['Blow dry'], 'booked');
  addAppt(0, 12, 0, 3, 8, ['Body massage'], 'booked');
  addAppt(0, 13, 0, 1, 4, ['Facial'], 'booked');
  addAppt(0, 14, 0, 2, 5, ['Rebond'], 'booked');
  addAppt(0, 15, 30, 1, 6, ['Gel polish'], 'booked');
  addAppt(0, 16, 0, 0, 7, ['Haircut', 'Hot oil treatment'], 'booked');
  addAppt(1, 10, 0, 0, 9, ['Haircut'], 'booked');
  addAppt(1, 11, 0, 1, 10, ['Pedicure', 'Foot spa'], 'booked');
  addAppt(1, 13, 30, 3, 11, ['Facial'], 'booked');

  data.log = [
    { at: Date.now() - 3600000, message: 'Appointment booked for Ghast' },
    { at: Date.now() - 7200000, message: 'Sale No. 00120 completed' },
  ];
  return data;
}

export function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const lists = ['staff', 'services', 'products', 'clients', 'appointments', 'sales'];
    if (saved && saved.settings && lists.every((key) => Array.isArray(saved[key]))) {
      saved.log ??= [];
      return saved;
    }
  } catch {
    return createSeed();
  }
  return createSeed();
}

export const saveData = (data) => localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
export const resetData = () => localStorage.removeItem(STORAGE_KEY);