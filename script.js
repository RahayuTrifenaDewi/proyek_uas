// URL Web App Google Apps Script untuk kirim & ambil data pesanan
const SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbwMCNuiP5wwVDoHYEXQCchCnYiMsfr8E68Luu8vYms5EFDX1byEdkpffMC2KA7OUbyCbw/exec";

// PIN akses Dashboard Admin
const ADMIN_PIN = "22022008";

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

async function ambilPesananDariSheet() {
  if (!SHEET_WEBHOOK_URL) return [];

  try {
    const response = await fetch(SHEET_WEBHOOK_URL);
    const result = await response.json();
    return Array.isArray(result.orders) ? result.orders : [];
  } catch (err) {
    console.error("Gagal mengambil data dari Google Sheets:", err);
    return [];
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
        <small style="color:#888">${item.category}</small>
        <h3>${item.name}</h3>
        <p>${item.desc}</p>
      </div>
      <div>
        <div class="menu-price">Rp ${item.price.toLocaleString('id-ID')}</div>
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
  if (index > -1) {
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
        <div><strong>${item.name}</strong><br><small>Rp ${item.price.toLocaleString('id-ID')} x ${item.qty}</small></div>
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

  const name = document.getElementById('cust-name').value;
  const contact = document.getElementById('cust-contact').value;
  const note = document.getElementById('cust-note').value || '-';
  const method = document.getElementById('payment-method').value;
  const total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const invoice = 'INV-' + Date.now().toString().slice(-6);

  // Kurangi stok barang
  cart.forEach(cItem => {
    const prod = products.find(p => p.id === cItem.id);
    if (prod) prod.stock -= cItem.qty;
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
    total: newOrder.total
  });

  // Tampilkan Struk Konfirmasi
  document.getElementById('receipt-details').innerHTML = `
    <p style="margin:10px 0;"><strong>No. Faktur:</strong> ${invoice}</p>
    <p><strong>Pemesan:</strong> ${name} (${contact})</p>
    <p><strong>Pesanan:</strong> ${newOrder.items}</p>
    <p><strong>Catatan:</strong> ${note}</p>
    <p><strong>Metode Bayar:</strong> ${method}</p>
    <p style="margin-top:8px; font-size:1.1rem;"><strong>Total: Rp ${total.toLocaleString('id-ID')}</strong></p>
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

function renderSheetOrders(sheetOrders) {
  const orderTbody = document.getElementById('admin-orders-tbody');
  if (!orderTbody) return;

  const existingInvoices = new Set(orders.map(o => o.invoice));
  const extraSheetOrders = sheetOrders.filter(so => so.noFaktur && !existingInvoices.has(so.noFaktur));

  if (extraSheetOrders.length === 0) return;

  if (orders.length === 0 && orderTbody.querySelector('td[colspan]')) {
    orderTbody.innerHTML = '';
  }

  extraSheetOrders.forEach(so => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${so.noFaktur}</strong></td>
      <td>${so.pelanggan}<br><small>${so.kontak}</small></td>
      <td>${so.pesanan}<br><small>Catatan: ${so.catatan}</small></td>
      <td>Rp ${Number(so.total || 0).toLocaleString('id-ID')}</td>
      <td>${so.metode}</td>
      <td>${so.status || 'Baru'}</td>
    `;
    orderTbody.appendChild(tr);
  });
}

// Render Dashboard Admin
function renderAdminDashboard() {
  // Hitung Statistik
  document.getElementById('stat-total-orders').innerText = orders.length;
  const revenue = orders.reduce((sum, o) => sum + o.total, 0);
  document.getElementById('stat-total-revenue').innerText = 'Rp ' + revenue.toLocaleString('id-ID');

  // Render Tabel Pesanan
  const orderTbody = document.getElementById('admin-orders-tbody');
  orderTbody.innerHTML = orders.length === 0
    ? '<tr><td colspan="6" style="text-align:center;">Belum ada pesanan masuk.</td></tr>'
    : orders.map((o, idx) => `
      <tr>
        <td><strong>${o.invoice}</strong></td>
        <td>${o.name}<br><small>${o.contact}</small></td>
        <td>${o.items}<br><small>Catatan: ${o.note}</small></td>
        <td>Rp ${o.total.toLocaleString('id-ID')}</td>
        <td>${o.method}</td>
        <td>
          <select onchange="updateOrderStatus(${idx}, this.value)">
            <option value="Baru" ${o.status === 'Baru' ? 'selected' : ''}>Baru</option>
            <option value="Diproses" ${o.status === 'Diproses' ? 'selected' : ''}>Diproses</option>
            <option value="Selesai" ${o.status === 'Selesai' ? 'selected' : ''}>Selesai</option>
          </select>
        </td>
      </tr>
    `).join('');

  // Render Tabel Stok
  const stockTbody = document.getElementById('admin-stock-tbody');
  stockTbody.innerHTML = products.map(p => `
    <tr>
      <td><strong>${p.name}</strong></td>
      <td>${p.category}</td>
      <td>Rp ${p.price.toLocaleString('id-ID')}</td>
      <td class="${p.stock < 10 ? 'low-stock' : ''}">${p.stock} ${p.stock < 10 ? '(Menipis!)' : ''}</td>
      <td>
        <button onclick="adjustStock(${p.id}, 5)">+5 Stok</button>
        <button onclick="adjustStock(${p.id}, -1)">-1</button>
      </td>
    </tr>
  `).join('');

  // Muat pesanan dari Google Sheets yang berasal dari perangkat lain
  ambilPesananDariSheet().then(sheetOrders => {
    if (sheetOrders.length > 0) {
      renderSheetOrders(sheetOrders);
    }
  });
}

function updateOrderStatus(index, newStatus) {
  orders[index].status = newStatus;
  saveData();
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