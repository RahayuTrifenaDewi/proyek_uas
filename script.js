// URL Web App Google Apps Script untuk kirim, perbarui & ambil data pesanan
const SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbwk5foGgXCEGOl0BHF0Wnmbw-7mc86Qf-UwH6KV0qjl2i7Bl0SuUnPTTnA5Li72aYcWOQ/exec";

// PIN akses Dashboard Admin
const ADMIN_PIN = "22022008";

// Interval auto-cek status (dalam milidetik, 5000 = 5 detik)
const POLL_INTERVAL_MS = 5000;

// Data awal menu D'BestO Cabang Lalamentik
const defaultProducts = [
  { id: 1, name: "Ayam Ekstra", category: "Ayam Goreng", price: 18000, stock: 30, bestSeller: true, desc: "Ayam goreng ukuran ekstra renyah khas D'BestO dengan bumbu meresap." },
  { id: 2, name: "Fried Chicken Original", category: "Ayam Goreng", price: 15000, stock: 40, bestSeller: false, desc: "Potongan ayam goreng krispi gurih pilihan keluarga." },
  { id: 3, name: "Paket Ayam Geprek", category: "Ayam Goreng", price: 20000, stock: 25, bestSeller: false, desc: "Ayam krispi dengan sambal bawang pedas segar + nasi hangat." },
  { id: 4, name: "D'BestO Beef Burger", category: "Burger", price: 17000, stock: 20, bestSeller: false, desc: "Roti burger lembut dengan daging sapi panggang, keju, dan sayuran." },
  { id: 5, name: "Crispy Chicken Steak", category: "Steak", price: 22000, stock: 15, bestSeller: false, desc: "Steak ayam krispi disajikan dengan saus lada hitam / barbeku." },
  { id: 6, name: "Es Teh Manis & Nasi", category: "Minuman", price: 8000, stock: 50, bestSeller: false, desc: "Paket pendamping nasi putih pulen dan es teh manis segar." }
];

// Ambil data dari localStorage atau gunakan data awal
let products = JSON.parse(localStorage.getItem('dbesto_products')) || defaultProducts;
let orders = JSON.parse(localStorage.getItem('dbesto_orders')) || [];
let cart = [];

// State pelacakan status otomatis
let trackedInvoice = "";
let lastRenderedStatus = "";
let statusPollTimer = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function saveData() {
  localStorage.setItem('dbesto_products', JSON.stringify(products));
  localStorage.setItem('dbesto_orders', JSON.stringify(orders));
}

function kirimPesananKeSheet(orderData) {
  if (!SHEET_WEBHOOK_URL) return;

  fetch(SHEET_WEBHOOK_URL, {
    method: "POST",
    mode: "no-cors",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(orderData)
  }).catch((err) => {
    console.error("Gagal mengirim ke Google Sheets:", err);
  });
}

function updateStatusDiSheet(noFaktur, status) {
  if (!SHEET_WEBHOOK_URL || !noFaktur) return;

  fetch(SHEET_WEBHOOK_URL, {
    method: "POST",
    mode: "no-cors",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      action: "updateStatus",
      noFaktur: String(noFaktur).trim(),
      status: String(status || "Baru").trim()
    })
  }).catch((err) => {
    console.error("Gagal memperbarui status di Google Sheets:", err);
  });
}

async function ambilPesananDariSheet() {
  if (!SHEET_WEBHOOK_URL) return [];

  try {
    const response = await fetch(SHEET_WEBHOOK_URL, { cache: "no-store" });
    const result = await response.json();
    return Array.isArray(result.orders) ? result.orders : [];
  } catch (err) {
    console.error("Gagal mengambil data dari Google Sheets:", err);
    return [];
  }
}

function stopStatusPolling() {
  if (statusPollTimer) {
    clearInterval(statusPollTimer);
    statusPollTimer = null;
  }
}

function startStatusPolling(invoice) {
  stopStatusPolling();
  trackedInvoice = String(invoice || '').trim().toUpperCase();
  if (!trackedInvoice) return;

  statusPollTimer = setInterval(() => {
    muatStatusFaktur(trackedInvoice, { silent: true });
  }, POLL_INTERVAL_MS);
}

function renderStatusCard(found, isLivePolling = false) {
  const resultEl = document.getElementById('track-order-result');
  if (!resultEl) return;

  let badgeBg = '#fef3c7';
  let badgeColor = '#92400e';
  let keterangan = 'Pesanan baru diterima dan menunggu diproses.';

  if (found.status === 'Diproses') {
    badgeBg = '#dbeafe';
    badgeColor = '#1e40af';
    keterangan = "Pesanan sedang disiapkan di dapur D'BestO Cabang Lalamentik.";
  } else if (found.status === 'Selesai') {
    badgeBg = '#dcfce7';
    badgeColor = '#166534';
    keterangan = 'Pesanan sudah selesai diproses / siap diambil atau diterima.';
  }

  const liveNote = isLivePolling && found.status !== 'Selesai'
    ? ' • Pemantauan otomatis aktif (tiap 5 detik)'
    : found.status === 'Selesai'
      ? ' • Pesanan selesai'
      : '';

  resultEl.innerHTML = `
    <div style="padding:14px; border-radius:8px; border:1px solid #e5e7eb; background:#f9fafb;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <div><strong>No. Faktur: ${escapeHtml(found.invoice)}</strong> — ${escapeHtml(found.name)}</div>
        <span style="padding:4px 10px; border-radius:999px; font-weight:bold; background:${badgeBg}; color:${badgeColor};">
          ${escapeHtml(found.status)}
        </span>
      </div>
      <p style="margin:8px 0 4px;"><strong>Menu:</strong> ${escapeHtml(found.items)}</p>
      <p style="margin:0 0 6px;"><strong>Total:</strong> Rp ${Number(found.total || 0).toLocaleString('id-ID')}</p>
      <small style="color:#555;">${escapeHtml(keterangan + liveNote)}</small>
    </div>
  `;
}

async function muatStatusFaktur(queryInvoice, { silent = false } = {}) {
  const resultEl = document.getElementById('track-order-result');
  if (!resultEl) return;

  const cleanQuery = String(queryInvoice || '').trim().toUpperCase();
  if (!cleanQuery) return;

  if (!silent) {
    resultEl.innerHTML = '<p style="color:#666;">Mencari status pesanan...</p>';
  }

  const sheetOrders = await ambilPesananDariSheet();
  const fromSheet = sheetOrders.find(
    o => String(o.noFaktur || '').trim().toUpperCase() === cleanQuery
  );

  const localIndex = orders.findIndex(
    o => String(o.invoice || '').trim().toUpperCase() === cleanQuery
  );
  const fromLocal = localIndex > -1 ? orders[localIndex] : null;

  if (fromSheet && fromLocal) {
    const sheetStatus = fromSheet.status || 'Baru';
    if (fromLocal.status !== sheetStatus) {
      orders[localIndex].status = sheetStatus;
      saveData();
    }
  }

  const found = fromSheet
    ? {
        invoice: fromSheet.noFaktur,
        name: fromSheet.pelanggan,
        items: fromSheet.pesanan,
        total: fromSheet.total,
        status: fromSheet.status || 'Baru'
      }
    : fromLocal;

  if (!found) {
    if (!silent) {
      stopStatusPolling();
      resultEl.innerHTML = `
        <div style="padding:12px; border-radius:8px; background:#fef2f2; color:#991b1b;">
          Pesanan dengan nomor faktur <strong>${escapeHtml(cleanQuery)}</strong> tidak ditemukan. Pastikan penulisan nomor faktur sudah benar.
        </div>
      `;
    }
    return;
  }

  if (silent && found.status === lastRenderedStatus) {
    return;
  }

  lastRenderedStatus = found.status;
  renderStatusCard(found, true);

  if (found.status === 'Selesai') {
    stopStatusPolling();
  }
}

// Cek Status Pesanan untuk Pelanggan & Mulai Auto-Polling
async function cekStatusPesanan(event) {
  event.preventDefault();
  const inputEl = document.getElementById('track-invoice-input');
  if (!inputEl) return;

  const queryInvoice = inputEl.value.trim().toUpperCase();
  if (!queryInvoice) return;

  lastRenderedStatus = "";
  await muatStatusFaktur(queryInvoice, { silent: false });
  startStatusPolling(queryInvoice);
}

function toggleTrackerModal() {
  const modal = document.getElementById('tracker-modal');
  if (!modal) return;
  modal.classList.toggle('hidden');

  if (!modal.classList.contains('hidden')) {
    const inputEl = document.getElementById('track-invoice-input');
    if (inputEl) {
      inputEl.focus();
      if (inputEl.value.trim()) {
        startStatusPolling(inputEl.value.trim().toUpperCase());
      }
    }
  } else {
    stopStatusPolling();
  }
}

// Render Katalog Menu
function renderMenu(category = 'Semua') {
  const grid = document.getElementById('menu-grid');
  grid.innerHTML = '';

  const filtered = category === 'Semua' ? products : products.filter(p => p.category === category);

  filtered.forEach(item => {
    const card = document.createElement('div');
    card.className = 'menu-card';
    card.innerHTML = `
      ${item.bestSeller ? '<span class="badge-bestseller">★ Best Seller</span>' : ''}
      <div>
        <small style="color:#888">${escapeHtml(item.category)}</small>
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.desc)}</p>
      </div>
      <div>
        <div class="menu-price">Rp ${Number(item.price).toLocaleString('id-ID')}</div>
        <div class="menu-stock">Stok tersedia: <strong>${item.stock}</strong></div>
        <button class="btn-primary full-width" onclick="addToCart(${item.id})" ${item.stock <= 0 ? 'disabled' : ''}>
          ${item.stock > 0 ? '+ Tambah ke Keranjang' : 'Stok Habis'}
        </button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function filterMenu(category, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderMenu(category);
}

// Keranjang Belanja
function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;
  const existing = cart.find(c => c.id === productId);

  if (existing) {
    if (existing.qty < product.stock) existing.qty++;
    else alert('Jumlah melebihi stok yang tersedia!');
  } else {
    cart.push({ id: product.id, name: product.name, price: product.price, qty: 1 });
  }
  updateCartUI();
}

function changeQty(productId, delta) {
  const index = cart.findIndex(c => c.id === productId);
  const product = products.find(p => p.id === productId);
  if (index > -1 && product) {
    const newQty = cart[index].qty + delta;
    if (newQty <= 0) cart.splice(index, 1);
    else if (newQty <= product.stock) cart[index].qty = newQty;
  }
  updateCartUI();
}

function updateCartUI() {
  const totalCount = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById('cart-count').innerText = totalCount;

  const list = document.getElementById('cart-items-list');
  if (cart.length === 0) {
    list.innerHTML = '<p style="color:#777; text-align:center;">Keranjang masih kosong.</p>';
    document.getElementById('cart-total-price').innerText = 'Rp 0';
    return;
  }

  let totalPrice = 0;
  list.innerHTML = cart.map(item => {
    const subtotal = item.price * item.qty;
    totalPrice += subtotal;
    return `
      <div class="cart-item-row">
        <div><strong>${escapeHtml(item.name)}</strong><br><small>Rp ${Number(item.price).toLocaleString('id-ID')} x ${item.qty}</small></div>
        <div>
          <button type="button" onclick="changeQty(${item.id}, -1)">-</button>
          <span style="margin:0 6px;">${item.qty}</span>
          <button type="button" onclick="changeQty(${item.id}, 1)">+</button>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('cart-total-price').innerText = 'Rp ' + totalPrice.toLocaleString('id-ID');
}

function toggleCart() {
  document.getElementById('cart-modal').classList.toggle('hidden');
  updateCartUI();
}

function toggleQrisPreview() {
  const method = document.getElementById('payment-method').value;
  const qrisBox = document.getElementById('qris-box');
  if (method === 'QRIS') qrisBox.classList.remove('hidden');
  else qrisBox.classList.add('hidden');
}

// Proses Checkout & Kurangi Stok Otomatis
function submitOrder(event) {
  event.preventDefault();
  if (cart.length === 0) return alert('Keranjang belanja masih kosong!');

  const name = document.getElementById('cust-name').value.trim();
  const contact = document.getElementById('cust-contact').value.trim();
  const note = document.getElementById('cust-note').value.trim() || '-';
  const method = document.getElementById('payment-method').value;
  const total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const invoice = 'INV-' + Date.now().toString().slice(-6);

  // Kurangi stok barang
  cart.forEach(cItem => {
    const prod = products.find(p => p.id === cItem.id);
    if (prod) prod.stock = Math.max(0, prod.stock - cItem.qty);
  });

  const newOrder = {
    invoice,
    name,
    contact,
    note,
    method,
    total,
    items: cart.map(i => `${i.name} (${i.qty}x)`).join(', '),
    status: 'Baru'
  };

  orders.unshift(newOrder);
  saveData();

  // Kirim pesanan ke Google Sheets
  kirimPesananKeSheet({
    noFaktur: newOrder.invoice,
    pelanggan: newOrder.name,
    kontak: newOrder.contact,
    pesanan: newOrder.items,
    catatan: newOrder.note,
    metode: newOrder.method,
    total: newOrder.total,
    status: newOrder.status
  });

  // Tampilkan Struk Konfirmasi
  document.getElementById('receipt-details').innerHTML = `
    <p style="margin:10px 0;"><strong>No. Faktur:</strong> ${escapeHtml(invoice)}</p>
    <p><strong>Pemesan:</strong> ${escapeHtml(name)} (${escapeHtml(contact)})</p>
    <p><strong>Pesanan:</strong> ${escapeHtml(newOrder.items)}</p>
    <p><strong>Catatan:</strong> ${escapeHtml(note)}</p>
    <p><strong>Metode Bayar:</strong> ${escapeHtml(method)}</p>
    <p style="margin-top:8px; font-size:1.1rem;"><strong>Total: Rp ${Number(total).toLocaleString('id-ID')}</strong></p>
    <p style="margin-top:6px; font-size:0.88rem; color:#555;">Simpan No. Faktur <strong>${escapeHtml(invoice)}</strong> untuk mengecek status pesanan Anda.</p>
  `;

  cart = [];
  updateCartUI();
  document.getElementById('checkout-form').reset();
  document.getElementById('qris-box').classList.add('hidden');
  document.getElementById('cart-modal').classList.add('hidden');
  document.getElementById('receipt-modal').classList.remove('hidden');
  renderMenu();
}

function closeReceipt() {
  document.getElementById('receipt-modal').classList.add('hidden');
}

function switchView(view) {
  const custView = document.getElementById('customer-view');
  const adminView = document.getElementById('admin-view');
  const btnCust = document.getElementById('btn-customer-mode');
  const btnAdmin = document.getElementById('btn-admin-mode');

  if (view === 'customer') {
    custView.classList.remove('hidden');
    adminView.classList.add('hidden');
    btnCust.classList.add('active');
    btnAdmin.classList.remove('active');
    renderMenu();
  } else {
    stopStatusPolling();
    const inputPin = prompt("Masukkan PIN Admin:");
    if (inputPin !== ADMIN_PIN) {
      alert("PIN salah! Akses Dashboard Admin khusus pengelola.");
      return;
    }
    custView.classList.add('hidden');
    adminView.classList.remove('hidden');
    btnCust.classList.remove('active');
    btnAdmin.classList.add('active');
    renderAdminDashboard();
  }
}

function perbaruiStatistikDashboard(sheetOrders = []) {
  const mergedMap = new Map();

  orders.forEach(o => {
    const key = String(o.invoice || '').trim().toUpperCase();
    if (key) mergedMap.set(key, Number(o.total) || 0);
  });

  sheetOrders.forEach(so => {
    const key = String(so.noFaktur || '').trim().toUpperCase();
    if (key && !mergedMap.has(key)) {
      mergedMap.set(key, Number(so.total) || 0);
    }
  });

  const totalOrdersCount = mergedMap.size;
  let totalRevenue = 0;
  mergedMap.forEach(val => {
    totalRevenue += val;
  });

  const totalOrdersEl = document.getElementById('stat-total-orders');
  const totalRevenueEl = document.getElementById('stat-total-revenue');
  if (totalOrdersEl) totalOrdersEl.innerText = totalOrdersCount;
  if (totalRevenueEl) totalRevenueEl.innerText = 'Rp ' + totalRevenue.toLocaleString('id-ID');
}

function renderSheetOrders(sheetOrders) {
  const orderTbody = document.getElementById('admin-orders-tbody');
  if (!orderTbody) return;

  const existingInvoices = new Set(
    orders.map(o => String(o.invoice || '').trim().toUpperCase())
  );

  const activeSheetOrders = (sheetOrders || []).filter(so => {
    const inv = String(so.noFaktur || '').trim().toUpperCase();
    const st = String(so.status || 'Baru').trim();
    return inv && !existingInvoices.has(inv) && st !== 'Selesai';
  });

  if (activeSheetOrders.length === 0) return;

  if (orderTbody.querySelector('td[colspan]')) {
    orderTbody.innerHTML = '';
  }

  activeSheetOrders.forEach(so => {
    const cleanInvoice = String(so.noFaktur).trim();
    if (orderTbody.querySelector(`tr[data-invoice="${CSS.escape(cleanInvoice)}"]`)) {
      return;
    }

    const currentStatus = so.status || 'Baru';
    const tr = document.createElement('tr');
    tr.dataset.invoice = cleanInvoice;
    tr.innerHTML = `
      <td><strong>${escapeHtml(cleanInvoice)}</strong></td>
      <td>${escapeHtml(so.pelanggan || '-')}<br><small>${escapeHtml(so.kontak || '-')}</small></td>
      <td>${escapeHtml(so.pesanan || '-')}<br><small>Catatan: ${escapeHtml(so.catatan || '-')}</small></td>
      <td>Rp ${Number(so.total || 0).toLocaleString('id-ID')}</td>
      <td>${escapeHtml(so.metode || '-')}</td>
      <td>
        <select class="sheet-status-select">
          <option value="Baru" ${currentStatus === 'Baru' ? 'selected' : ''}>Baru</option>
          <option value="Diproses" ${currentStatus === 'Diproses' ? 'selected' : ''}>Diproses</option>
          <option value="Selesai" ${currentStatus === 'Selesai' ? 'selected' : ''}>Selesai</option>
        </select>
      </td>
    `;

    const selectEl = tr.querySelector('.sheet-status-select');
    if (selectEl) {
      selectEl.addEventListener('change', function () {
        handleSheetOrderStatusChange(cleanInvoice, this.value, this);
      });
    }

    orderTbody.appendChild(tr);
  });
}

function handleSheetOrderStatusChange(invoice, newStatus, selectEl) {
  const cleanInvoice = String(invoice || '').trim();
  if (!cleanInvoice) return;

  updateStatusDiSheet(cleanInvoice, newStatus);

  const localIdx = orders.findIndex(
    o => String(o.invoice || '').trim().toUpperCase() === cleanInvoice.toUpperCase()
  );
  if (localIdx > -1) {
    orders[localIdx].status = newStatus;
    saveData();
  }

  if (newStatus === 'Selesai') {
    const row = selectEl ? selectEl.closest('tr') : null;
    if (row) {
      row.remove();
    }
    const orderTbody = document.getElementById('admin-orders-tbody');
    if (orderTbody && orderTbody.children.length === 0) {
      orderTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Belum ada pesanan aktif.</td></tr>';
    }
  }
}

// Render Dashboard Admin
function renderAdminDashboard() {
  perbaruiStatistikDashboard([]);

  const activeLocalOrders = orders
    .map((order, originalIndex) => ({ order, originalIndex }))
    .filter(item => String(item.order.status || 'Baru').trim() !== 'Selesai');

  const orderTbody = document.getElementById('admin-orders-tbody');
  orderTbody.innerHTML = activeLocalOrders.length === 0
    ? '<tr><td colspan="6" style="text-align:center;">Belum ada pesanan aktif.</td></tr>'
    : activeLocalOrders.map(({ order: o, originalIndex: idx }) => `
      <tr data-invoice="${escapeHtml(o.invoice)}">
        <td><strong>${escapeHtml(o.invoice)}</strong></td>
        <td>${escapeHtml(o.name)}<br><small>${escapeHtml(o.contact)}</small></td>
        <td>${escapeHtml(o.items)}<br><small>Catatan: ${escapeHtml(o.note)}</small></td>
        <td>Rp ${Number(o.total || 0).toLocaleString('id-ID')}</td>
        <td>${escapeHtml(o.method)}</td>
        <td>
          <select onchange="updateOrderStatus(${idx}, this.value)">
            <option value="Baru" ${o.status === 'Baru' ? 'selected' : ''}>Baru</option>
            <option value="Diproses" ${o.status === 'Diproses' ? 'selected' : ''}>Diproses</option>
            <option value="Selesai" ${o.status === 'Selesai' ? 'selected' : ''}>Selesai</option>
          </select>
        </td>
      </tr>
    `).join('');

  const stockTbody = document.getElementById('admin-stock-tbody');
  stockTbody.innerHTML = products.map(p => `
    <tr>
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td>${escapeHtml(p.category)}</td>
      <td>Rp ${Number(p.price || 0).toLocaleString('id-ID')}</td>
      <td class="${p.stock < 10 ? 'low-stock' : ''}">${p.stock} ${p.stock < 10 ? '(Menipis!)' : ''}</td>
      <td>
        <button onclick="adjustStock(${p.id}, 5)">+5 Stok</button>
        <button onclick="adjustStock(${p.id}, -1)">-1</button>
      </td>
    </tr>
  `).join('');

  ambilPesananDariSheet().then(sheetOrders => {
    perbaruiStatistikDashboard(sheetOrders);
    if (sheetOrders.length > 0) {
      renderSheetOrders(sheetOrders);
    }
  });
}

function updateOrderStatus(index, newStatus) {
  const targetOrder = orders[index];
  if (!targetOrder) return;

  targetOrder.status = newStatus;
  saveData();
  updateStatusDiSheet(targetOrder.invoice, newStatus);
  renderAdminDashboard();
}

function adjustStock(productId, amount) {
  const prod = products.find(p => p.id === productId);
  if (prod) {
    prod.stock = Math.max(0, prod.stock + amount);
    saveData();
    renderAdminDashboard();
  }
}

// Jalankan saat halaman pertama kali dibuka
renderMenu();