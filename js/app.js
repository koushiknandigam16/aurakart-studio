(function () {
  const STORAGE_KEY = 'aurakart_studio_state_v1';
  const DEFAULT_IMAGES = {
    tee: 'images/tee.jpg',
    hoodie: 'images/hoodie.jpg',
    tote: 'images/tote.jpg',
    hero: 'images/hero.jpg'
  };

  // Initialize Supabase if credentials are provided in js/supabase-config.js
  const cfg = window.AURAKART_SUPABASE || {};
  const isLive = Boolean(cfg.url && cfg.anonKey && window.supabase);
  const sb = isLive ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const BUCKET = cfg.storageBucket || 'aurakart-designs';

  const FALLBACK_PRODUCTS = [
    { id: 'p1', name: 'Custom Print Boxy Tee', category: 'Oversized Tees', price: 799, image: DEFAULT_IMAGES.tee },
    { id: 'p2', name: 'Heavyweight Box Hoodie', category: 'Hoodies', price: 1499, image: DEFAULT_IMAGES.hoodie },
    { id: 'p3', name: 'Everyday Canvas Tote', category: 'Tote Bags', price: 499, image: DEFAULT_IMAGES.tote },
    { id: 'p4', name: 'Signature Streetwear Tee', category: 'Oversized Tees', price: 899, image: DEFAULT_IMAGES.hero }
  ];

  const INITIAL_STATE = {
    user: null,
    activeNav: 'shop',
    activeOwnerTab: 'orders',
    selectedCategory: 'All',
    searchQuery: '',
    categories: ['Oversized Tees', 'Hoodies', 'Tote Bags'],
    products: FALLBACK_PRODUCTS,
    nextOrderNum: 4,
    orders: [
      {
        id: 'AKS-A001',
        customerName: 'Srinivas Rao',
        customerEmail: 'srinivas@aurakart.in',
        location: 'Hyderabad',
        productName: 'Custom Print Boxy Tee',
        size: 'L',
        color: 'Jet Black',
        side: 'FRONT',
        price: 799,
        designType: 'Describe Design',
        customText: '',
        designPrompt: 'Minimalist Spider-Man logo on the chest in neon cyan & white',
        uploadedDesign: '',
        proofImage: '',
        proofNote: '',
        revisionNote: '',
        status: 'Proof Pending',
        createdAt: '2026-11-26'
      }
    ],
    cart: []
  };

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...INITIAL_STATE, ...JSON.parse(raw) };
    } catch (e) {}
    return JSON.parse(JSON.stringify(INITIAL_STATE));
  }

  function saveLocalState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  let state = loadLocalState();
  let customizer = {
    productId: state.products[0]?.id || 'p1',
    side: 'FRONT',
    garmentColor: { name: 'Jet Black', hex: '#000000', opacity: 0 },
    text: '',
    font: 'font-sans',
    textColor: '#F8FAFC',
    uploadedImage: '',
    uploadedFile: null,
    uploadedFilename: '',
    describeText: ''
  };

  let activeProofOrderId = null;
  let loginRoleSelection = 'customer';
  let authMode = 'signin'; // 'signin' | 'signup'

  function showToast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    const border = type === 'error' ? 'border-rose-500/60 text-rose-300' : 'border-cyan-400/50 text-white';
    el.className = `px-4 py-3 rounded-xl bg-navy-800 border ${border} shadow-xl text-xs font-medium flex items-center gap-2 transition-all`;
    el.innerHTML = `<span class="w-2 h-2 rounded-full ${type === 'error' ? 'bg-rose-400' : 'bg-cyan-400'}"></span><span>${msg}</span>`;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function formatOrderId(num) {
    return `AKS-A${String(num).padStart(3, '0')}`;
  }

  function statusBadgeClass(status) {
    const map = {
      'Proof Pending': 'bg-amber-400/15 text-amber-300 border-amber-400/30',
      'Proof Ready': 'bg-cyan-400/15 text-cyan-400 border-cyan-400/40',
      'Approved': 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
      'Printing': 'bg-indigo-400/15 text-indigo-300 border-indigo-400/30',
      'Shipped': 'bg-sky-400/15 text-sky-300 border-sky-400/30',
      'Delivered': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
    };
    return map[status] || 'bg-slate-700 text-slate-200 border-slate-600';
  }

  async function uploadToStorage(file, folder) {
    if (!isLive || !file) return null;
    const ext = file.name.split('.').pop() || 'png';
    const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, file, { upsert: true });
    if (error) {
      showToast('Upload failed: ' + error.message, 'error');
      return null;
    }
    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    return data.publicUrl;
  }

  async function syncFromSupabase() {
    if (!isLive) return;
    try {
      const { data: sessionData } = await sb.auth.getSession();
      const authUser = sessionData?.session?.user;
      if (authUser) {
        const { data: prof } = await sb.from('profiles').select('*').eq('id', authUser.id).single();
        if (prof) {
          state.user = { id: prof.id, role: prof.role, name: prof.full_name, email: prof.email, location: prof.location };
        }
      } else {
        state.user = null;
      }

      const { data: cats } = await sb.from('categories').select('name').order('id');
      if (cats && cats.length) state.categories = cats.map(c => c.name);

      const { data: prods } = await sb.from('products').select('*').order('created_at', { ascending: false });
      if (prods && prods.length) {
        state.products = prods.map(p => ({ id: p.id, name: p.name, category: p.category, price: p.price, image: p.image_url }));
      } else {
        state.products = FALLBACK_PRODUCTS;
      }

      if (state.user) {
        const { data: ords } = await sb.from('orders').select('*').order('created_at', { ascending: false });
        if (ords) {
          state.orders = ords.map(o => ({
            id: o.id,
            customerName: o.customer_name,
            customerEmail: o.customer_email,
            location: o.location,
            productName: o.product_name,
            size: o.size,
            color: o.color,
            side: o.side,
            price: o.price,
            designType: o.design_type,
            customText: o.custom_text,
            designPrompt: o.design_prompt,
            uploadedDesign: o.uploaded_design_url,
            proofImage: o.proof_image_url,
            proofNote: o.proof_note,
            revisionNote: o.revision_note,
            status: o.status,
            createdAt: (o.created_at || '').slice(0, 10)
          }));
        }
      } else {
        state.orders = [];
      }
    } catch (err) {
      console.error('Supabase sync error:', err);
    }
    renderAll();
  }

  function setView(viewName) {
    if (viewName === 'owner' && state.user?.role !== 'owner') {
      openAuthModal('owner');
      showToast('Please sign in with an Owner account.', 'error');
      return;
    }
    if (viewName === 'orders' && !state.user) {
      openAuthModal('customer');
      showToast('Please sign in to view your orders & proofs.', 'error');
      return;
    }
    state.activeNav = viewName;
    ['shop', 'customize', 'orders', 'owner'].forEach(v => {
      const el = document.getElementById(`view-${v}`);
      if (el) el.classList.toggle('hidden', v !== viewName);
    });
    document.querySelectorAll('.nav-link').forEach(btn => {
      const active = btn.dataset.nav === viewName;
      btn.className = `nav-link px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${active ? 'text-cyan-400 bg-cyan-400/10 border border-cyan-400/30' : 'text-slate-300 hover:text-white hover:bg-navy-800'}`;
    });
    document.getElementById('mobile-nav').classList.add('hidden');
    renderAll();
  }

  function renderHeader() {
    const authLabel = document.getElementById('auth-btn-label');
    const ordersNav = document.getElementById('nav-orders-btn');
    const ownerNav = document.getElementById('nav-owner-btn');
    const mOrdersNav = document.getElementById('mobile-orders-btn');
    const mOwnerNav = document.getElementById('mobile-owner-btn');

    if (state.user) {
      authLabel.textContent = state.user.role === 'owner' ? 'Owner' : state.user.name.split(' ')[0];
      ordersNav.classList.toggle('hidden', state.user.role !== 'customer');
      mOrdersNav.classList.toggle('hidden', state.user.role !== 'customer');
      ownerNav.classList.toggle('hidden', state.user.role !== 'owner');
      mOwnerNav.classList.toggle('hidden', state.user.role !== 'owner');
    } else {
      authLabel.textContent = 'Login';
      ordersNav.classList.add('hidden');
      mOrdersNav.classList.add('hidden');
      ownerNav.classList.add('hidden');
      mOwnerNav.classList.add('hidden');
    }
    document.getElementById('cart-count').textContent = state.cart.reduce((s, i) => s + i.qty, 0);
  }

  function renderShop() {
    const pillsEl = document.getElementById('category-pills');
    const cats = ['All', ...state.categories];
    pillsEl.innerHTML = cats.map(c => {
      const active = state.selectedCategory === c;
      return `<button data-cat="${c}" class="cat-pill px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${active ? 'bg-cyan-400 text-navy-950' : 'bg-navy-800 text-slate-300 border border-[#1E2F4D] hover:border-cyan-400/50'}">${c}</button>`;
    }).join('');

    const q = state.searchQuery.toLowerCase();
    const filtered = state.products.filter(p => {
      const matchCat = state.selectedCategory === 'All' || p.category === state.selectedCategory;
      const matchSearch = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    const gridEl = document.getElementById('product-grid');
    if (!filtered.length) {
      gridEl.innerHTML = `<div class="col-span-full card-surface rounded-2xl p-10 text-center text-slate-400 text-sm">No products match your filter.</div>`;
      return;
    }
    gridEl.innerHTML = filtered.map(p => `
      <div class="card-surface rounded-2xl overflow-hidden flex flex-col group hover:border-cyan-400/50 transition-all">
        <div class="aspect-square bg-navy-900 overflow-hidden relative">
          <img src="${p.image}" alt="${p.name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-navy-950/80 border border-[#1E2F4D] text-[10px] font-semibold text-slate-300">${p.category}</span>
        </div>
        <div class="p-4 flex-1 flex flex-col justify-between gap-3">
          <div>
            <h3 class="font-bold text-white text-sm sm:text-base">${p.name}</h3>
            <div class="text-cyan-400 font-extrabold text-base mt-1">₹${Number(p.price).toLocaleString('en-IN')}</div>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button data-add-cart="${p.id}" class="px-3 py-2 rounded-xl bg-navy-800 hover:bg-navy-700 border border-[#243757] text-xs font-semibold text-white transition-colors">Add to Cart</button>
            <button data-customize-prod="${p.id}" class="px-3 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-500 text-navy-950 text-xs font-bold transition-colors">Customize</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderCustomizer() {
    const selectEl = document.getElementById('cust-product-select');
    selectEl.innerHTML = state.products.map(p => `<option value="${p.id}" ${p.id === customizer.productId ? 'selected' : ''}>${p.name} (₹${p.price})</option>`).join('');
    const prod = state.products.find(p => p.id === customizer.productId) || state.products[0];
    if (prod) {
      document.getElementById('cust-selected-title').textContent = `${prod.name} • ₹${Number(prod.price).toLocaleString('en-IN')}`;
      document.getElementById('cust-product-img').src = prod.image;
    }

    const colors = [
      { name: 'Jet Black', hex: '#000000', opacity: 0 },
      { name: 'Midnight Navy', hex: '#0A1935', opacity: 0.45 },
      { name: 'Slate Grey', hex: '#475569', opacity: 0.35 },
      { name: 'Forest Green', hex: '#064E3B', opacity: 0.45 },
      { name: 'Crimson', hex: '#7F1D1D', opacity: 0.45 }
    ];
    document.getElementById('garment-swatches').innerHTML = colors.map(c => {
      const active = customizer.garmentColor.name === c.name;
      return `<button data-garment-color="${c.name}" data-hex="${c.hex}" data-op="${c.opacity}" title="${c.name}" class="w-6 h-6 rounded-full border-2 ${active ? 'border-cyan-400 scale-110' : 'border-slate-600'}" style="background:${c.hex}"></button>`;
    }).join('');

    const tintEl = document.getElementById('cust-color-tint');
    tintEl.style.backgroundColor = customizer.garmentColor.hex;
    tintEl.style.opacity = customizer.garmentColor.opacity;

    const tColors = ['#F8FAFC', '#00E5FF', '#FACC15', '#FB7185', '#111827'];
    document.getElementById('text-color-swatches').innerHTML = tColors.map(tc => {
      const active = customizer.textColor === tc;
      return `<button type="button" data-text-color="${tc}" class="w-6 h-6 rounded-full border-2 ${active ? 'border-cyan-400 scale-110' : 'border-slate-600'}" style="background:${tc}"></button>`;
    }).join('');

    document.getElementById('preview-side-badge').textContent = customizer.side;
    document.getElementById('side-front-btn').className = `px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${customizer.side === 'FRONT' ? 'bg-cyan-400 text-navy-950' : 'text-slate-300'}`;
    document.getElementById('side-back-btn').className = `px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${customizer.side === 'BACK' ? 'bg-cyan-400 text-navy-950' : 'text-slate-300'}`;

    const textEl = document.getElementById('preview-text-display');
    textEl.textContent = customizer.text.trim() || 'SAMPLE TEXT';
    textEl.className = `text-sm font-bold tracking-wider uppercase break-words max-w-full ${customizer.font}`;
    textEl.style.color = customizer.text.trim() ? customizer.textColor : 'rgba(226, 232, 240, 0.75)';

    const upImg = document.getElementById('preview-uploaded-img');
    const samplePh = document.getElementById('preview-sample-img-placeholder');
    if (customizer.uploadedImage) {
      upImg.src = customizer.uploadedImage;
      upImg.classList.remove('hidden');
      samplePh.classList.add('hidden');
    } else {
      upImg.classList.add('hidden');
      samplePh.classList.remove('hidden');
    }
  }

  function renderCustomerOrders() {
    const listEl = document.getElementById('customer-orders-list');
    const ordersToShow = state.orders;
    if (!ordersToShow.length) {
      listEl.innerHTML = `<div class="card-surface rounded-2xl p-8 text-center text-slate-400 text-sm">No orders yet. Start by customizing a product!</div>`;
      return;
    }

    listEl.innerHTML = ordersToShow.map(o => `
      <div class="card-surface rounded-2xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2F4D] pb-3">
          <div class="flex items-center gap-3">
            <span class="font-mono font-bold text-cyan-400 text-sm">${o.id}</span>
            <span class="text-xs text-slate-400">• ${o.createdAt} • ${o.location}</span>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-bold border ${statusBadgeClass(o.status)}">${o.status}</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div class="md:col-span-7 space-y-1.5">
            <div class="font-bold text-white text-base">${o.productName} <span class="text-xs font-normal text-slate-400">(${o.size}, ${o.color}, ${o.side})</span></div>
            <div class="text-xs text-slate-300">Design Type: <span class="font-semibold text-white">${o.designType}</span></div>
            ${o.customText ? `<div class="text-xs text-slate-300">Text: "${o.customText}"</div>` : ''}
            ${o.designPrompt ? `<div class="text-xs text-slate-300">Requested Concept: <span class="italic text-cyan-300">"${o.designPrompt}"</span></div>` : ''}
            <div class="text-sm font-extrabold text-white pt-1">₹${Number(o.price).toLocaleString('en-IN')}</div>
          </div>
          <div class="md:col-span-5">
            ${o.proofImage ? `
              <div class="p-3 rounded-xl bg-navy-950 border ${o.status === 'Proof Ready' ? 'border-cyan-400/60 cyan-glow' : 'border-[#1E2F4D]'} space-y-2.5">
                <div class="text-[11px] font-bold uppercase tracking-wider text-cyan-400">Sample Design Proof</div>
                <img src="${o.proofImage}" alt="Sample Proof" class="w-full h-32 object-cover rounded-lg border border-[#1E2F4D]" />
                ${o.proofNote ? `<p class="text-xs text-slate-300">${o.proofNote}</p>` : ''}
                ${o.status === 'Proof Ready' ? `
                  <div class="grid grid-cols-2 gap-2 pt-1">
                    <button data-approve-proof="${o.id}" class="px-3 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-500 text-navy-950 font-bold text-xs">Approve & Print</button>
                    <button data-revise-proof="${o.id}" class="px-3 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-slate-200 border border-[#243757] font-semibold text-xs">Request Changes</button>
                  </div>
                ` : `<div class="text-xs text-emerald-400 font-semibold flex items-center gap-1"><i data-lucide="check-circle" class="w-3.5 h-3.5"></i> Proof ${o.status}</div>`}
              </div>
            ` : o.designType === 'Describe Design' ? `
              <div class="p-3 rounded-xl bg-navy-950 border border-[#1E2F4D] text-xs text-slate-400 text-center">
                Our designer is creating your sample mockup. Once ready, it will appear right here for your approval.
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderOwnerDashboard() {
    document.getElementById('kpi-total-orders').textContent = state.orders.length;
    document.getElementById('kpi-pending-proofs').textContent = state.orders.filter(o => o.status === 'Proof Pending').length;
    document.getElementById('kpi-in-production').textContent = state.orders.filter(o => o.status === 'Printing' || o.status === 'Approved').length;
    const rev = state.orders.reduce((s, o) => s + Number(o.price), 0);
    document.getElementById('kpi-revenue').textContent = `₹${rev.toLocaleString('en-IN')}`;

    const locSelect = document.getElementById('owner-location-filter');
    const currentLoc = locSelect.value;
    const locs = [...new Set(state.orders.map(o => o.location))].sort();
    locSelect.innerHTML = `<option value="all">All Locations</option>` + locs.map(l => `<option value="${l}" ${l === currentLoc ? 'selected' : ''}>${l}</option>`).join('');

    const searchQ = document.getElementById('owner-order-search').value.toLowerCase();
    const statusF = document.getElementById('owner-status-filter').value;
    const sortBy = document.getElementById('owner-sort-select').value;

    let filtered = state.orders.filter(o => {
      const mSearch = !searchQ || o.id.toLowerCase().includes(searchQ) || o.customerName.toLowerCase().includes(searchQ);
      const mLoc = currentLoc === 'all' || o.location === currentLoc;
      const mStatus = statusF === 'all' || o.status === statusF;
      return mSearch && mLoc && mStatus;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'id-asc') return a.id.localeCompare(b.id);
      if (sortBy === 'id-desc') return b.id.localeCompare(a.id);
      if (sortBy === 'loc-asc') return a.location.localeCompare(b.location);
      if (sortBy === 'loc-desc') return b.location.localeCompare(a.location);
      return 0;
    });

    const statuses = ['Proof Pending', 'Proof Ready', 'Approved', 'Printing', 'Shipped', 'Delivered'];
    document.getElementById('owner-orders-tbody').innerHTML = filtered.map(o => `
      <tr class="hover:bg-navy-900/50 transition-colors">
        <td class="py-3.5 px-4 font-mono font-bold text-cyan-400">${o.id}</td>
        <td class="py-3.5 px-4">
          <div class="font-semibold text-white">${o.customerName}</div>
          <div class="text-xs text-slate-400">${o.customerEmail}</div>
        </td>
        <td class="py-3.5 px-4 text-slate-300">${o.location}</td>
        <td class="py-3.5 px-4">
          <div class="text-white font-medium">${o.productName}</div>
          <div class="text-xs text-slate-400">${o.designType}${o.designPrompt ? `: "${o.designPrompt.slice(0, 34)}..."` : o.customText ? `: "${o.customText}"` : ''}</div>
        </td>
        <td class="py-3.5 px-4">
          <select data-order-status="${o.id}" class="input-surface px-2.5 py-1.5 rounded-lg text-xs font-semibold">
            ${statuses.map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </td>
        <td class="py-3.5 px-4 text-right">
          <button data-open-proof-modal="${o.id}" class="px-3 py-1.5 rounded-lg border border-cyan-400/60 text-cyan-400 hover:bg-cyan-400 hover:text-navy-950 text-xs font-semibold transition-colors">
            ${o.proofImage ? 'Update Proof' : 'Upload Sample Proof'}
          </button>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="6" class="py-8 text-center text-slate-400">No matching orders found.</td></tr>`;

    document.getElementById('owner-categories-list').innerHTML = state.categories.map(c => `
      <span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-navy-900 border border-[#243757] text-xs font-semibold text-slate-200">
        ${c}
        <button data-delete-cat="${c}" class="text-slate-400 hover:text-rose-400"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
      </span>
    `).join('');

    document.getElementById('owner-products-list').innerHTML = state.products.map(p => `
      <div class="p-3.5 rounded-xl bg-navy-900 border border-[#1E2F4D] flex items-center gap-3.5">
        <img src="${p.image}" alt="${p.name}" class="w-16 h-16 rounded-lg object-cover border border-[#1E2F4D]" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-white text-sm truncate">${p.name}</div>
          <div class="text-xs text-slate-400">${p.category} • <span class="text-cyan-400 font-bold">₹${p.price}</span></div>
        </div>
        <div class="flex items-center gap-1.5">
          <button data-edit-prod="${p.id}" class="p-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-slate-300"><i data-lucide="edit-2" class="w-4 h-4"></i></button>
          <button data-delete-prod="${p.id}" class="p-2 rounded-lg bg-navy-800 hover:bg-rose-500/20 text-rose-400"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>
      </div>
    `).join('');
  }

  function renderCart() {
    const listEl = document.getElementById('cart-items-list');
    if (!state.cart.length) {
      listEl.innerHTML = `<div class="text-center text-slate-400 text-sm py-12">Your cart is empty.</div>`;
      document.getElementById('cart-total').textContent = '₹0';
      return;
    }
    listEl.innerHTML = state.cart.map((item, idx) => `
      <div class="p-3 rounded-xl bg-navy-950 border border-[#1E2F4D] flex items-center gap-3">
        <img src="${item.image}" class="w-14 h-14 rounded-lg object-cover" />
        <div class="flex-1 min-w-0">
          <div class="text-sm font-bold text-white truncate">${item.name}</div>
          <div class="text-xs text-slate-400">${item.designSummary || 'Standard Print'} • Qty ${item.qty}</div>
          <div class="text-xs font-bold text-cyan-400 mt-0.5">₹${(item.price * item.qty).toLocaleString('en-IN')}</div>
        </div>
        <button data-remove-cart="${idx}" class="text-slate-400 hover:text-rose-400"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
      </div>
    `).join('');
    const total = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    document.getElementById('cart-total').textContent = `₹${total.toLocaleString('en-IN')}`;
  }

  function renderAll() {
    renderHeader();
    renderShop();
    renderCustomizer();
    renderCustomerOrders();
    renderOwnerDashboard();
    renderCart();
    if (window.lucide) window.lucide.createIcons();
  }

  function setAuthMode(mode) {
    authMode = mode;
    const isSignup = mode === 'signup';
    document.getElementById('auth-mode-signin').className = isSignup ? 'font-medium text-slate-400 hover:text-white' : 'font-bold text-cyan-400 underline';
    document.getElementById('auth-mode-signup').className = isSignup ? 'font-bold text-cyan-400 underline' : 'font-medium text-slate-400 hover:text-white';
    document.getElementById('login-name-group').classList.toggle('hidden', !isSignup);
    document.getElementById('login-location-group').classList.toggle('hidden', !isSignup);
    document.getElementById('auth-submit-btn').textContent = isSignup ? 'Create Account' : 'Sign In';
  }

  function openAuthModal(role = 'customer') {
    loginRoleSelection = role;
    const custBtn = document.getElementById('role-tab-customer');
    const ownerBtn = document.getElementById('role-tab-owner');
    if (role === 'owner') {
      ownerBtn.className = 'py-2 rounded-lg text-xs font-bold bg-cyan-400 text-navy-950';
      custBtn.className = 'py-2 rounded-lg text-xs font-bold text-slate-300';
    } else {
      custBtn.className = 'py-2 rounded-lg text-xs font-bold bg-cyan-400 text-navy-950';
      ownerBtn.className = 'py-2 rounded-lg text-xs font-bold text-slate-300';
    }
    if (!isLive) {
      document.getElementById('login-name').value = role === 'owner' ? 'AuraKart Owner' : 'Srinivas Rao';
      document.getElementById('login-email').value = role === 'owner' ? 'owner@aurakart.in' : 'srinivas@aurakart.in';
    }
    setAuthMode(authMode);
    document.getElementById('logout-section').classList.toggle('hidden', !state.user);
    document.getElementById('auth-modal').classList.remove('hidden');
  }

  // Event Listeners
  document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.nav)));
  document.getElementById('nav-logo-btn').addEventListener('click', () => setView('shop'));
  document.getElementById('hero-customize-btn').addEventListener('click', () => setView('customize'));
  document.getElementById('hero-browse-btn').addEventListener('click', () => document.getElementById('catalog-section').scrollIntoView({ behavior: 'smooth' }));
  document.getElementById('orders-go-customize-btn').addEventListener('click', () => setView('customize'));
  document.getElementById('mobile-menu-btn').addEventListener('click', () => document.getElementById('mobile-nav').classList.toggle('hidden'));

  document.getElementById('global-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (state.activeNav !== 'shop') setView('shop'); else renderShop();
  });
  document.getElementById('category-pills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.selectedCategory = btn.dataset.cat;
    renderShop();
  });
  document.getElementById('product-grid').addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-cart]');
    if (addBtn) {
      const prod = state.products.find(p => p.id === addBtn.dataset.addCart);
      if (prod) {
        state.cart.push({ ...prod, qty: 1, designSummary: 'Standard Merch' });
        saveLocalState();
        renderAll();
        showToast(`Added ${prod.name} to cart.`);
      }
      return;
    }
    const custBtn = e.target.closest('[data-customize-prod]');
    if (custBtn) {
      customizer.productId = custBtn.dataset.customizeProd;
      setView('customize');
    }
  });

  // Customizer Events
  document.getElementById('cust-product-select').addEventListener('change', (e) => { customizer.productId = e.target.value; renderCustomizer(); });
  document.getElementById('side-front-btn').addEventListener('click', () => { customizer.side = 'FRONT'; renderCustomizer(); });
  document.getElementById('side-back-btn').addEventListener('click', () => { customizer.side = 'BACK'; renderCustomizer(); });
  document.getElementById('garment-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-garment-color]');
    if (!b) return;
    customizer.garmentColor = { name: b.dataset.garmentColor, hex: b.dataset.hex, opacity: parseFloat(b.dataset.op) };
    renderCustomizer();
  });
  document.getElementById('text-color-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-text-color]');
    if (!b) return;
    customizer.textColor = b.dataset.textColor;
    renderCustomizer();
  });
  document.getElementById('cust-text-input').addEventListener('input', (e) => { customizer.text = e.target.value; renderCustomizer(); });
  document.getElementById('cust-font-select').addEventListener('change', (e) => { customizer.font = e.target.value; renderCustomizer(); });
  document.getElementById('cust-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    customizer.uploadedFile = file;
    customizer.uploadedFilename = file.name;
    const reader = new FileReader();
    reader.onload = (ev) => {
      customizer.uploadedImage = ev.target.result;
      document.getElementById('cust-uploaded-file-info').classList.remove('hidden');
      document.getElementById('cust-uploaded-file-info').classList.add('flex');
      document.getElementById('cust-uploaded-filename').textContent = file.name;
      renderCustomizer();
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('cust-clear-upload-btn').addEventListener('click', () => {
    customizer.uploadedImage = ''; customizer.uploadedFile = null; customizer.uploadedFilename = '';
    document.getElementById('cust-file-input').value = '';
    document.getElementById('cust-uploaded-file-info').classList.add('hidden');
    renderCustomizer();
  });
  document.getElementById('cust-reset-btn').addEventListener('click', () => {
    customizer.text = ''; customizer.uploadedImage = ''; customizer.uploadedFile = null; customizer.describeText = '';
    document.getElementById('cust-text-input').value = '';
    document.getElementById('cust-describe-input').value = '';
    document.getElementById('cust-uploaded-file-info').classList.add('hidden');
    renderCustomizer();
  });
  document.getElementById('cust-add-cart-btn').addEventListener('click', () => {
    const prod = state.products.find(p => p.id === customizer.productId) || state.products[0];
    const summary = customizer.text ? `Text: "${customizer.text}"` : customizer.uploadedFilename ? `Art: ${customizer.uploadedFilename}` : 'Custom Blank';
    state.cart.push({ ...prod, qty: 1, designSummary: `${summary} (${customizer.side})` });
    saveLocalState();
    renderAll();
    showToast(`Added custom ${prod.name} to cart.`);
  });

  document.getElementById('cust-request-proof-btn').addEventListener('click', async () => {
    if (isLive && !state.user) {
      openAuthModal('customer');
      return showToast('Please sign in first to submit your custom order.', 'error');
    }
    const desc = document.getElementById('cust-describe-input').value.trim();
    const city = document.getElementById('cust-city-input').value.trim() || state.user?.location || 'Hyderabad';
    const size = document.getElementById('cust-size-select').value;
    const prod = state.products.find(p => p.id === customizer.productId) || state.products[0];

    if (!desc && !customizer.text && !customizer.uploadedImage) {
      return showToast('Please enter text, upload artwork, or describe your design first.', 'error');
    }

    if (isLive) {
      let uploadedUrl = '';
      if (customizer.uploadedFile) uploadedUrl = await uploadToStorage(customizer.uploadedFile, 'uploads') || '';
      const { data, error } = await sb.from('orders').insert({
        customer_id: state.user.id,
        customer_name: state.user.name,
        customer_email: state.user.email,
        location: city,
        product_name: prod.name,
        size,
        color: customizer.garmentColor.name,
        side: customizer.side,
        price: prod.price,
        design_type: desc ? 'Describe Design' : customizer.uploadedImage ? 'Uploaded' : 'Custom Text',
        custom_text: customizer.text,
        design_prompt: desc,
        uploaded_design_url: uploadedUrl,
        status: desc ? 'Proof Pending' : 'Approved'
      }).select().single();
      if (error) return showToast(error.message, 'error');
      showToast(`Order ${data.id} submitted!`);
      await syncFromSupabase();
      setView('orders');
    } else {
      const newId = formatOrderId(state.nextOrderNum++);
      state.orders.unshift({
        id: newId, customerName: state.user?.name || 'Guest Customer', customerEmail: state.user?.email || 'srinivas@aurakart.in',
        location: city, productName: prod.name, size, color: customizer.garmentColor.name, side: customizer.side,
        price: prod.price, designType: desc ? 'Describe Design' : customizer.uploadedImage ? 'Uploaded' : 'Custom Text',
        customText: customizer.text, designPrompt: desc, uploadedDesign: customizer.uploadedImage,
        proofImage: '', proofNote: '', revisionNote: '', status: desc ? 'Proof Pending' : 'Approved', createdAt: '2026-11-26'
      });
      saveLocalState();
      renderAll();
      showToast(`Order ${newId} submitted!`);
    }
  });

  // Auth Events
  document.getElementById('auth-btn').addEventListener('click', () => openAuthModal(state.user?.role || 'customer'));
  document.getElementById('close-auth-modal').addEventListener('click', () => document.getElementById('auth-modal').classList.add('hidden'));
  document.getElementById('role-tab-customer').addEventListener('click', () => openAuthModal('customer'));
  document.getElementById('role-tab-owner').addEventListener('click', () => openAuthModal('owner'));
  document.getElementById('auth-mode-signin').addEventListener('click', () => setAuthMode('signin'));
  document.getElementById('auth-mode-signup').addEventListener('click', () => setAuthMode('signup'));

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const name = document.getElementById('login-name').value.trim() || 'AuraKart User';
    const location = document.getElementById('login-location').value.trim() || 'Hyderabad';

    if (!isLive) {
      state.user = { role: loginRoleSelection, name, email, location };
      saveLocalState();
      document.getElementById('auth-modal').classList.add('hidden');
      showToast(`Signed in as ${state.user.role === 'owner' ? 'Owner' : state.user.name}.`);
      return setView(state.user.role === 'owner' ? 'owner' : 'orders');
    }

    if (authMode === 'signup') {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) return showToast(error.message, 'error');
      if (data.user) {
        await sb.from('profiles').upsert({ id: data.user.id, full_name: name, email, location, role: 'customer' });
      }
      showToast('Account created! Signing you in...');
      await syncFromSupabase();
      document.getElementById('auth-modal').classList.add('hidden');
      setView(state.user?.role === 'owner' ? 'owner' : 'orders');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) return showToast(error.message, 'error');
      await syncFromSupabase();
      document.getElementById('auth-modal').classList.add('hidden');
      showToast(`Welcome back, ${state.user?.name || email}!`);
      setView(state.user?.role === 'owner' ? 'owner' : 'orders');
    }
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    if (isLive) await sb.auth.signOut();
    state.user = null;
    saveLocalState();
    document.getElementById('auth-modal').classList.add('hidden');
    setView('shop');
    showToast('Signed out.');
  });

  // Cart Events
  document.getElementById('cart-btn').addEventListener('click', () => document.getElementById('cart-drawer').classList.remove('hidden'));
  document.getElementById('close-cart-btn').addEventListener('click', () => document.getElementById('cart-drawer').classList.add('hidden'));
  document.getElementById('cart-items-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove-cart]');
    if (!b) return;
    state.cart.splice(parseInt(b.dataset.removeCart, 10), 1);
    saveLocalState();
    renderAll();
  });
  document.getElementById('checkout-btn').addEventListener('click', async () => {
    if (!state.cart.length) return showToast('Your cart is empty.', 'error');
    if (isLive && !state.user) {
      document.getElementById('cart-drawer').classList.add('hidden');
      openAuthModal('customer');
      return showToast('Please sign in to place your order.', 'error');
    }
    const city = document.getElementById('checkout-city').value.trim() || state.user?.location || 'Hyderabad';
    if (isLive) {
      for (const item of state.cart) {
        await sb.from('orders').insert({
          customer_id: state.user.id,
          customer_name: state.user.name,
          customer_email: state.user.email,
          location: city,
          product_name: item.name,
          price: item.price * item.qty,
          design_type: item.designSummary || 'Standard',
          status: 'Printing'
        });
      }
      state.cart = [];
      document.getElementById('cart-drawer').classList.add('hidden');
      await syncFromSupabase();
      showToast('Order placed! View status in My Orders.');
    } else {
      state.cart.forEach(item => {
        state.orders.unshift({
          id: formatOrderId(state.nextOrderNum++), customerName: state.user?.name || 'Srinivas Rao',
          customerEmail: state.user?.email || 'srinivas@aurakart.in', location: city, productName: item.name,
          size: 'M', color: 'Jet Black', side: 'FRONT', price: item.price * item.qty, designType: item.designSummary || 'Standard',
          customText: '', designPrompt: '', uploadedDesign: '', proofImage: '', proofNote: '', revisionNote: '', status: 'Printing', createdAt: '2026-11-26'
        });
      });
      state.cart = [];
      saveLocalState();
      document.getElementById('cart-drawer').classList.add('hidden');
      renderAll();
      showToast('Order placed! View status in My Orders.');
    }
  });

  // Proof Approval
  document.getElementById('customer-orders-list').addEventListener('click', async (e) => {
    const appBtn = e.target.closest('[data-approve-proof]');
    if (appBtn) {
      const id = appBtn.dataset.approveProof;
      if (isLive) {
        await sb.from('orders').update({ status: 'Approved' }).eq('id', id);
        await syncFromSupabase();
      } else {
        const ord = state.orders.find(o => o.id === id);
        if (ord) ord.status = 'Printing';
        saveLocalState();
        renderAll();
      }
      return showToast(`Design approved for ${id}!`);
    }
    const revBtn = e.target.closest('[data-revise-proof]');
    if (revBtn) {
      const id = revBtn.dataset.reviseProof;
      if (isLive) {
        await sb.from('orders').update({ status: 'Proof Pending', revision_note: 'Customer requested adjustment' }).eq('id', id);
        await syncFromSupabase();
      } else {
        const ord = state.orders.find(o => o.id === id);
        if (ord) { ord.status = 'Proof Pending'; ord.revisionNote = 'Customer requested adjustment'; }
        saveLocalState();
        renderAll();
      }
      showToast(`Revision requested for ${id}. Owner notified.`);
    }
  });

  // Owner Dashboard
  document.querySelectorAll('[data-owner-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeOwnerTab = btn.dataset.ownerTab;
      document.getElementById('owner-tab-orders').classList.toggle('hidden', state.activeOwnerTab !== 'orders');
      document.getElementById('owner-tab-catalog').classList.toggle('hidden', state.activeOwnerTab !== 'catalog');
      document.querySelectorAll('[data-owner-tab]').forEach(b => {
        const act = b.dataset.ownerTab === state.activeOwnerTab;
        b.className = `owner-tab-btn w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold ${act ? 'bg-cyan-400/15 text-cyan-400 border border-cyan-400/30' : 'text-slate-300 hover:bg-navy-800'}`;
      });
    });
  });

  ['owner-order-search', 'owner-location-filter', 'owner-status-filter', 'owner-sort-select'].forEach(id => {
    document.getElementById(id).addEventListener('input', renderOwnerDashboard);
    document.getElementById(id).addEventListener('change', renderOwnerDashboard);
  });

  document.getElementById('owner-orders-tbody').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-order-status]');
    if (!sel) return;
    const id = sel.dataset.orderStatus;
    if (isLive) {
      await sb.from('orders').update({ status: sel.value }).eq('id', id);
      await syncFromSupabase();
    } else {
      const ord = state.orders.find(o => o.id === id);
      if (ord) ord.status = sel.value;
      saveLocalState();
      renderAll();
    }
    showToast(`Updated ${id} status to ${sel.value}.`);
  });

  document.getElementById('owner-orders-tbody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open-proof-modal]');
    if (!b) return;
    activeProofOrderId = b.dataset.openProofModal;
    const ord = state.orders.find(o => o.id === activeProofOrderId);
    if (!ord) return;
    document.getElementById('proof-modal-order-info').textContent = `${ord.id} • ${ord.customerName} (${ord.location})`;
    document.getElementById('proof-modal-prompt').textContent = ord.designPrompt ? `Customer Request: "${ord.designPrompt}"` : `Item: ${ord.productName}`;
    document.getElementById('proof-note-input').value = ord.proofNote || '';
    document.getElementById('proof-modal').classList.remove('hidden');
  });

  document.getElementById('close-proof-modal').addEventListener('click', () => document.getElementById('proof-modal').classList.add('hidden'));
  document.getElementById('proof-upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ord = state.orders.find(o => o.id === activeProofOrderId);
    if (!ord) return;
    const file = document.getElementById('proof-file-input').files[0];
    const note = document.getElementById('proof-note-input').value.trim() || 'Sample design ready for your approval.';

    if (isLive) {
      let proofUrl = ord.proofImage || DEFAULT_IMAGES.hero;
      if (file) proofUrl = await uploadToStorage(file, 'proofs') || proofUrl;
      await sb.from('orders').update({ proof_image_url: proofUrl, proof_note: note, status: 'Proof Ready' }).eq('id', ord.id);
      document.getElementById('proof-modal').classList.add('hidden');
      await syncFromSupabase();
      showToast(`Sample proof sent for ${ord.id}!`);
    } else {
      const finish = (img) => {
        ord.proofImage = img; ord.proofNote = note; ord.status = 'Proof Ready';
        saveLocalState(); document.getElementById('proof-modal').classList.add('hidden'); renderAll();
        showToast(`Sample proof sent for ${ord.id}!`);
      };
      if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => finish(ev.target.result);
        reader.readAsDataURL(file);
      } else finish(DEFAULT_IMAGES.hero);
    }
  });

  // Catalog CRUD
  document.getElementById('add-category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('new-category-input').value.trim();
    if (!val || state.categories.includes(val)) return;
    if (isLive) {
      await sb.from('categories').insert({ name: val });
      await syncFromSupabase();
    } else {
      state.categories.push(val);
      saveLocalState();
      renderAll();
    }
    document.getElementById('new-category-input').value = '';
    showToast(`Category "${val}" added.`);
  });

  document.getElementById('owner-categories-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-delete-cat]');
    if (!b) return;
    const cat = b.dataset.deleteCat;
    if (isLive) {
      await sb.from('categories').delete().eq('name', cat);
      await syncFromSupabase();
    } else {
      state.categories = state.categories.filter(c => c !== cat);
      saveLocalState();
      renderAll();
    }
  });

  function openProductModal(prod = null) {
    const catSel = document.getElementById('prod-cat-select');
    catSel.innerHTML = state.categories.map(c => `<option value="${c}" ${prod && prod.category === c ? 'selected' : ''}>${c}</option>`).join('');
    document.getElementById('prod-edit-id').value = prod ? prod.id : '';
    document.getElementById('prod-name-input').value = prod ? prod.name : '';
    document.getElementById('prod-price-input').value = prod ? prod.price : '';
    document.getElementById('product-modal-title').textContent = prod ? 'Edit Product' : 'Add New Product';
    document.getElementById('product-modal').classList.remove('hidden');
  }

  document.getElementById('open-add-product-btn').addEventListener('click', () => openProductModal());
  document.getElementById('close-product-modal').addEventListener('click', () => document.getElementById('product-modal').classList.add('hidden'));
  document.getElementById('owner-products-list').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit-prod]');
    if (ed) {
      const p = state.products.find(x => x.id === ed.dataset.editProd);
      if (p) openProductModal(p);
      return;
    }
    const del = e.target.closest('[data-delete-prod]');
    if (del) {
      const id = del.dataset.deleteProd;
      if (isLive) {
        await sb.from('products').delete().eq('id', id);
        await syncFromSupabase();
      } else {
        state.products = state.products.filter(x => x.id !== id);
        saveLocalState();
        renderAll();
      }
      showToast('Product deleted.');
    }
  });

  document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('prod-edit-id').value;
    const name = document.getElementById('prod-name-input').value.trim();
    const category = document.getElementById('prod-cat-select').value;
    const price = parseInt(document.getElementById('prod-price-input').value, 10) || 799;
    const file = document.getElementById('prod-img-input').files[0];

    if (isLive) {
      let imgUrl = editId ? (state.products.find(x => x.id === editId)?.image || DEFAULT_IMAGES.tee) : DEFAULT_IMAGES.tee;
      if (file) imgUrl = await uploadToStorage(file, 'products') || imgUrl;
      const id = editId || ('p' + Date.now());
      await sb.from('products').upsert({ id, name, category, price, image_url: imgUrl });
      document.getElementById('product-modal').classList.add('hidden');
      await syncFromSupabase();
      showToast(`Product "${name}" saved.`);
    } else {
      const saveLocalProd = (imgUrl) => {
        if (editId) {
          const p = state.products.find(x => x.id === editId);
          if (p) { p.name = name; p.category = category; p.price = price; if (imgUrl) p.image = imgUrl; }
        } else {
          state.products.push({ id: 'p' + Date.now(), name, category, price, image: imgUrl || DEFAULT_IMAGES.tee });
        }
        saveLocalState(); document.getElementById('product-modal').classList.add('hidden'); renderAll();
        showToast(`Product "${name}" saved.`);
      };
      if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => saveLocalProd(ev.target.result);
        reader.readAsDataURL(file);
      } else saveLocalProd(null);
    }
  });

  document.getElementById('owner-reset-demo-btn').addEventListener('click', () => {
    if (isLive) return showToast('Live Supabase mode active — manage records directly.', 'info');
    state = JSON.parse(JSON.stringify(INITIAL_STATE));
    state.user = { role: 'owner', name: 'AuraKart Owner', email: 'owner@aurakart.in', location: 'Hyderabad' };
    saveLocalState();
    renderAll();
    showToast('Demo data restored.');
  });

  // Init
  setView('shop');
  if (isLive) syncFromSupabase();
})();
