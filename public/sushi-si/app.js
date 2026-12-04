const SITE = window.RESTAURANT_SITE || {};
const CATEGORIES = window.MENU_CATEGORIES || [];
const PRODUCTS = window.MENU_PRODUCTS || [];
const deliveryZones = new Map((SITE.deliveryZones || []).map((zone) => [zone.id, zone]));
const STORAGE_KEY = 'restaurant-client-demo-cart-v1';
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const productById = new Map(PRODUCTS.flatMap((product) => product.priceOptions
  ? product.priceOptions.map((price) => [`${product.id}-${price}`, { ...product, id: `${product.id}-${price}`, name: `${product.name} (${price} ₽)`, price }])
  : [[product.id, product]]));
const nodes = {
  heroImage: document.querySelector('[data-hero-image]'),
  demoNotice: document.querySelector('[data-demo-notice]'),
  categoryNav: document.querySelector('[data-category-nav]'),
  categoryTiles: document.querySelector('[data-category-tiles]'),
  categoryList: document.querySelector('[data-category-list]'),
  productGrid: document.querySelector('[data-product-grid]'),
  resultsLabel: document.querySelector('[data-results-label]'),
  emptyState: document.querySelector('[data-empty-state]'),
  noResults: document.querySelector('[data-no-results]'),
  menuTools: document.querySelector('[data-menu-tools]'),
  searchBox: document.querySelector('[data-search-box]'),
  search: document.querySelector('[data-search]'),
  headerCart: document.querySelector('.header-cart'),
  floatingCart: document.querySelector('[data-floating-cart]'),
  cartBackground: document.querySelectorAll('[data-cart-background]'),
  drawer: document.querySelector('.cart-drawer'),
  drawerClose: document.querySelector('.close-cart'),
  backdrop: document.querySelector('[data-cart-backdrop]'),
  cartItems: document.querySelector('[data-cart-items]'),
  cartEmpty: document.querySelector('[data-cart-empty]'),
  drawerTotal: document.querySelector('[data-drawer-total]'),
  fulfillment: document.querySelector('[data-fulfillment]'),
  fulfillmentMethods: document.querySelectorAll('[data-fulfillment-method]'),
  deliveryFields: document.querySelector('[data-delivery-fields]'),
  deliveryZones: document.querySelector('[data-delivery-zones]'),
  deliveryPhone: document.querySelector('[data-delivery-phone]'),
  deliveryPhoneError: document.querySelector('[data-delivery-phone-error]'),
  deliveryAddressInput: document.querySelector('[data-delivery-address-input]'),
  deliverySummary: document.querySelector('[data-delivery-summary]'),
  drawerSubtotal: document.querySelector('[data-drawer-subtotal]'),
  drawerDelivery: document.querySelector('[data-drawer-delivery]'),
  whatsappOrder: document.querySelector('[data-whatsapp-order]'),
  whatsappHint: document.querySelector('[data-whatsapp-hint]'),
  contactLink: document.querySelector('[data-contact-link]'),
  contactLabel: document.querySelector('[data-contact-label]'),
  contactAddress: document.querySelector('[data-contact-address]'),
  instagramLink: document.querySelector('[data-instagram-link]'),
  instagramLabel: document.querySelector('[data-instagram-label]'),
  toast: document.querySelector('[data-toast]'),
};

let activeCategory = 'all';
let searchText = '';
let lastFocusedElement = null;
let drawerOpen = false;
let drawerOpenFrame = 0;
let backdropHideTimer = 0;
let toastTimer = 0;
let fulfillmentMethod = 'pickup';
let cart = readCart();

function formatMoney(value) {
  return money.format(value);
}

function deliveryQuote(zone, subtotal) {
  if (!zone) return { min: 0, max: 0, free: false };
  if (subtotal >= zone.freeFrom) return { min: 0, max: 0, free: true };
  return { min: zone.feeMin, max: zone.feeMax, free: false };
}

function formatDeliveryFee(zone, subtotal) {
  const quote = deliveryQuote(zone, subtotal);
  if (quote.free) return 'Бесплатно';
  if (quote.min === quote.max) return formatMoney(quote.min);
  return `${formatMoney(quote.min).replace(/\s*₽$/u, '')}–${formatMoney(quote.max)}`;
}

function formatOrderTotal(subtotal, quote) {
  const min = subtotal + quote.min;
  const max = subtotal + quote.max;
  if (min === max) return formatMoney(min);
  return `${formatMoney(min).replace(/\s*₽$/u, '')}–${formatMoney(max)}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const clean = new Map();
    for (const [id, quantity] of Object.entries(saved)) {
      if (productById.has(id) && Number.isInteger(quantity) && quantity > 0) clean.set(id, quantity);
    }
    return clean;
  } catch {
    return new Map();
  }
}

function saveCart() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(cart)));
  } catch {
    // The cart remains usable on this page if browser storage is unavailable.
  }
}

function cartCount() {
  return [...cart.values()].reduce((sum, quantity) => sum + quantity, 0);
}

function cartTotal() {
  return [...cart.entries()].reduce((sum, [id, quantity]) => sum + productById.get(id).price * quantity, 0);
}

function phoneDigits(value) {
  const text = value.normalize('NFKC').trim();
  const digits = text.replace(/\D/g, '');
  if (text.startsWith('+')) return digits.startsWith('7') ? digits.slice(1) : null;
  return digits.length === 11 && /^[78]/.test(digits) ? digits.slice(1) : digits;
}

function formatLocalPhone(digits) {
  if (!digits) return '';
  let number = `(${digits.slice(0, 3)}`;
  if (digits.length >= 3) number += ')';
  if (digits.length > 3) number += ` ${digits.slice(3, 6)}`;
  if (digits.length > 6) number += `-${digits.slice(6, 8)}`;
  if (digits.length > 8) number += `-${digits.slice(8)}`;
  return number;
}

function normalizePhoneInput() {
  const input = nodes.deliveryPhone;
  const raw = input.value;
  const digits = phoneDigits(raw);
  const rawPrefixShown = raw.normalize('NFKC').trimStart().startsWith('+');
  const canFormat = digits !== null && digits.length <= 10;
  input.toggleAttribute('data-entered-prefix', !canFormat && rawPrefixShown);
  if (!canFormat) return;

  const formatted = formatLocalPhone(digits);
  if (formatted === raw) return;
  const digitsAfterCaret = raw.slice(input.selectionStart ?? raw.length).normalize('NFKC').replace(/\D/g, '').length;
  let caret = formatted.length;
  let digitsToSkip = digitsAfterCaret;
  while (caret > 0 && digitsToSkip > 0) {
    caret--;
    if (/\d/.test(formatted[caret])) digitsToSkip--;
  }
  input.value = formatted;
  input.setSelectionRange(caret, caret);
}

function deliveryPhoneNumber() {
  const digits = phoneDigits(nodes.deliveryPhone.value);
  return digits?.length === 10 ? `+7${digits}` : '';
}

function deliveryAddressText() {
  return nodes.deliveryAddressInput.value.replace(/\s+/g, ' ').trim();
}

function selectedDeliveryZone() {
  if (fulfillmentMethod !== 'delivery') return undefined;
  return deliveryZones.get(nodes.deliveryZones.querySelector('input:checked')?.value);
}

function deliveryIssue() {
  if (fulfillmentMethod !== 'delivery') return '';
  if (!deliveryPhoneNumber()) return 'Укажите номер телефона с кодом +7 и 10 цифрами.';
  if (!selectedDeliveryZone()) return 'Выберите населённый пункт для доставки.';
  if (!deliveryAddressText()) return 'Укажите адрес доставки.';
  return '';
}

function orderIsReady() {
  const phone = String(SITE.whatsappPhone || '').replace(/\D/g, '');
  return cartCount() > 0
    && !SITE.demoMode
    && Boolean(phone)
    && !deliveryIssue();
}

function updateContact() {
  const phone = String(SITE.whatsappPhone || '').replace(/\D/g, '');
  const label = SITE.contactLabel || (phone ? `Заказать: +${phone}` : 'Номер WhatsApp появится здесь');
  document.querySelectorAll('[data-brand-name]').forEach((element) => {
    element.textContent = SITE.name || 'НАЗВАНИЕ РЕСТОРАНА';
  });
  document.title = SITE.name ? `${SITE.name} — меню в Мескер-Юрте` : 'Меню ресторана';
  nodes.contactLabel.textContent = label;
  nodes.contactAddress.textContent = SITE.address || 'Контакты и адрес заведения добавим по данным клиента.';
  nodes.contactLink.setAttribute('aria-disabled', String(!phone));
  nodes.contactLink.tabIndex = phone ? 0 : -1;
  nodes.contactLink.href = phone ? `https://wa.me/${phone}` : '#contacts';
  const instagramUrl = String(SITE.instagramUrl || '');
  const instagramHandle = String(SITE.instagramHandle || '');
  nodes.instagramLabel.textContent = instagramHandle || 'Instagram';
  nodes.instagramLink.href = instagramUrl || '#contacts';
  nodes.instagramLink.setAttribute('aria-disabled', String(!instagramUrl));
  nodes.instagramLink.tabIndex = instagramUrl ? 0 : -1;
}

function updateFulfillmentPicker() {
  nodes.fulfillmentMethods.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.fulfillmentMethod === fulfillmentMethod));
  });
  nodes.deliveryFields.hidden = fulfillmentMethod !== 'delivery';
}

function renderDeliveryZones() {
  nodes.deliveryZones.innerHTML = [...deliveryZones.values()].map(({ id, name, freeFrom }) => `
    <label class="delivery-zone-option">
      <input class="visually-hidden" type="radio" name="delivery-zone" value="${escapeHTML(id)}" required>
      <span>${escapeHTML(name)}</span>
      <strong data-delivery-zone-fee="${escapeHTML(id)}"></strong>
      <small>Бесплатно от ${formatMoney(freeFrom)}</small>
    </label>
  `).join('');
}

function updateOrderTotals(subtotal = cartTotal()) {
  const zone = selectedDeliveryZone();
  const quote = deliveryQuote(zone, subtotal);
  const total = zone ? formatOrderTotal(subtotal, quote) : formatMoney(subtotal);
  document.querySelectorAll('[data-cart-total]').forEach((element) => { element.textContent = total; });
  if (nodes.drawerTotal.textContent !== total) nodes.drawerTotal.textContent = total;
  deliveryZones.forEach((deliveryZone) => {
    const feeLabel = nodes.deliveryZones.querySelector(`[data-delivery-zone-fee="${CSS.escape(deliveryZone.id)}"]`);
    if (feeLabel) feeLabel.textContent = formatDeliveryFee(deliveryZone, subtotal);
  });
  nodes.deliverySummary.hidden = !zone;
  if (zone) {
    nodes.drawerSubtotal.textContent = formatMoney(subtotal);
    nodes.drawerDelivery.textContent = formatDeliveryFee(zone, subtotal);
  }
}

function buildOrderMessage() {
  const zone = selectedDeliveryZone();
  const subtotal = cartTotal();
  const lines = [...cart.entries()].map(([id, quantity]) => {
    const product = productById.get(id);
    return `• ${product.name} × ${quantity} — ${formatMoney(product.price * quantity)}`;
  });
  const quote = zone ? deliveryQuote(zone, subtotal) : undefined;
  const deliveryLines = zone ? [
    `Телефон: ${deliveryPhoneNumber()}`,
    `Адрес: ${zone.name}, ${deliveryAddressText()}`,
    `Блюда: ${formatMoney(subtotal)}`,
    `Доставка: ${formatDeliveryFee(zone, subtotal)}${quote.free ? '' : ' (точная сумма зависит от адреса)'}`,
  ] : [];
  return [
    `Здравствуйте! Хочу оформить заказ в ${SITE.name || 'ресторане'}:`,
    '',
    ...lines,
    '',
    `Способ получения: ${fulfillmentMethod === 'delivery' ? 'доставка' : 'самовывоз'}`,
    ...deliveryLines,
    '',
    `${zone && quote.min !== quote.max ? 'Итого ориентировочно' : 'Итого'}: ${zone ? formatOrderTotal(subtotal, quote) : formatMoney(subtotal)}`,
  ].join('\n');
}

function updateOrderAction() {
  const phone = String(SITE.whatsappPhone || '').replace(/\D/g, '');
  const canOrder = orderIsReady();
  const issue = cartCount() > 0 ? deliveryIssue() : '';
  nodes.whatsappOrder.classList.toggle('is-disabled', !canOrder);
  nodes.whatsappOrder.setAttribute('aria-disabled', String(!canOrder));
  nodes.whatsappOrder.tabIndex = canOrder ? 0 : -1;
  nodes.whatsappOrder.href = canOrder
    ? `https://wa.me/${phone}?text=${encodeURIComponent(buildOrderMessage())}`
    : '#order';

  if (issue) {
    nodes.whatsappHint.textContent = issue;
  } else if (SITE.demoMode) {
    nodes.whatsappHint.textContent = 'Заказы отключены в режиме макета.';
  } else if (!phone) {
    nodes.whatsappHint.textContent = 'Номер для заказов добавим после получения контактов клиента.';
  } else {
    nodes.whatsappHint.textContent = 'Откроется чат ресторана с готовым текстом заказа.';
  }
}

function renderCategories() {
  const available = CATEGORIES.filter(({ id, featured }) => featured || id === 'all' || PRODUCTS.some(({ category }) => category === id));
  const featured = available.filter(({ featured }) => featured);
  nodes.categoryNav.innerHTML = featured.map(({ id, label }) => `
    <a href="#menu" data-category-shortcut="${escapeHTML(id)}">${escapeHTML(label)}</a>
  `).join('');
  nodes.categoryNav.hidden = !featured.length;
  nodes.categoryTiles.innerHTML = featured.map((category) => {
    const { id, label } = category;
    const productCover = PRODUCTS.find(({ category, image, demoPhoto }) => category === id && (image || demoPhoto));
    const cover = category.demoPhoto || category.image ? category : productCover;
    return `
      <button class="category-tile" type="button" data-category="${escapeHTML(id)}" aria-pressed="false" aria-controls="dishes">
        <span class="category-tile-media">${cover ? renderProductPhoto(cover) : ''}</span>
        <span class="category-tile-label">${escapeHTML(label)}</span>
        <span class="tile-arrow" aria-hidden="true"><span class="ui-arrow"></span></span>
      </button>
    `;
  }).join('');
  nodes.categoryTiles.hidden = !featured.length;
  nodes.categoryList.innerHTML = available.filter(({ featured }) => !featured).map(({ id, label }) => `
    <button class="category-button ticket" type="button" data-category="${escapeHTML(id)}" aria-pressed="${activeCategory === id}" aria-controls="dishes">
      ${escapeHTML(label)}
    </button>
  `).join('');
}

function selectCategory(id) {
  activeCategory = id;
  nodes.menuTools.querySelectorAll('[data-category]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.category === id));
  });
  renderProducts();
}

function getVisibleProducts() {
  const query = searchText.trim().toLocaleLowerCase('ru');
  return PRODUCTS.filter((product) => {
    const matchesCategory = activeCategory === 'all' || product.category === activeCategory;
    const searchable = `${product.name} ${product.description || ''} ${product.categoryLabel || ''}`.toLocaleLowerCase('ru');
    return matchesCategory && (!query || searchable.includes(query));
  });
}

function renderProductPhoto(product, { placeholder = false } = {}) {
  if (product.image) {
    return `<img class="product-image" src="${escapeHTML(product.image)}" alt="" loading="lazy" decoding="async">`;
  }
  if (Number.isInteger(product.demoPhoto) && product.demoPhoto >= 1 && product.demoPhoto <= 6) {
    const sheet = ['street', 'hot', 'snacks', 'combos'].includes(product.demoSheet) ? ` demo-photo--${product.demoSheet}` : '';
    return `<span class="demo-photo demo-photo--${product.demoPhoto}${sheet}" aria-hidden="true"></span>`;
  }
  if (placeholder && product.category) {
    const category = Object.hasOwn(CART_CATEGORY_ICONS, product.category) ? product.category : 'default';
    return `
      <span class="product-placeholder product-placeholder--${category}" aria-hidden="true">
        <span class="product-placeholder-symbol"><svg viewBox="0 0 48 48">${CART_CATEGORY_ICONS[category]}</svg></span>
        <span class="product-placeholder-copy">
          <span class="product-placeholder-category">${escapeHTML(product.categoryLabel || 'МЕНЮ')}</span>
          <span class="product-placeholder-title">Фото скоро</span>
          <span class="product-placeholder-caption">Добавим кадр блюда</span>
        </span>
      </span>`;
  }
  return '';
}

const CART_CATEGORY_ICONS = {
  rolls: '<rect x="8" y="12" width="32" height="24" rx="12"/><circle cx="18" cy="24" r="3"/><circle cx="30" cy="24" r="3"/><path d="M24 13v22"/>',
  burgers: '<path d="M7 19a17 17 0 0 1 34 0H7Z"/><path d="M7 22h34M10 27l4 3 4-3 5 3 5-3 5 3 5-3 3 2M8 34h32"/><path d="M10 38h28"/>',
  shawarma: '<path d="m10 10 29 5-13 27-9-3L10 10Z"/><path d="m13 16 22 4M16 23l15 3M19 30l9 2"/>',
  pizza: '<path d="m8 10 34-4-17 36L8 10Z"/><path d="m8 10 17 32"/><circle cx="24" cy="18" r="2.5"/><circle cx="29" cy="29" r="2.5"/><circle cx="18" cy="21" r="2"/>',
  combos: '<rect x="7" y="15" width="34" height="25" rx="3"/><path d="M7 23h34M22 23v17M31 7v9M35 9v7M39 7v9"/><circle cx="14" cy="31" r="2"/>',
  hot: '<path d="M8 26h32c-1 9-7 14-16 14S9 35 8 26Z"/><path d="M13 21c-3-4 3-5 0-9M23 21c-3-4 3-5 0-9M33 21c-3-4 3-5 0-9M15 30h18"/>',
  soups: '<path d="M6 24h36c-1 10-8 16-18 16S7 34 6 24Z"/><path d="M11 19c4-5 22-5 26 0M15 29h18M18 18v6M25 17v7M32 18v6"/>',
  pasta: '<circle cx="24" cy="25" r="17"/><circle cx="24" cy="25" r="10"/><path d="M17 25c2-7 12-7 14 0-2 7-12 7-14 0ZM11 8l8 9M9 10l8 8M7 12l8 8"/>',
  snacks: '<path d="m10 20 4 21h20l4-21H10Z"/><path d="m15 19-1-11M22 19V6M29 19l2-12M36 19l4-9M15 29h18"/>',
  salads: '<path d="M8 34c0-13 8-24 27-27 0 18-8 27-21 27H8Z"/><path d="M10 39c7-11 13-16 23-25M22 28l-1-10M28 22l8 1"/>',
  sauces: '<path d="M19 7h10v7l5 5v20H14V19l5-5V7Z"/><path d="M18 25h12M18 31h12M20 7v7M28 7v7"/>',
  extras: '<circle cx="24" cy="24" r="16"/><path d="M24 15v18M15 24h18"/>',
  drinks: '<path d="M13 12h22l-3 29H16l-3-29Z"/><path d="m20 12 3-6h10M17 22h15M23 22l2 19"/>',
  default: '<circle cx="24" cy="24" r="16"/><path d="M16 25h16M19 19h.01M29 19h.01M20 31c2 2 6 2 8 0"/>',
};

function renderCartProductVisual(product) {
  const photo = renderProductPhoto(product);
  if (photo) return photo;
  const category = Object.hasOwn(CART_CATEGORY_ICONS, product.category) ? product.category : 'default';
  return `<span class="cart-icon-fallback cart-icon-fallback--${category}" aria-hidden="true"><svg viewBox="0 0 48 48">${CART_CATEGORY_ICONS[category]}</svg></span>`;
}

function renderProduct(product) {
  const safeId = escapeHTML(product.id);
  const safeName = escapeHTML(product.name);
  const image = renderProductPhoto(product, { placeholder: true });
  const quantity = cart.get(product.id) || 0;
  const priceOptions = product.priceOptions?.length
    ? `<span class="price-variants-hint">Выберите цену</span><div class="price-options" role="group" aria-label="Выберите цену для ${safeName}">${product.priceOptions.map((price) => `
        <button class="add-button ticket ticket-split" type="button" data-add="${escapeHTML(`${product.id}-${price}`)}" data-price-variant aria-label="Добавить ${safeName} за ${formatMoney(price)}">
          <span>${formatMoney(price)}</span><b class="ticket-mark" aria-hidden="true">+</b>
        </button>
      `).join('')}</div>`
    : '';

  return `
    <article class="product-card">
      <div class="product-image-wrap"${image ? '' : ' hidden'}>
        ${image}
        ${product.tag ? `<span class="product-tag">${escapeHTML(product.tag)}</span>` : ''}
      </div>
      <div class="product-info">
        <h3>${safeName}</h3>
        ${product.description ? `<p class="product-description">${escapeHTML(product.description)}</p>` : ''}
        <div class="product-footer${priceOptions ? ' product-footer--variants' : ''}">
          ${priceOptions || `
            <span class="product-price">${formatMoney(product.price)}</span>
            <button class="add-button ticket ticket-split" type="button" data-add="${safeId}" aria-label="${escapeHTML(addButtonLabel(product.name, quantity))}">
              <span>${addButtonText(quantity)}</span><b class="ticket-mark" aria-hidden="true">+</b>
            </button>
          `}
        </div>
      </div>
    </article>
  `;
}

function pluralize(count, words) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return words[2];
  if (last === 1) return words[0];
  if (last >= 2 && last <= 4) return words[1];
  return words[2];
}

function renderProducts() {
  const visibleProducts = getVisibleProducts();
  const hasProducts = PRODUCTS.length > 0;
  nodes.emptyState.hidden = hasProducts;
  nodes.menuTools.hidden = !hasProducts;
  nodes.searchBox.hidden = !hasProducts;
  nodes.resultsLabel.hidden = !hasProducts;
  nodes.resultsLabel.textContent = `${visibleProducts.length} ${pluralize(visibleProducts.length, ['блюдо', 'блюда', 'блюд'])}`;
  nodes.productGrid.hidden = visibleProducts.length === 0;
  nodes.noResults.hidden = !hasProducts || visibleProducts.length > 0;
  if (!nodes.noResults.hidden) {
    const categoryIsEmpty = activeCategory !== 'all'
      && !searchText.trim()
      && !PRODUCTS.some(({ category }) => category === activeCategory);
    nodes.noResults.querySelector('h3').textContent = categoryIsEmpty ? 'Каталог скоро пополним' : 'Ничего не нашлось.';
    nodes.noResults.querySelector('p').textContent = categoryIsEmpty
      ? 'Позиции этой категории добавим по меню ресторана.'
      : 'Попробуйте другое название или категорию.';
  }
  nodes.productGrid.innerHTML = visibleProducts.map(renderProduct).join('');
}

function addButtonText(quantity) {
  return quantity ? `В корзине: ${quantity}` : 'В корзину';
}

function addButtonLabel(name, quantity) {
  return quantity ? `Добавить ещё: ${name}. Уже в корзине: ${quantity}` : `Добавить в корзину: ${name}`;
}

function updateProductButton(id) {
  const button = nodes.productGrid.querySelector(`[data-add="${CSS.escape(id)}"]`);
  if (!button) return;
  if (button.hasAttribute('data-price-variant')) return;
  const product = productById.get(id);
  const quantity = cart.get(id) || 0;
  button.querySelector('span').textContent = addButtonText(quantity);
  button.setAttribute('aria-label', addButtonLabel(product.name, quantity));
}

function renderCart() {
  const entries = [...cart.entries()];
  const count = cartCount();
  const total = cartTotal();
  nodes.floatingCart.hidden = count === 0;
  document.querySelectorAll('[data-cart-count]').forEach((element) => { element.textContent = count; });
  nodes.cartEmpty.hidden = entries.length > 0;
  nodes.cartItems.hidden = entries.length === 0;
  nodes.fulfillment.hidden = entries.length === 0;
  if (entries.length === 0) {
    fulfillmentMethod = 'pickup';
    nodes.deliveryPhone.value = '';
    nodes.deliveryPhone.removeAttribute('data-entered-prefix');
    nodes.deliveryPhone.removeAttribute('aria-invalid');
    nodes.deliveryPhoneError.hidden = true;
    nodes.deliveryAddressInput.value = '';
    nodes.deliveryZones.querySelectorAll('input').forEach((radio) => { radio.checked = false; });
  }
  updateFulfillmentPicker();
  updateOrderTotals(total);

  nodes.cartItems.innerHTML = entries.map(([id, quantity]) => {
    const product = productById.get(id);
    const safeId = escapeHTML(id);
    const image = renderCartProductVisual(product);
    return `
      <article class="cart-line">
        <div class="cart-line-image" aria-hidden="true">${image}</div>
        <div class="cart-line-info">
          <h3>${escapeHTML(product.name)}</h3>
          <span>${formatMoney(product.price)} · ${formatMoney(product.price * quantity)}</span>
        </div>
        <div class="cart-line-controls">
          <div class="quantity-control" aria-label="Количество: ${quantity}">
            <button type="button" data-decrease="${safeId}" aria-label="Уменьшить количество: ${escapeHTML(product.name)}">−</button>
            <output>${quantity}</output>
            <button type="button" data-increase="${safeId}" aria-label="Увеличить количество: ${escapeHTML(product.name)}">+</button>
          </div>
          <button class="remove-line" type="button" data-remove="${safeId}">Убрать</button>
        </div>
      </article>
    `;
  }).join('');

  updateOrderAction();
}

function addToCart(id) {
  if (!productById.has(id)) return;
  cart.set(id, (cart.get(id) || 0) + 1);
  saveCart();
  renderCart();
  updateProductButton(id);
  showToast(`${productById.get(id).name} добавлен в заказ`);
}

function changeQuantity(id, change) {
  const next = (cart.get(id) || 0) + change;
  if (next <= 0) cart.delete(id);
  else cart.set(id, next);
  saveCart();
  renderCart();
  updateProductButton(id);
}

function removeFromCart(id) {
  cart.delete(id);
  saveCart();
  renderCart();
  updateProductButton(id);
}

function openCart() {
  if (drawerOpen) return;
  drawerOpen = true;
  lastFocusedElement = document.activeElement;
  window.clearTimeout(backdropHideTimer);
  nodes.backdrop.hidden = false;
  nodes.drawer.inert = false;
  nodes.drawer.setAttribute('aria-hidden', 'false');
  nodes.drawerClose.focus({ preventScroll: true });
  nodes.cartBackground.forEach((element) => { element.inert = true; });
  document.body.classList.add('cart-open');
  drawerOpenFrame = requestAnimationFrame(() => {
    nodes.backdrop.classList.add('is-visible');
    nodes.drawer.classList.add('is-open');
  });
}

function closeCart() {
  if (!drawerOpen) return;
  drawerOpen = false;
  cancelAnimationFrame(drawerOpenFrame);
  nodes.backdrop.classList.remove('is-visible');
  nodes.drawer.classList.remove('is-open');
  nodes.drawer.inert = true;
  nodes.drawer.setAttribute('aria-hidden', 'true');
  nodes.cartBackground.forEach((element) => { element.inert = false; });
  document.body.classList.remove('cart-open');
  backdropHideTimer = window.setTimeout(() => { nodes.backdrop.hidden = true; }, 280);
  const returnTarget = lastFocusedElement instanceof HTMLElement && !lastFocusedElement.hidden
    ? lastFocusedElement
    : nodes.headerCart;
  returnTarget.focus({ preventScroll: true });
}

function showToast(message) {
  nodes.toast.textContent = message;
  nodes.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => nodes.toast.classList.remove('is-visible'), 1900);
}

nodes.menuTools.addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (button) selectCategory(button.dataset.category);
});

nodes.categoryNav.addEventListener('click', (event) => {
  const link = event.target.closest('[data-category-shortcut]');
  if (link) selectCategory(link.dataset.categoryShortcut);
});

nodes.search.addEventListener('input', () => {
  searchText = nodes.search.value;
  renderProducts();
});

nodes.productGrid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-add]');
  if (button) addToCart(button.dataset.add);
});

nodes.cartItems.addEventListener('click', (event) => {
  const button = event.target.closest('[data-increase], [data-decrease], [data-remove]');
  if (!button) return;
  const restoreFocus = document.activeElement === button;
  if (button.dataset.increase) changeQuantity(button.dataset.increase, 1);
  else if (button.dataset.decrease) changeQuantity(button.dataset.decrease, -1);
  else removeFromCart(button.dataset.remove);
  if (restoreFocus) {
    const action = button.dataset.increase ? 'increase' : 'decrease';
    const id = button.dataset[action];
    const replacement = id && nodes.cartItems.querySelector(`[data-${action}="${CSS.escape(id)}"]`);
    const fallback = nodes.cartItems.querySelector('button') || nodes.drawerClose;
    (replacement || fallback).focus();
  }
});

nodes.fulfillment.addEventListener('click', (event) => {
  const button = event.target.closest('[data-fulfillment-method]');
  if (!button) return;
  fulfillmentMethod = button.dataset.fulfillmentMethod;
  updateFulfillmentPicker();
  updateOrderTotals();
  updateOrderAction();
});

nodes.deliveryZones.addEventListener('change', () => {
  updateOrderTotals();
  updateOrderAction();
});

function refreshDeliveryPhone() {
  normalizePhoneInput();
  nodes.deliveryPhone.removeAttribute('aria-invalid');
  nodes.deliveryPhoneError.hidden = true;
  updateOrderAction();
}

nodes.deliveryPhone.addEventListener('input', refreshDeliveryPhone);
nodes.deliveryPhone.addEventListener('beforeinput', (event) => {
  const { value, selectionStart, selectionEnd } = nodes.deliveryPhone;
  const backward = event.inputType === 'deleteContentBackward';
  if ((!backward && event.inputType !== 'deleteContentForward') || selectionStart !== selectionEnd) return;
  const direction = backward ? -1 : 1;
  let index = selectionStart + (backward ? -1 : 0);
  if (!/[() -]/.test(value[index] ?? '')) return;
  while (/[() -]/.test(value[index] ?? '')) index += direction;
  event.preventDefault();
  if (index >= 0 && index < value.length) {
    nodes.deliveryPhone.setRangeText('', index, index + 1, 'start');
    refreshDeliveryPhone();
  } else {
    const edge = backward ? 0 : value.length;
    nodes.deliveryPhone.setSelectionRange(edge, edge);
  }
});
nodes.deliveryPhone.addEventListener('blur', () => {
  normalizePhoneInput();
  const invalid = nodes.deliveryPhone.value.length > 0 && !deliveryPhoneNumber();
  nodes.deliveryPhoneError.hidden = !invalid;
  if (invalid) nodes.deliveryPhone.setAttribute('aria-invalid', 'true');
  else nodes.deliveryPhone.removeAttribute('aria-invalid');
  updateOrderAction();
});

nodes.deliveryAddressInput.addEventListener('input', updateOrderAction);
nodes.deliveryAddressInput.addEventListener('blur', () => {
  nodes.deliveryAddressInput.value = deliveryAddressText();
  updateOrderAction();
});

document.querySelectorAll('[data-open-cart]').forEach((button) => button.addEventListener('click', openCart));
document.querySelectorAll('[data-close-cart]').forEach((button) => button.addEventListener('click', closeCart));
nodes.backdrop.addEventListener('click', closeCart);
nodes.whatsappOrder.addEventListener('click', (event) => {
  if (!orderIsReady()) event.preventDefault();
});

nodes.drawer.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  const controls = Array.from(nodes.drawer.querySelectorAll('a[href], button, input'))
    .filter((element) => element.tabIndex >= 0 && !element.disabled && !element.closest('[hidden]'));
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

document.addEventListener('keydown', (event) => {
  if (!drawerOpen && !nodes.menuTools.hidden && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    nodes.search.focus();
  }
  if (event.key === 'Escape' && drawerOpen) closeCart();
});

if (SITE.heroImage) {
  nodes.heroImage.src = SITE.heroImage;
  nodes.heroImage.hidden = false;
}
nodes.demoNotice.hidden = !SITE.demoMode;

renderCategories();
renderProducts();
renderDeliveryZones();
renderCart();
updateContact();
