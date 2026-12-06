import {
  $,
  STATUS_LABELS,
  clientName,
  endOf,
  escapeHtml,
  find,
  formatClock,
  formatDate,
  formatLongDate,
  formatPeso,
  formatSaleNo,
  formatTime,
  getClientStats,
  getDailyRevenue,
  getLowStock,
  getStaffStats,
  getTopServices,
  monthStart,
  revenueOf,
  salesSince,
  staffName,
  startOfDay,
  sum,
} from './store.js';

export const SLOT_HEIGHT = 28;
const MINUTE_MS = 60000;
const list = (items, empty) => items.join('') || `<li class="list-empty">${empty}</li>`;
const hhmm = (hour) => `${String(hour).padStart(2, '0')}:00`;

function servicesLabel(data, appointment) {
  return appointment.serviceIds.map((id) => find(data.services, id)?.name).filter(Boolean).join(', ') || 'No services';
}

export function renderDashboard(data) {
  const today = startOfDay(Date.now());
  const todaySales = salesSince(data, today);
  const monthSales = salesSince(data, monthStart());
  const todays = data.appointments.filter((item) => startOfDay(item.start) === today).sort((a, b) => a.start - b.start);
  const finished = todays.filter((item) => item.status === 'done').length;
  const low = getLowStock(data);

  $('#kRevenue').textContent = formatPeso(revenueOf(todaySales));
  $('#kRevenueNote').textContent = `${todaySales.length} sale${todaySales.length === 1 ? '' : 's'}, ${formatPeso(sum(todaySales, (sale) => sale.tip))} in tips`;
  $('#kAppts').textContent = `${finished} of ${todays.length}`;
  $('#kApptsNote').textContent = 'Completed so far';
  $('#kMonth').textContent = formatPeso(revenueOf(monthSales));
  $('#kMonthNote').textContent = `${monthSales.length} sales this month`;
  $('#kLow').textContent = low.length;
  $('#kLowNote').textContent = low.length ? 'Needs restocking' : 'Everything is stocked';

  $('#todayList').innerHTML = list(todays.map((item) => `
    <li>
      <span class="time">${formatTime(item.start)}</span>
      <div><strong>${escapeHtml(clientName(data, item.clientId))}</strong><small>${escapeHtml(servicesLabel(data, item))}, with ${escapeHtml(staffName(data, item.staffId))}</small></div>
      <span class="chip ${item.status}">${STATUS_LABELS[item.status]}</span>
      ${item.status === 'booked' || item.status === 'inservice' ? `<button class="chip-btn" data-checkout="${item.id}">Check out</button>` : '<span></span>'}
    </li>`), 'No appointments today.');

  $('#staffToday').innerHTML = list(getStaffStats(data, today).map(({ member, count, revenue, commission }) => `
    <li><span class="dot" style="--c:${member.color}"></span><div><strong>${escapeHtml(member.name)}</strong><small>${count} sale${count === 1 ? '' : 's'}, ${formatPeso(commission)} commission</small></div><b>${formatPeso(revenue)}</b></li>`), 'No staff yet.');

  $('#topServices').innerHTML = list(getTopServices(data, monthStart()).map((item) => `
    <li><div><strong>${escapeHtml(item.name)}</strong><small>${item.count} time${item.count === 1 ? '' : 's'}</small></div><b>${formatPeso(item.revenue)}</b></li>`), 'No services sold this month.');

  $('#lowStock').innerHTML = list(low.map((item) => `
    <li><div><strong>${escapeHtml(item.name)}</strong><small>Alert at ${item.low}</small></div><b class="late">${item.stock} left</b></li>`), 'All products are stocked.');

  $('#activity').innerHTML = list(data.log.slice(0, 6).map((entry) => `
    <li><div><strong>${escapeHtml(entry.message)}</strong><small>${new Date(entry.at).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div></li>`), 'No activity yet.');
}

export function renderSchedule(data, viewDate) {
  const { open, close } = data.settings;
  const rows = (close - open) * 2;
  const now = Date.now();
  const nowOffset = ((now - viewDate) / MINUTE_MS - open * 60) / 30 * SLOT_HEIGHT;
  const showNow = startOfDay(now) === viewDate && nowOffset >= 0 && nowOffset <= rows * SLOT_HEIGHT;
  const day = data.appointments.filter((item) => startOfDay(item.start) === viewDate);

  const gutter = Array.from({ length: close - open }, (_, index) => `<span style="top:${index * 2 * SLOT_HEIGHT}px">${formatClock(hhmm(open + index))}</span>`).join('');
  const heads = data.staff.map((member) => `<div class="head" style="--c:${member.color}"><i></i><strong>${escapeHtml(member.name)}</strong><small>${escapeHtml(member.role)}</small></div>`).join('');
  const columns = data.staff.map((member) => `
    <div class="col" data-staff="${member.id}" style="--c:${member.color}">
      ${day.filter((item) => item.staffId === member.id).map((item) => `
        <button class="appt ${item.status}" data-appt="${item.id}" style="top:${((item.start - viewDate) / MINUTE_MS - open * 60) / 30 * SLOT_HEIGHT}px;height:${item.minutes / 30 * SLOT_HEIGHT - 3}px">
          <strong>${escapeHtml(clientName(data, item.clientId))}</strong><span>${formatTime(item.start)} to ${formatTime(endOf(item))}</span><em>${escapeHtml(servicesLabel(data, item))}</em>
        </button>`).join('')}
      ${showNow ? `<span class="now" style="top:${nowOffset}px"></span>` : ''}
    </div>`).join('');

  const board = $('#board');
  board.style.setProperty('--cols', data.staff.length || 1);
  board.style.setProperty('--slot', `${SLOT_HEIGHT}px`);
  board.innerHTML = `<div class="corner"></div>${heads}<div class="gutter" style="height:${rows * SLOT_HEIGHT}px">${gutter}</div>${columns}`;
  $('#dayLabel').textContent = formatLongDate(viewDate);
}

export function renderClients(data, search) {
  const query = search.trim().toLowerCase();
  const rows = data.clients.filter((client) => `${client.name} ${client.phone}`.toLowerCase().includes(query));
  $('#clientRows').innerHTML = rows.map((client) => {
    const stats = getClientStats(data, client.id);
    return `
    <tr>
      <td><strong>${escapeHtml(client.name)}</strong><small>${escapeHtml([client.phone, client.notes].filter(Boolean).join(', '))}</small></td>
      <td>${stats.visits}</td>
      <td class="num">${formatPeso(stats.spent)}</td>
      <td class="num">${stats.points}</td>
      <td>${stats.last ? formatDate(stats.last) : '<span class="muted">Never</span>'}</td>
      <td class="row-actions"><button class="link" data-act="edit" data-kind="clients" data-id="${client.id}">Edit</button><button class="link danger" data-act="delete" data-kind="clients" data-id="${client.id}">Delete</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">No clients found.</td></tr>';
}

const actions = (kind, id) => `<td class="row-actions"><button class="link" data-act="edit" data-kind="${kind}" data-id="${id}">Edit</button><button class="link danger" data-act="delete" data-kind="${kind}" data-id="${id}">Delete</button></td>`;

export function renderServices(data) {
  $('#serviceRows').innerHTML = [...data.services].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)).map((service) => `
    <tr><td><strong>${escapeHtml(service.name)}</strong></td><td><span class="tag">${escapeHtml(service.category)}</span></td><td>${service.minutes} min</td><td class="num">${formatPeso(service.price)}</td>${actions('services', service.id)}</tr>`).join('');
}

export function renderProducts(data) {
  $('#productRows').innerHTML = data.products.map((product) => `
    <tr><td><strong>${escapeHtml(product.name)}</strong></td><td class="num">${formatPeso(product.price)}</td><td class="num">${product.stock}</td>
    <td>${product.stock <= product.low ? '<span class="chip noshow">Low stock</span>' : '<span class="chip done">In stock</span>'}</td>${actions('products', product.id)}</tr>`).join('');
}

export function renderStaff(data) {
  const stats = getStaffStats(data, monthStart());
  $('#staffRows').innerHTML = stats.map(({ member, revenue, commission }) => `
    <tr><td><span class="dot" style="--c:${member.color}"></span><strong>${escapeHtml(member.name)}</strong></td><td>${escapeHtml(member.role)}</td><td>${member.rate}%</td><td class="num">${formatPeso(revenue)}</td><td class="num"><b>${formatPeso(commission)}</b></td>${actions('staff', member.id)}</tr>`).join('');
}

export function renderSales(data, days) {
  const since = startOfDay(Date.now()) - (days - 1) * 86400000;
  const sales = salesSince(data, since).sort((a, b) => b.at - a.at);
  const daily = getDailyRevenue(data, days);
  const peak = Math.max(...daily.map((entry) => entry.total), 1);
  const step = days > 10 ? Math.ceil(days / 7) : 1;

  $('#sRevenue').textContent = formatPeso(revenueOf(sales));
  $('#sTips').textContent = formatPeso(sum(sales, (sale) => sale.tip));
  $('#sCount').textContent = sales.length;
  $('#salesBars').innerHTML = daily.map((entry, index) => `
    <div class="bar-col" title="${formatDate(entry.day)}: ${formatPeso(entry.total)}"><span class="bar" style="height:${Math.max((entry.total / peak) * 100, 2)}%"></span><span class="bar-label">${index % step === 0 ? new Date(entry.day).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : ''}</span></div>`).join('');
  $('#salesRows').innerHTML = sales.map((sale) => `
    <tr><td>${formatDate(sale.at)}, ${formatTime(sale.at)}</td><td>${formatSaleNo(sale.no)}</td><td>${escapeHtml(clientName(data, sale.clientId))}</td><td>${escapeHtml(staffName(data, sale.staffId))}</td><td>${sale.method}</td><td class="num"><b>${formatPeso(sale.total)}</b></td>
    <td class="row-actions"><button class="link" data-act="receipt" data-id="${sale.id}">Receipt</button><button class="link danger" data-act="void" data-id="${sale.id}">Void</button></td></tr>`).join('');
  $('#salesEmpty').hidden = sales.length > 0;
}

export function renderReceipt(data, sale) {
  const row = (label, value) => `<tr><td>${label}</td><td class="right">${value}</td></tr>`;
  return `
    <section class="doc receipt">
      <header class="doc-head"><div><h1>${escapeHtml(data.settings.name)}</h1><p>Official Receipt</p></div><p>${formatSaleNo(sale.no)}</p></header>
      <p>${formatDate(sale.at)}, ${formatTime(sale.at)}</p>
      <p>Client: ${escapeHtml(clientName(data, sale.clientId))}. Served by ${escapeHtml(staffName(data, sale.staffId))}.</p>
      <table>${sale.items.map((item) => row(`${escapeHtml(item.name)}${item.qty > 1 ? ` x${item.qty}` : ''}`, formatPeso(item.price * item.qty))).join('')}
        ${row('Subtotal', formatPeso(sale.subtotal))}
        ${sale.discount ? row('Discount', `-${formatPeso(sale.discount)}`) : ''}
        ${sale.pointsUsed ? row('Points redeemed', `-${formatPeso(sale.pointsUsed)}`) : ''}
        ${sale.tip ? row('Tip', formatPeso(sale.tip)) : ''}
        ${row('<strong>Total</strong>', `<strong>${formatPeso(sale.total)}</strong>`)}
        ${row('Paid by', sale.method)}
      </table>
      <p class="thanks">Thank you for choosing ${escapeHtml(data.settings.name)}.</p>
    </section>`;
}