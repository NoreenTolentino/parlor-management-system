import {
  $,
  BLOCKING,
  METHODS,
  STAFF_COLORS,
  addLog,
  clientName,
  computeSale,
  endOf,
  find,
  findConflict,
  formatPeso,
  formatSaleNo,
  formatTime,
  fromDateTime,
  getClientStats,
  getTimeSlots,
  formatClock,
  isWithinHours,
  loadData,
  resetData,
  saveData,
  staffName,
  startOfDay,
  sum,
  toDateInput,
  toTimeInput,
  uid,
} from './store.js';
import {
  renderClients,
  renderDashboard,
  renderProducts,
  renderReceipt,
  renderSales,
  renderSchedule,
  renderServices,
  renderStaff,
} from './render.js';

const TOAST_MS = 6000;
const DAY_MS = 86400000;
const TITLES = { dashboard: 'Dashboard', schedule: 'Schedule', clients: 'Clients', services: 'Services', products: 'Products', staff: 'Staff', sales: 'Sales' };

const ENTITIES = {
  clients: { label: 'client', fields: [{ key: 'name', label: 'Full name', required: true }, { key: 'phone', label: 'Phone', type: 'tel' }, { key: 'notes', label: 'Notes' }] },
  services: { label: 'service', fields: [{ key: 'name', label: 'Service name', required: true }, { key: 'category', label: 'Category', required: true }, { key: 'minutes', label: 'Duration in minutes', type: 'number', min: 15, step: 15, required: true }, { key: 'price', label: 'Price', type: 'number', min: 0, step: 1, required: true }] },
  products: { label: 'product', fields: [{ key: 'name', label: 'Product name', required: true }, { key: 'price', label: 'Price', type: 'number', min: 0, step: 1, required: true }, { key: 'stock', label: 'In stock', type: 'number', min: 0, step: 1, required: true }, { key: 'low', label: 'Low stock alert at', type: 'number', min: 0, step: 1, required: true }] },
  staff: { label: 'staff member', fields: [{ key: 'name', label: 'Name', required: true }, { key: 'role', label: 'Role', required: true }, { key: 'rate', label: 'Commission %', type: 'number', min: 0, max: 100, step: 1, required: true }] },
};

let data = loadData();
let viewDate = startOfDay(Date.now());
let toastTimer = null;

const num = (selector) => Number($(selector).value) || 0;
const options = (items, selected, blank) => `${blank ? `<option value="">${blank}</option>` : ''}${items.map((item) => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${item.name.replace(/[<>&"]/g, '')}</option>`).join('')}`;

function render() {
  $('#pageDate').textContent = `${data.settings.name}, ${new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`;
  renderDashboard(data);
  renderSchedule(data, viewDate);
  renderClients(data, $('#clientSearch').value);
  renderServices(data);
  renderProducts(data);
  renderStaff(data);
  renderSales(data, Number($('#salesRange').value));
}

function showToast(message, onUndo) {
  $('#toastMessage').textContent = message;
  $('#toastUndo').hidden = !onUndo;
  $('#toastUndo').onclick = () => {
    $('#toast').hidden = true;
    onUndo();
  };
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, TOAST_MS);
}

function mutate(change, message) {
  const snapshot = JSON.stringify(data);
  change();
  addLog(data, message);
  saveData(data);
  render();
  showToast(message, () => {
    data = JSON.parse(snapshot);
    saveData(data);
    render();
  });
}

function setView(view) {
  document.body.dataset.view = view;
  $('#pageTitle').textContent = TITLES[view];
  document.querySelectorAll('[data-nav]').forEach((button) => button.classList.toggle('active', button.dataset.nav === view));
}

function checks(containerSelector, items, selectedIds, extra) {
  $(containerSelector).innerHTML = items.map((item) => `
    <label class="check"><input type="checkbox" value="${item.id}" ${selectedIds.includes(item.id) ? 'checked' : ''}><span>${item.name.replace(/[<>&"]/g, '')}</span><small>${extra(item)}</small><b>${formatPeso(item.price)}</b></label>`).join('');
}

const checked = (selector) => [...document.querySelectorAll(`${selector} input:checked`)].map((input) => input.value);

function defaultStart(day) {
  const base = day + data.settings.open * 3600000;
  if (day !== startOfDay(Date.now())) return base;
  const rounded = Math.ceil(Date.now() / 1800000) * 1800000;
  return Math.min(Math.max(rounded, base), day + (data.settings.close - 0.5) * 3600000);
}

function openAppt({ appt = null, staffId = data.staff[0]?.id, start = defaultStart(viewDate) } = {}) {
  if (!data.staff.length || !data.services.length) return showToast('Add at least one staff member and one service first.');
  $('#apptTitle').textContent = appt ? 'Edit appointment' : 'New appointment';
  $('#aId').value = appt?.id ?? '';
  $('#aClient').innerHTML = options(data.clients, appt?.clientId, 'Walk-in');
  $('#aStaff').innerHTML = options(data.staff, appt?.staffId ?? staffId);
  $('#aDate').value = toDateInput(appt?.start ?? start);
  $('#aTime').innerHTML = getTimeSlots(data.settings).map((slot) => `<option value="${slot}">${formatClock(slot)}</option>`).join('');
  $('#aTime').value = toTimeInput(appt?.start ?? start);
  checks('#aServices', data.services, appt?.serviceIds ?? [], (service) => `${service.minutes} min`);
  $('#aStatus').value = appt?.status ?? 'booked';
  $('#aStatus').disabled = appt?.status === 'done';
  $('#aNotes').value = appt?.notes ?? '';
  $('#aDelete').hidden = !appt || appt.status === 'done';
  $('#aCheckout').hidden = !appt || appt.status === 'done';
  updateAppt();
  $('#apptDialog').showModal();
}

function readAppt() {
  const services = checked('#aServices').map((id) => find(data.services, id));
  return {
    id: $('#aId').value,
    staffId: $('#aStaff').value,
    clientId: $('#aClient').value,
    serviceIds: services.map((service) => service.id),
    minutes: sum(services, (service) => service.minutes),
    total: sum(services, (service) => service.price),
    start: fromDateTime($('#aDate').value, $('#aTime').value),
    status: $('#aStatus').value,
    notes: $('#aNotes').value.trim(),
  };
}

function validateAppt(entry) {
  if (!entry.serviceIds.length) return 'Choose at least one service.';
  if (!isWithinHours(data.settings, entry.start, entry.minutes)) return 'This booking runs outside business hours.';
  if (BLOCKING.includes(entry.status) && findConflict(data, { ...entry, ignoreId: entry.id })) return `${staffName(data, entry.staffId)} is already booked at that time.`;
  return null;
}

function updateAppt() {
  const entry = readAppt();
  const error = validateAppt(entry);
  $('#aSummary').textContent = entry.serviceIds.length ? `${entry.minutes} minutes, ends at ${formatTime(entry.start + entry.minutes * 60000)}, ${formatPeso(entry.total)}` : 'Select the services for this appointment.';
  $('#aError').textContent = error ?? '';
  $('#aError').hidden = !error;
  $('#aSave').disabled = Boolean(error);
}

function saveAppt(event) {
  event.preventDefault();
  const entry = readAppt();
  if (validateAppt(entry)) return;
  const values = { clientId: entry.clientId, staffId: entry.staffId, serviceIds: entry.serviceIds, start: entry.start, minutes: entry.minutes, status: entry.status, notes: entry.notes };
  mutate(() => {
    if (entry.id) Object.assign(find(data.appointments, entry.id), values);
    else data.appointments.push({ id: uid(), saleId: null, ...values });
  }, entry.id ? 'Appointment updated' : `Appointment booked for ${clientName(data, entry.clientId)}`);
  $('#apptDialog').close();
}

function deleteAppt() {
  const id = $('#aId').value;
  mutate(() => { data.appointments = data.appointments.filter((item) => item.id !== id); }, 'Appointment deleted');
  $('#apptDialog').close();
}

function openCheckout(apptId = null) {
  const appt = apptId ? find(data.appointments, apptId) : null;
  $('#apptDialog').close();
  $('#cAppt').value = apptId ?? '';
  $('#cClient').innerHTML = options(data.clients, appt?.clientId, 'Walk-in');
  $('#cStaff').innerHTML = options(data.staff, appt?.staffId);
  checks('#cServices', data.services, appt?.serviceIds ?? [], (service) => `${service.minutes} min`);
  $('#cProducts').innerHTML = data.products.map((product) => `
    <label class="check qty"><span>${product.name.replace(/[<>&"]/g, '')}</span><small>${product.stock} in stock</small><b>${formatPeso(product.price)}</b><input type="number" min="0" max="${product.stock}" step="1" value="0" data-product="${product.id}"></label>`).join('');
  ['#cDiscount', '#cPoints', '#cTip'].forEach((selector) => { $(selector).value = 0; });
  $('#cMethod').innerHTML = METHODS.map((method) => `<option>${method}</option>`).join('');
  updateCheckout();
  $('#checkoutDialog').showModal();
}

function readCheckout() {
  return {
    staffId: $('#cStaff').value,
    clientId: $('#cClient').value,
    serviceIds: checked('#cServices'),
    products: [...document.querySelectorAll('#cProducts input')].map((input) => ({ id: input.dataset.product, qty: Number(input.value) || 0 })),
    discount: num('#cDiscount'),
    pointsUsed: num('#cPoints'),
    tip: num('#cTip'),
  };
}

function updateCheckout() {
  const input = readCheckout();
  const sale = computeSale(data, input);
  const balance = input.clientId ? getClientStats(data, input.clientId).points : 0;
  const stockShort = input.products.find((entry) => entry.qty > find(data.products, entry.id).stock);
  let error = null;
  if (!input.staffId) error = 'Choose the staff member who served the client.';
  else if (!sale.items.length) error = 'Add at least one service or product.';
  else if (input.discount + input.pointsUsed > sale.subtotal) error = 'Discount and points cannot exceed the subtotal.';
  else if (input.pointsUsed > balance) error = `This client only has ${balance} points.`;
  else if (stockShort) error = `Not enough stock for ${find(data.products, stockShort.id).name}.`;

  $('#cPointsHint').textContent = input.clientId ? `Available points: ${balance} (1 point is worth ${formatPeso(1)}).` : 'Walk-in clients cannot earn or use points.';
  const line = (label, value, cls = '') => `<li class="${cls}"><span>${label}</span><b>${value}</b></li>`;
  $('#cSummary').innerHTML = `${line('Subtotal', formatPeso(sale.subtotal))}${input.discount ? line('Discount', `-${formatPeso(input.discount)}`) : ''}${input.pointsUsed ? line('Points', `-${formatPeso(input.pointsUsed)}`) : ''}${input.tip ? line('Tip', formatPeso(input.tip)) : ''}${line('Total', formatPeso(sale.total), 'total')}${line(`Commission for ${staffName(data, input.staffId)}`, formatPeso(sale.commission), 'soft')}`;
  $('#cError').textContent = error ?? '';
  $('#cError').hidden = !error;
  $('#cSubmit').disabled = Boolean(error);
}

function completeSale(event) {
  event.preventDefault();
  const input = readCheckout();
  const sale = computeSale(data, input);
  const apptId = $('#cAppt').value;
  const no = data.settings.nextNo;
  mutate(() => {
    const record = { id: uid(), no, at: Date.now(), clientId: input.clientId, staffId: input.staffId, apptId: apptId || null, method: $('#cMethod').value, ...sale };
    data.sales.push(record);
    data.settings.nextNo += 1;
    sale.items.filter((item) => item.type === 'product').forEach((item) => { find(data.products, item.refId).stock -= item.qty; });
    const appt = apptId ? find(data.appointments, apptId) : null;
    if (appt) Object.assign(appt, { status: 'done', saleId: record.id });
  }, `Sale ${formatSaleNo(no)} completed, ${formatPeso(sale.total)}`);
  $('#checkoutDialog').close();
}

function voidSale(id) {
  const sale = find(data.sales, id);
  mutate(() => {
    sale.items.filter((item) => item.type === 'product').forEach((item) => {
      const product = find(data.products, item.refId);
      if (product) product.stock += item.qty;
    });
    data.sales = data.sales.filter((item) => item.id !== id);
    const appt = data.appointments.find((item) => item.saleId === id);
    if (appt) Object.assign(appt, { status: 'booked', saleId: null });
  }, `Sale ${formatSaleNo(sale.no)} voided`);
}

function openEntity(kind, item = null) {
  const config = ENTITIES[kind];
  $('#entityTitle').textContent = `${item ? 'Edit' : 'Add'} ${config.label}`;
  $('#entityForm').dataset.kind = kind;
  $('#entityForm').dataset.id = item?.id ?? '';
  $('#entityFields').innerHTML = config.fields.map((field) => `
    <label>${field.label}<input name="${field.key}" type="${field.type ?? 'text'}" ${field.required ? 'required' : ''} ${field.min !== undefined ? `min="${field.min}"` : ''} ${field.max !== undefined ? `max="${field.max}"` : ''} ${field.step ? `step="${field.step}"` : ''} value="${String(item?.[field.key] ?? '').replace(/"/g, '&quot;')}" maxlength="60"></label>`).join('');
  $('#entityDialog').showModal();
}

function saveEntity(event) {
  event.preventDefault();
  const { kind, id } = event.target.dataset;
  const values = {};
  ENTITIES[kind].fields.forEach((field) => {
    const raw = event.target.elements[field.key].value.trim();
    values[field.key] = field.type === 'number' ? Number(raw) : raw;
  });
  mutate(() => {
    if (id) Object.assign(find(data[kind], id), values);
    else data[kind].push({ id: uid(), ...values, ...(kind === 'staff' ? { color: STAFF_COLORS[data.staff.length % STAFF_COLORS.length] } : {}) });
  }, `${ENTITIES[kind].label[0].toUpperCase()}${ENTITIES[kind].label.slice(1)} ${id ? 'updated' : 'added'}`);
  $('#entityDialog').close();
}

function deleteEntity(kind, id) {
  const item = find(data[kind], id);
  if (kind === 'staff' && data.appointments.some((appt) => appt.staffId === id && appt.start >= startOfDay(Date.now()) && BLOCKING.includes(appt.status) && appt.status !== 'done')) {
    return showToast(`${item.name} still has upcoming appointments. Reassign or cancel them first.`);
  }
  mutate(() => { data[kind] = data[kind].filter((entry) => entry.id !== id); }, `${item.name} removed`);
}

function printHtml(html) {
  $('#printArea').innerHTML = html;
  window.print();
}

function exportSales() {
  const rows = [['Date', 'No.', 'Client', 'Staff', 'Payment', 'Subtotal', 'Discount', 'Points', 'Tip', 'Total']];
  [...data.sales].sort((a, b) => a.at - b.at).forEach((sale) => rows.push([new Date(sale.at).toLocaleString('en-PH'), formatSaleNo(sale.no), clientName(data, sale.clientId), staffName(data, sale.staffId), sale.method, sale.subtotal, sale.discount, sale.pointsUsed, sale.tip, sale.total]));
  download('sales.csv', 'text/csv', rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n'));
}

function download(name, type, content) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

function openSettings() {
  $('#sName').value = data.settings.name;
  $('#sOpen').value = data.settings.open;
  $('#sClose').value = data.settings.close;
  $('#sPoints').value = data.settings.pointsPer100;
  $('#settingsDialog').showModal();
}

function saveSettings(event) {
  event.preventDefault();
  if (num('#sOpen') >= num('#sClose')) return showToast('Opening hour must be earlier than closing hour.');
  mutate(() => {
    data.settings.name = $('#sName').value.trim();
    data.settings.open = num('#sOpen');
    data.settings.close = num('#sClose');
    data.settings.pointsPer100 = num('#sPoints');
  }, 'Settings saved');
  $('#settingsDialog').close();
}

function restoreBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  file.text().then((text) => {
    const restored = JSON.parse(text);
    if (!restored.settings || ['staff', 'services', 'products', 'clients', 'appointments', 'sales'].some((key) => !Array.isArray(restored[key]))) throw new Error('invalid');
    restored.log ??= [];
    mutate(() => { data = restored; }, 'Backup restored');
    $('#settingsDialog').close();
  }).catch(() => showToast('That file is not a valid backup.'));
  event.target.value = '';
}

function handleBoardClick(event) {
  const block = event.target.closest('[data-appt]');
  if (block) return openAppt({ appt: find(data.appointments, block.dataset.appt) });
  const column = event.target.closest('.col');
  if (!column) return;
  const slot = Math.floor((event.clientY - column.getBoundingClientRect().top) / Number($('#board').style.getPropertyValue('--slot').replace('px', '')));
  openAppt({ staffId: column.dataset.staff, start: viewDate + (data.settings.open * 60 + slot * 30) * 60000 });
}

function handleTableClick(event) {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const { act, kind, id } = button.dataset;
  if (act === 'edit') openEntity(kind, find(data[kind], id));
  if (act === 'delete') deleteEntity(kind, id);
  if (act === 'receipt') printHtml(renderReceipt(data, find(data.sales, id)));
  if (act === 'void') voidSale(id);
}

function init() {
  document.querySelectorAll('[data-nav]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.nav)));
  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => openEntity(button.dataset.add)));

  $('#newAppt').addEventListener('click', () => openAppt());
  $('#newSale').addEventListener('click', () => openCheckout());
  $('#openSettings').addEventListener('click', openSettings);
  $('#prevDay').addEventListener('click', () => { viewDate -= DAY_MS; render(); });
  $('#nextDay').addEventListener('click', () => { viewDate += DAY_MS; render(); });
  $('#today').addEventListener('click', () => { viewDate = startOfDay(Date.now()); render(); });
  $('#board').addEventListener('click', handleBoardClick);
  $('#todayList').addEventListener('click', (event) => { const button = event.target.closest('[data-checkout]'); if (button) openCheckout(button.dataset.checkout); });

  ['#clientRows', '#serviceRows', '#productRows', '#staffRows', '#salesRows'].forEach((selector) => $(selector).addEventListener('click', handleTableClick));
  $('#clientSearch').addEventListener('input', render);
  $('#salesRange').addEventListener('change', render);
  $('#exportSales').addEventListener('click', exportSales);

  $('#apptForm').addEventListener('input', updateAppt);
  $('#apptForm').addEventListener('change', updateAppt);
  $('#apptForm').addEventListener('submit', saveAppt);
  $('#aDelete').addEventListener('click', deleteAppt);
  $('#aCheckout').addEventListener('click', () => openCheckout($('#aId').value));

  $('#checkoutForm').addEventListener('input', updateCheckout);
  $('#checkoutForm').addEventListener('change', updateCheckout);
  $('#checkoutForm').addEventListener('submit', completeSale);

  $('#entityForm').addEventListener('submit', saveEntity);
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#backupBtn').addEventListener('click', () => download('parlor-backup.json', 'application/json', JSON.stringify(data, null, 2)));
  $('#restoreInput').addEventListener('change', restoreBackup);
  $('#resetBtn').addEventListener('click', () => { if (confirm('Replace all current data with the sample data?')) { resetData(); location.reload(); } });

  render();
}

init();