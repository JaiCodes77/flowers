(() => {
  'use strict';

  const { SITE, PRODUCTS, SPECIES } = window;
  const PHOTOS = window.PHOTOS || {};

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => new Intl.NumberFormat(SITE.locale, { style: 'currency', currency: SITE.currency, maximumFractionDigits: 0 }).format(n);
  const byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---------- Photos ----------
  // Each photo lives at img/<key>.webp (key is "shop/<product id>" or "species/<species id>").
  // js/photos.js holds the photographer and licence for each key.
  const photo = (key, alt, eager) => `<img src="img/${key}.webp" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.parentNode.classList.add('noimg')">`;
  function credit(key) {
    const c = PHOTOS[key];
    return c ? `<a class="credit" href="${esc(c.source)}" target="_blank" rel="noopener">Photo: ${esc(c.author)} · ${esc(c.license)}</a>` : '';
  }
  const SPRIG = `<svg class="sprig" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M24 46V21"/><path d="M24 35c-6 0-10.5-4-11.5-9.5 6.2 0 10.5 3.5 11.5 9.5Z"/><path d="M24 30.5c5.4 0 9.6-3.4 10.6-8.6-5.6 0-9.6 3.2-10.6 8.6Z"/>
    <path d="M24 21c-3.8 0-6.6-2.8-6.6-6.6 0-4 3-7.8 6.6-10.4 3.6 2.6 6.6 6.4 6.6 10.4 0 3.8-2.8 6.6-6.6 6.6Z"/><path d="M24 21c-2-3.2-2-8.6 0-13.4 2 4.8 2 10.2 0 13.4Z"/></svg>`;
  const ARROW = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>';
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  };
  let idn = 0;
  const uid = () => 'u' + (++idn);
  const app = $('#app');

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3400);
  }

  // ---------- Reviews (shared via server.js, falls back to this browser) ----------
  const Reviews = {
    list: [], mode: 'local', loaded: false,
    async load() {
      try {
        const res = await fetch('api/reviews', { headers: { accept: 'application/json' } });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error();
        this.list = data;
        this.mode = 'server';
      } catch {
        this.list = store.get('bb-reviews', []);
        this.mode = 'local';
      }
      this.loaded = true;
      renderReviewBits();
    },
    async add(r) {
      if (this.mode === 'server') {
        const res = await fetch('api/reviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not post your review. Please try again.');
        this.list.unshift(body);
      } else {
        if (r.website) return;
        const { website, ...rest } = r;
        this.list.unshift({ ...rest, id: uid() + Date.now(), createdAt: new Date().toISOString() });
        store.set('bb-reviews', this.list);
      }
      renderReviewBits();
    },
  };

  const starsHTML = v => `<span class="stars" style="--v:${Math.round(v / 5 * 100)}%" role="img" aria-label="${v.toFixed(1)} out of 5 stars"></span>`;
  const fmtDate = iso => new Date(iso).toLocaleDateString(SITE.locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  function ratingFor(id) {
    const rated = Reviews.list.filter(r => r.flowerId === id && r.rating);
    return { count: rated.length, avg: rated.length ? rated.reduce((s, r) => s + r.rating, 0) / rated.length : 0 };
  }

  function reviewItem(r) {
    const p = byId[r.flowerId];
    return `<article class="review">
      <div class="avatar" style="--h:${hue(r.name)}">${esc((r.name.trim()[0] || '?').toUpperCase())}</div>
      <div class="review-main">
        <header><strong>${esc(r.name)}</strong><time datetime="${esc(r.createdAt)}">${fmtDate(r.createdAt)}</time></header>
        <div class="review-tags">${r.rating ? starsHTML(r.rating) : '<span class="comment-tag">Comment</span>'}
        ${p ? `<button class="about" data-action="open-product" data-id="${p.id}">${esc(p.name)}</button>` : ''}</div>
        <p>${esc(r.text)}</p>
      </div>
    </article>`;
  }

  function emptyReviews(key) {
    if (key === 'latest') {
      return `<div class="empty-reviews wide-empty">${SPRIG}<div><h3>No reviews yet.</h3><p>Be the very first to leave a few kind words.</p></div><a class="btn btn-primary" href="#/reviews">Write a review</a></div>`;
    }
    return `<div class="empty-reviews">${SPRIG}<p>No reviews here yet. Be the first to share some love.</p></div>`;
  }

  function summaryHTML() {
    const rated = Reviews.list.filter(r => r.rating);
    const avg = rated.length ? rated.reduce((s, r) => s + r.rating, 0) / rated.length : 0;
    const posts = Reviews.list.length;
    return `<div class="sum-top"><div class="sum-avg">${rated.length ? avg.toFixed(1) : '–'}</div>
      <div>${starsHTML(avg)}<p>${rated.length} rating${rated.length === 1 ? '' : 's'} · ${posts} post${posts === 1 ? '' : 's'}</p></div></div>
      <div class="bars">${[5, 4, 3, 2, 1].map(s => {
        const c = rated.filter(r => r.rating === s).length;
        return `<div class="bar"><span>${s}</span><i><b style="width:${rated.length ? c / rated.length * 100 : 0}%"></b></i><span>${c}</span></div>`;
      }).join('')}</div>`;
  }

  function renderReviewBits() {
    $$('[data-review-list]').forEach(el => {
      const key = el.dataset.reviewList;
      let list = Reviews.list;
      if (key === 'latest') list = list.slice(0, 3);
      else if (key === 'all') {
        const f = $('#reviewFilter')?.value || 'all';
        if (f === 'general') list = list.filter(r => !r.flowerId);
        else if (f !== 'all') list = list.filter(r => r.flowerId === f);
      } else list = list.filter(r => r.flowerId === key);
      el.innerHTML = !Reviews.loaded ? '<p class="muted">Loading reviews…</p>' : list.length ? list.map(reviewItem).join('') : emptyReviews(key);
    });
    $$('[data-review-summary]').forEach(el => { el.innerHTML = summaryHTML(); });
    $$('[data-rating-for]').forEach(el => {
      const { count, avg } = ratingFor(el.dataset.ratingFor);
      el.innerHTML = count ? `${starsHTML(avg)}<span>(${count})</span>` : '';
    });
    const note = $('#localNote');
    if (note) note.hidden = !(Reviews.loaded && Reviews.mode === 'local' && (location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname)));
  }

  function reviewForm(flowerId) {
    const u = uid();
    const about = flowerId
      ? `<input type="hidden" name="flowerId" value="${flowerId}">`
      : `<label class="field">About<select name="flowerId"><option value="">The shop in general</option>${PRODUCTS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`;
    return `<form class="review-form stack" data-review-form novalidate>
      <div class="${flowerId ? '' : 'row2'}"><label class="field">Your name<input name="name" required maxlength="60" autocomplete="name"></label>${about}</div>
      <fieldset class="rate"><legend>Your rating <span class="opt">(optional, skip it to just comment)</span></legend>
        <div class="stars-input">${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="${u}r${n}" name="rating" value="${n}"><label for="${u}r${n}" title="${n} star${n > 1 ? 's' : ''}">★</label>`).join('')}</div>
        <button type="button" class="link" data-action="clear-rating">clear</button>
      </fieldset>
      <label class="field">Your review or comment<textarea name="text" required minlength="3" maxlength="1000" rows="4" placeholder="What did you love?"></textarea></label>
      <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button type="submit" class="btn btn-primary">Post it</button>
    </form>`;
  }

  // ---------- Cart ----------
  let cart = store.get('bb-cart', {});

  function saveCart() { store.set('bb-cart', cart); renderCart(); }

  function addToCart(id, qty = 1) {
    if (!byId[id]) return;
    cart[id] = Math.min(99, (cart[id] || 0) + qty);
    saveCart();
    const c = $('#cartCount');
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    toast(`${byId[id].name} added to your basket`);
  }

  function renderCart() {
    const entries = Object.entries(cart).filter(([id, q]) => byId[id] && q > 0);
    const count = entries.reduce((s, [, q]) => s + q, 0);
    const total = entries.reduce((s, [id, q]) => s + byId[id].price * q, 0);
    const c = $('#cartCount');
    c.textContent = count;
    c.hidden = !count;
    $('#cartItems').innerHTML = entries.length ? entries.map(([id, q]) => {
      const p = byId[id];
      return `<div class="ci">
        <div class="ci-art media" data-label="">${photo('shop/' + id, p.name)}</div>
        <div class="ci-info"><strong>${esc(p.name)}</strong><span>${esc(p.unit)} · ${money(p.price)}</span>
          <div class="qty sm"><button data-action="cart-dec" data-id="${id}" aria-label="One less">−</button><span>${q}</span><button data-action="cart-inc" data-id="${id}" aria-label="One more">+</button></div></div>
        <div class="ci-end"><span class="price">${money(p.price * q)}</span><button class="link" data-action="cart-remove" data-id="${id}">Remove</button></div>
      </div>`;
    }).join('') : `<div class="cart-empty">${SPRIG}<p>Your basket is empty.</p><a class="btn btn-primary" href="#/shop" data-action="close-all">Browse flowers</a></div>`;
    $('#cartTotal').textContent = money(total);
    $('#cartCheckout').hidden = !entries.length;
  }

  // ---------- Panels ----------
  function openCart() {
    document.body.classList.add('drawer-open');
    $('#drawer').setAttribute('aria-hidden', 'false');
    setTimeout(() => $('#drawer .icon-btn').focus(), 50);
  }
  function closeAll() {
    document.body.classList.remove('drawer-open', 'modal-open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    $('#modal').setAttribute('aria-hidden', 'true');
  }

  function openProduct(id) {
    const p = byId[id];
    if (!p) return;
    const sp = p.species && SPECIES.find(s => s.id === p.species);
    $('#modalBody').innerHTML = `<div class="pd">
        <div class="pd-media media" data-label="${esc(p.name)}">${photo('shop/' + p.id, p.name, true)}</div>
        <div class="pd-info">
          <p class="eyebrow">${esc(p.category)}</p>
          <h2>${esc(p.name)}</h2>
          <p class="latin">${esc(p.latin)}</p>
          <p class="pd-price">${money(p.price)} <small>/ ${esc(p.unit)}</small></p>
          <p>${esc(p.desc)}</p>
          <dl class="facts"><div><dt>Meaning</dt><dd>${esc(p.meaning)}</dd></div><div><dt>Colours</dt><dd>${esc(p.colors)}</dd></div></dl>
          ${p.care ? `<p class="note">${esc(p.care)}</p>` : ''}
          ${sp ? `<p class="note soft">Curious about this one? It's also in the <a href="#/species" data-action="close-all">rare species cabinet</a>.</p>` : ''}
          <div class="buy">
            <div class="qty" id="pdQty"><button data-action="q-dec" aria-label="One less">−</button><input value="1" inputmode="numeric" aria-label="Quantity"><button data-action="q-inc" aria-label="One more">+</button></div>
            <button class="btn btn-primary" data-action="add-qty" data-id="${p.id}">Add to basket · ${money(p.price)}</button>
          </div>
          ${credit('shop/' + p.id)}
        </div>
      </div>
      <section class="pd-reviews">
        <div class="pd-reviews-head"><h3>Reviews &amp; comments</h3><span data-rating-for="${p.id}" class="meta"></span></div>
        <div class="pd-reviews-grid">
          <div class="review-list" data-review-list="${p.id}"></div>
          <div class="form-card">${reviewForm(p.id)}</div>
        </div>
      </section>`;
    renderReviewBits();
    document.body.classList.add('modal-open');
    $('#modal').setAttribute('aria-hidden', 'false');
    $('#modal .modal-card').scrollTop = 0;
  }

  // ---------- Views ----------
  function productCard(p) {
    return `<article class="card" data-reveal>
      <button class="card-media media" data-action="open-product" data-id="${p.id}" data-label="${esc(p.name)}" data-cursor="View" aria-label="View ${esc(p.name)}">
        ${p.tag ? `<span class="pill">${esc(p.tag)}</span>` : ''}${photo('shop/' + p.id, p.name)}
        <span class="peek" aria-hidden="true">Quick view</span>
      </button>
      <div class="card-body">
        <div>
          <p class="latin">${esc(p.latin)}</p>
          <h3><button data-action="open-product" data-id="${p.id}">${esc(p.name)}</button></h3>
          <p class="meta">${esc(p.unit)} <span data-rating-for="${p.id}" class="rating-inline"></span></p>
        </div>
        <div class="card-end">
          <span class="price">${money(p.price)}</span>
          <button class="add" data-action="add" data-id="${p.id}" aria-label="Add ${esc(p.name)} to basket">
            <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          </button>
        </div>
      </div>
    </article>`;
  }

  function plateCard(s) {
    const no = SPECIES.indexOf(s) + 1;
    return `<article class="plate" data-reveal>
      <div class="plate-media media" data-label="${esc(s.name)}">
        <span class="plate-no">Plate ${String(no).padStart(2, '0')}</span><span class="plate-region">${esc(s.region)}</span>
        ${photo('species/' + s.id, `${s.name} (${s.latin})`)}
      </div>
      <div class="plate-body">
        <h3>${esc(s.name)}</h3>
        <p class="latin">${esc(s.latin)}</p>
        <dl class="plate-meta">
          <div><dt>Family</dt><dd>${esc(s.family)}</dd></div>
          <div><dt>Native to</dt><dd>${esc(s.native)}</dd></div>
          <div><dt>Colour</dt><dd>${esc(s.color)}</dd></div>
        </dl>
        <p class="fact">${esc(s.fact)}</p>
        <div class="traits">${s.traits.map(t => `<span>${esc(t)}</span>`).join('')}</div>
        ${s.product ? `<button class="btn btn-line" data-action="open-product" data-id="${s.product}">Available in the shop</button>` : ''}
        ${credit('species/' + s.id)}
      </div>
    </article>`;
  }

  const pageHead = (eyebrow, title, lede) => `<section class="page-head wrap">
    <p class="eyebrow rise">${eyebrow}</p><h1 class="split">${title}</h1><p class="lede rise d2">${lede}</p></section>`;

  // Hero slideshow: product ids shown in the arched frame, in order.
  const HERO_SLIDES = ['blush-peonies', 'velvet-roses', 'cafe-dahlias', 'sunrise-tulips', 'ranunculus-confetti'];

  function viewHome() {
    const featured = PRODUCTS.filter(p => p.featured);
    const teaser = ['rafflesia', 'ghost-orchid', 'jade-vine'].map(id => SPECIES.find(s => s.id === id));
    const names = SPECIES.map(s => `<span>${esc(s.name)}</span>`).join('');
    const slides = HERO_SLIDES.map(id => byId[id]).filter(Boolean);
    const total = String(slides.length).padStart(2, '0');
    return `
      <section class="hero">
        <div class="wrap hero-grid">
          <div class="hero-copy">
            <p class="eyebrow rise">Hand-tied bouquets · Rare blooms</p>
            <h1 class="split">Flowers that say what <em>words</em> can't.</h1>
            <p class="lede rise d2">Bouquets, potted beauties and exotic stems, chosen one flower at a time. Plus a little cabinet of the world's most extraordinary species.</p>
            <div class="cta-row rise d3">
              <a class="btn btn-primary" href="#/shop" data-magnetic>Shop the flowers ${ARROW}</a>
              <a class="btn btn-ghost" href="#/species" data-magnetic>Meet rare species</a>
            </div>
            <dl class="hero-stats rise d4">
              <div><dt data-count="${PRODUCTS.length}">${PRODUCTS.length}</dt><dd>Bouquets &amp; blooms</dd></div>
              <div><dt data-count="${SPECIES.length}">${SPECIES.length}</dt><dd>Rare species</dd></div>
              <div><dt data-count="${new Set(PRODUCTS.map(p => p.category)).size}">${new Set(PRODUCTS.map(p => p.category)).size}</dt><dd>Ways to gift</dd></div>
            </dl>
          </div>
          <div class="hero-media">
            <div class="hero-frame" id="heroFrame" data-cursor="View">
              ${slides.map((p, i) => `<button class="slide media ${i ? '' : 'on'}" data-action="open-product" data-id="${p.id}" data-label="${esc(p.name)}" tabindex="${i ? -1 : 0}" aria-label="View ${esc(p.name)}">${photo('shop/' + p.id, p.name, i === 0)}</button>`).join('')}
              <div class="hero-caption" aria-hidden="true">
                <span class="hc-count"><b id="hcNo">01</b> / ${total}</span>
                <span class="hc-name" id="hcName">${esc(slides[0]?.name || '')}</span>
                <span class="hc-bar" id="hcBar"><i></i></span>
              </div>
            </div>
            <div class="hero-small" data-parallax="-50">${photo('species/blue-passionflower', 'Blue passionflower')}</div>
            <div class="badge" aria-hidden="true">
              <svg class="ring" viewBox="0 0 132 132"><defs><path id="ringPath" d="M66 66m-49 0a49 49 0 1 1 98 0a49 49 0 1 1 -98 0"/></defs>
                <text><textPath href="#ringPath">Hand-tied · Rare blooms · Made with love ·</textPath></text></svg>
              ${SPRIG}
            </div>
          </div>
        </div>
      </section>

      <div class="marquee" aria-hidden="true"><div class="marquee-track">${names}${names}</div></div>

      <section class="wrap section">
        <div class="section-head" data-reveal>
          <div><p class="eyebrow">Signature bouquets</p><h2>Fresh from the <em>flower room</em></h2></div>
          <a class="link-arrow" href="#/shop">See all ${PRODUCTS.length} flowers</a>
        </div>
        <div class="grid">${featured.map(productCard).join('')}</div>
      </section>

      <section class="cabinet">
        <div class="wrap">
          <div class="section-head" data-reveal>
            <div><p class="eyebrow">The rare species cabinet</p><h2>Nature's strangest, <em>loveliest</em> blooms</h2>
            <p class="lede">Flowers that smell of chocolate, bloom for one night, or float with no leaves at all. A field guide to the extraordinary.</p></div>
            <a class="btn btn-light" href="#/species" data-magnetic>Open the cabinet ${ARROW}</a>
          </div>
          <div class="plates">${teaser.map(plateCard).join('')}</div>
        </div>
      </section>

      <section class="band">
        <div class="band-img" data-parallax="90">${photo('shop/garden-party', 'A garden-style bouquet of mixed seasonal flowers')}</div>
        <div class="band-copy" data-reveal>
          <p class="eyebrow light">The Bloom &amp; Bough promise</p>
          <h2>Every stem, chosen <em>by hand.</em></h2>
          <a class="btn btn-light" href="#/shop" data-magnetic>Find your bouquet ${ARROW}</a>
        </div>
      </section>

      <section class="wrap section">
        <div class="section-head" data-reveal><div><p class="eyebrow">How ordering works</p><h2>Three small steps to <em>someone's smile</em></h2></div></div>
        <div class="steps">
          <div class="step" data-reveal><span class="step-num">i.</span><h3>Pick your flowers</h3><p>Browse the shop and add whatever makes your heart skip to your basket.</p></div>
          <div class="step" data-reveal><span class="step-num">ii.</span><h3>Send your request</h3><p>Add delivery details and a card message. Your order lands straight in my inbox.</p></div>
          <div class="step" data-reveal><span class="step-num">iii.</span><h3>We confirm together</h3><p>I'll reply by email to confirm availability, delivery and payment. Then the flowers are on their way.</p></div>
        </div>
      </section>

      <section class="wrap section tight">
        <div class="section-head" data-reveal>
          <div><p class="eyebrow">Kind words</p><h2>From our <em>flower friends</em></h2></div>
          <a class="link-arrow" href="#/reviews">Read &amp; write reviews</a>
        </div>
        <div class="review-list three" data-review-list="latest"></div>
      </section>

      <section class="wrap">
        <div class="cta-band" data-reveal>
          <div class="cta-copy">
            <p class="eyebrow light">Bespoke</p>
            <h2>Something <em>special</em> in mind?</h2>
            <p>A custom bouquet, a big occasion or just a question. I'd love to hear from you.</p>
            <a class="btn btn-light" href="#/contact" data-magnetic>Get in touch ${ARROW}</a>
          </div>
          <div class="cta-media media" data-label="">${photo('shop/cafe-dahlias', "Café au Lait dahlias")}</div>
        </div>
      </section>`;
  }

  const shopState = { cat: 'All', q: '', sort: 'featured' };
  function viewShop() {
    const cats = ['All', ...new Set(PRODUCTS.map(p => p.category))];
    return pageHead('The flower shop', 'Pick your <em>petals</em>', 'Bouquets, potted plants, exotic stems and dried bundles. Tap any flower for details, meanings and reviews.') + `
      <section class="wrap">
        <div class="toolbar" data-reveal>
          <div class="chips">${cats.map(c => `<button class="chip ${c === shopState.cat ? 'on' : ''}" data-action="cat" data-cat="${c}">${c}</button>`).join('')}</div>
          <div class="tools">
            <label class="search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
              <input type="search" id="shopSearch" placeholder="Search flowers" value="${esc(shopState.q)}" aria-label="Search flowers"></label>
            <select id="shopSort" aria-label="Sort">
              <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name A–Z</option>
            </select>
          </div>
        </div>
        <div class="grid" id="shopGrid"></div>
      </section>`;
  }
  function renderShopGrid() {
    const q = shopState.q.trim().toLowerCase();
    const list = PRODUCTS.filter(p => (shopState.cat === 'All' || p.category === shopState.cat)
      && (!q || `${p.name} ${p.latin} ${p.category} ${p.colors} ${p.meaning}`.toLowerCase().includes(q)));
    if (shopState.sort === 'low') list.sort((a, b) => a.price - b.price);
    if (shopState.sort === 'high') list.sort((a, b) => b.price - a.price);
    if (shopState.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    $('#shopGrid').innerHTML = list.length ? list.map(productCard).join('') : `<p class="empty">No flowers match "${esc(shopState.q)}". Try another word?</p>`;
    renderReviewBits();
    reveal();
  }

  const speciesState = { region: 'All', q: '' };
  function viewSpecies() {
    const regions = ['All', ...new Set(SPECIES.map(s => s.region))];
    return pageHead('A cabinet of curiosities', 'The world\'s most <em>extraordinary</em> flowers', `${SPECIES.length} remarkable species, from a flower a metre wide to an orchid with no leaves. Each one is a small wonder of evolution.`) + `
      <section class="wrap">
        <div class="toolbar" data-reveal>
          <div class="chips">${regions.map(r => `<button class="chip ${r === speciesState.region ? 'on' : ''}" data-action="region" data-region="${r}">${r}</button>`).join('')}</div>
          <div class="tools"><label class="search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input type="search" id="speciesSearch" placeholder="Search species" value="${esc(speciesState.q)}" aria-label="Search species"></label></div>
        </div>
        <div class="plates" id="speciesGrid"></div>
      </section>`;
  }
  function renderSpeciesGrid() {
    const q = speciesState.q.trim().toLowerCase();
    const list = SPECIES.filter(s => (speciesState.region === 'All' || s.region === speciesState.region)
      && (!q || `${s.name} ${s.latin} ${s.family} ${s.native} ${s.traits.join(' ')}`.toLowerCase().includes(q)));
    $('#speciesGrid').innerHTML = list.length ? list.map(plateCard).join('') : `<p class="empty">No species match "${esc(speciesState.q)}".</p>`;
    reveal();
  }

  function viewReviews() {
    return pageHead('Kind words', 'Reviews &amp; <em>comments</em>', "Ordered from me, or just stopping by to admire the flowers? Leave a review or a comment. I read every single one.") + `
      <section class="wrap reviews-layout">
        <aside class="review-side">
          <div class="summary-card" data-review-summary data-reveal></div>
          <div class="form-card" data-reveal><h3>Leave a review</h3>${reviewForm(null)}
            <p class="fine" id="localNote" hidden>Preview mode: reviews are saved in this browser only. Run <code>npm start</code> to share them with every visitor.</p></div>
        </aside>
        <div>
          <div class="list-head"><h3>All reviews</h3>
            <select id="reviewFilter" aria-label="Filter reviews"><option value="all">Everything</option><option value="general">About the shop</option>
              ${PRODUCTS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
          <div class="review-list" data-review-list="all"></div>
        </div>
      </section>`;
  }

  function viewContact() {
    return pageHead('Say hello', "Let's talk <em>flowers</em>", "Questions about an order, a custom bouquet for someone special, or flowers for a big day. Write to me and I'll get back to you.") + `
      <section class="wrap contact-grid">
        <div class="contact-side" data-reveal>
          <div class="mail-card">
            <div class="mail-media media" data-label="">${photo('shop/stargazer-lilies', '')}</div>
            <p class="eyebrow light">Email me directly</p>
            <a class="mail" href="mailto:${SITE.email}">${SITE.email}</a>
            <button class="btn btn-light" data-action="copy-email">Copy address</button>
          </div>
          <ul class="contact-points">
            <li><span>01</span><div><strong>Orders</strong><p>Questions about something in your basket or an order you've sent.</p></div></li>
            <li><span>02</span><div><strong>Custom bouquets</strong><p>Birthdays, anniversaries, apologies. Tell me the story and the colours.</p></div></li>
            <li><span>03</span><div><strong>Events</strong><p>Weddings, parties and table flowers. The earlier you write, the better.</p></div></li>
          </ul>
        </div>
        <form class="form-card contact-form stack" id="contactForm" data-reveal>
          <h3>Send a message</h3>
          <div class="row2">
            <label class="field">Your name<input name="name" required maxlength="80" autocomplete="name"></label>
            <label class="field">Your email<input name="email" type="email" required maxlength="120" autocomplete="email"></label>
          </div>
          <label class="field">What's it about?
            <select name="topic"><option>A question about an order</option><option>A custom bouquet</option><option>Flowers for an event</option><option>Something else</option></select></label>
          <label class="field">Message<textarea name="message" required rows="6" maxlength="3000" placeholder="Tell me everything…"></textarea></label>
          <button type="submit" class="btn btn-primary">Send message
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"/></svg></button>
          <p class="fine">This opens your email app with your message ready to send to ${SITE.email}.</p>
        </form>
      </section>`;
  }

  function viewCredits() {
    const names = Object.fromEntries([...PRODUCTS.map(p => ['shop/' + p.id, p.name]), ...SPECIES.map(s => ['species/' + s.id, s.name])]);
    const rows = Object.entries(PHOTOS).map(([key, c]) => `<tr>
      <td>${esc(names[key] || key)}</td><td>${esc(c.author)}</td>
      <td>${c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)}</td>
      <td><a href="${esc(c.source)}" target="_blank" rel="noopener">Original</a></td></tr>`).join('');
    return pageHead('With thanks', 'Photo <em>credits</em>', 'The flower photographs on this site are shared under open licences by the photographers below.') + `
      <section class="wrap credits-wrap" data-reveal>
        ${rows ? `<table class="credits"><thead><tr><th>Flower</th><th>Photographer</th><th>Licence</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table>`
          : '<p class="empty">No photos have been added yet.</p>'}
      </section>`;
  }

  // ---------- Router ----------
  const views = { '': viewHome, shop: viewShop, species: viewSpecies, reviews: viewReviews, contact: viewContact, credits: viewCredits };
  const titles = { '': 'Flowers, bouquets & rare blooms', shop: 'Shop', species: 'Rare species', reviews: 'Reviews', contact: 'Contact', credits: 'Photo credits' };
  const after = {
    shop() {
      $('#shopSort').value = shopState.sort;
      $('#shopSearch').addEventListener('input', e => { shopState.q = e.target.value; renderShopGrid(); });
      $('#shopSort').addEventListener('change', e => { shopState.sort = e.target.value; renderShopGrid(); });
      renderShopGrid();
    },
    species() {
      $('#speciesSearch').addEventListener('input', e => { speciesState.q = e.target.value; renderSpeciesGrid(); });
      renderSpeciesGrid();
    },
    reviews() { $('#reviewFilter').addEventListener('change', renderReviewBits); },
  };

  function route() {
    const key = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
    const view = views[key] ? key : '';
    closeAll();
    app.innerHTML = views[view]();
    document.title = `${titles[view]} · ${SITE.brand}`;
    $$('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === view));
    document.body.classList.remove('menu-open');
    $('#menuBtn').setAttribute('aria-expanded', 'false');
    app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    window.scrollTo({ top: 0, behavior: 'instant' });
    after[view]?.();
    renderReviewBits();
    splitWords();
    heroShow();
    whenReady(countUp);
    parallaxEls = $$('[data-parallax]');
    scrollFx();
    reveal();
  }

  // ---------- Motion ----------
  // The intro curtain covers the first paint once per tab session; hero animations wait on body.ready.
  const readyQueue = [];
  const whenReady = fn => document.body.classList.contains('ready') ? fn() : readyQueue.push(fn);
  function boot() {
    const intro = $('#intro');
    const seen = sessionStorage.getItem('bb-intro');
    if (reduceMotion || seen) intro.remove();
    else sessionStorage.setItem('bb-intro', '1');
    setTimeout(() => {
      document.body.classList.add('ready');
      readyQueue.splice(0).forEach(fn => fn());
      if (intro.isConnected) setTimeout(() => intro.remove(), 1200);
    }, reduceMotion || seen ? 0 : 1050);
  }

  // Wraps each word of .split headings in a mask so it can slide up into view.
  function splitWords() {
    let i = 0;
    const walk = node => [...node.childNodes].forEach(n => {
      if (n.nodeType === Node.ELEMENT_NODE) return walk(n);
      if (n.nodeType !== Node.TEXT_NODE || !n.textContent.trim()) return;
      const frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(part => {
        if (!part) return;
        if (!part.trim()) return frag.append(' ');
        const w = document.createElement('span');
        const inner = document.createElement('span');
        w.className = 'w';
        inner.textContent = part;
        inner.style.setProperty('--i', i++);
        w.append(inner);
        frag.append(w);
      });
      n.replaceWith(frag);
    });
    $$('.split', app).forEach(walk);
  }

  function countUp() {
    $$('[data-count]', app).forEach(el => {
      const end = Number(el.dataset.count);
      if (reduceMotion) return;
      const t0 = performance.now();
      const tick = t => {
        const k = Math.min(1, (t - t0) / 1600);
        el.textContent = Math.round(end * (1 - Math.pow(1 - k, 4)));
        if (k < 1 && el.isConnected) requestAnimationFrame(tick);
      };
      el.textContent = '0';
      setTimeout(() => requestAnimationFrame(tick), 700);
    });
  }

  let heroTimer;
  const SLIDE_MS = 5500;
  function heroShow() {
    clearInterval(heroTimer);
    const frame = $('#heroFrame');
    if (!frame) return;
    const slides = $$('.slide', frame);
    const bar = $('#hcBar');
    const name = $('#hcName');
    frame.style.setProperty('--slide-ms', `${SLIDE_MS}ms`);
    let n = 0;
    const restartBar = () => { bar.classList.remove('run'); void bar.offsetWidth; bar.classList.add('run'); };
    whenReady(restartBar);
    if (reduceMotion || slides.length < 2) return;
    heroTimer = setInterval(() => {
      if (!frame.isConnected) return clearInterval(heroTimer);
      if (document.hidden) return;
      slides.forEach(s => s.classList.remove('was'));
      slides[n].classList.replace('on', 'was');
      slides[n].tabIndex = -1;
      n = (n + 1) % slides.length;
      slides[n].classList.add('on');
      slides[n].tabIndex = 0;
      $('#hcNo').textContent = String(n + 1).padStart(2, '0');
      name.classList.add('swap');
      setTimeout(() => { name.textContent = byId[slides[n].dataset.id].name; name.classList.remove('swap'); }, 450);
      restartBar();
    }, SLIDE_MS);
  }

  // Parallax and the hide-on-scroll header share one rAF-throttled scroll handler.
  let parallaxEls = [];
  let lastY = 0;
  let ticking = false;
  const header = $('#header');
  function scrollFx() {
    ticking = false;
    const y = window.scrollY;
    header.classList.toggle('scrolled', y > 8);
    const busy = document.body.matches('.menu-open, .drawer-open, .modal-open');
    if (y > 160 && y > lastY + 4 && !busy) header.classList.add('hide');
    else if (y < lastY - 4 || y <= 160) header.classList.remove('hide');
    lastY = y;
    if (reduceMotion) return;
    const vh = window.innerHeight;
    parallaxEls.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      const p = (r.top + r.height / 2 - vh / 2) / vh;
      el.style.setProperty('--py', `${(p * Number(el.dataset.parallax)).toFixed(1)}px`);
    });
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(scrollFx); } }, { passive: true });

  // Trailing cursor ring that grows into a label over photos, plus magnetic buttons.
  if (finePointer && !reduceMotion) {
    const cur = $('#cursor');
    const label = $('.cursor-label', cur);
    let x = -100, y = -100, cx = x, cy = y, running = false, mag = null;
    const loop = () => {
      cx += (x - cx) * 0.2;
      cy += (y - cy) * 0.2;
      cur.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      running = Math.abs(x - cx) + Math.abs(y - cy) > 0.3;
      if (running) requestAnimationFrame(loop);
    };
    document.addEventListener('mousemove', e => {
      x = e.clientX; y = e.clientY;
      cur.classList.add('on');
      if (!running) { running = true; requestAnimationFrame(loop); }
      const m = e.target.closest('[data-magnetic]');
      if (mag && mag !== m) mag.style.transform = '';
      mag = m;
      if (m) {
        const r = m.getBoundingClientRect();
        m.style.transform = `translate(${((x - r.left - r.width / 2) * 0.22).toFixed(1)}px, ${((y - r.top - r.height / 2) * 0.35).toFixed(1)}px)`;
      }
    }, { passive: true });
    document.addEventListener('mouseover', e => {
      const big = e.target.closest('[data-cursor]');
      cur.classList.toggle('big', !!big);
      cur.classList.toggle('tiny', !big && !!e.target.closest('a, button, input, select, textarea, label'));
      if (big) label.textContent = big.dataset.cursor;
    });
    document.documentElement.addEventListener('mouseleave', () => cur.classList.remove('on'));
  }

  // ---------- Scroll reveal ----------
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' })
    : null;
  function reveal() {
    $$('[data-reveal]:not(.in)').forEach((el, i) => {
      el.style.setProperty('--d', `${(i % 4) * 0.08}s`);
      if (io) io.observe(el); else el.classList.add('in');
    });
  }

  // ---------- Events ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const id = t.dataset.id;
    switch (t.dataset.action) {
      case 'open-product': openProduct(id); break;
      case 'add': addToCart(id); break;
      case 'add-qty': addToCart(id, Math.max(1, parseInt($('#pdQty input').value, 10) || 1)); closeAll(); break;
      case 'q-inc': case 'q-dec': {
        const input = $('#pdQty input');
        const v = (parseInt(input.value, 10) || 1) + (t.dataset.action === 'q-inc' ? 1 : -1);
        input.value = Math.min(99, Math.max(1, v));
        break;
      }
      case 'open-cart': openCart(); break;
      case 'close-all': closeAll(); break;
      case 'cart-inc': cart[id] = Math.min(99, (cart[id] || 0) + 1); saveCart(); break;
      case 'cart-dec': cart[id] = (cart[id] || 1) - 1; if (cart[id] <= 0) delete cart[id]; saveCart(); break;
      case 'cart-remove': delete cart[id]; saveCart(); break;
      case 'cart-clear': cart = {}; saveCart(); break;
      case 'cat':
        shopState.cat = t.dataset.cat;
        $$('[data-action="cat"]').forEach(c => c.classList.toggle('on', c === t));
        renderShopGrid();
        break;
      case 'region':
        speciesState.region = t.dataset.region;
        $$('[data-action="region"]').forEach(c => c.classList.toggle('on', c === t));
        renderSpeciesGrid();
        break;
      case 'clear-rating': $$('input[name="rating"]', t.closest('form')).forEach(r => { r.checked = false; }); break;
      case 'copy-email':
        (navigator.clipboard ? navigator.clipboard.writeText(SITE.email) : Promise.reject())
          .then(() => toast('Email address copied'), () => toast(SITE.email));
        break;
    }
  });

  const mailto = (subject, body) => `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  document.addEventListener('submit', async e => {
    const form = e.target;
    e.preventDefault();
    const fd = new FormData(form);
    const val = k => String(fd.get(k) || '').trim();

    if (form.matches('[data-review-form]')) {
      const review = { name: val('name'), text: val('text'), rating: fd.get('rating') ? Number(fd.get('rating')) : null, flowerId: val('flowerId') || null, website: val('website') };
      if (!review.name) return toast('Please add your name.');
      if (review.text.length < 3) return toast('Please write a few words.');
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        await Reviews.add(review);
        form.reset();
        toast('Thank you! Your words are now on the page.');
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    if (!form.reportValidity()) return;

    if (form.id === 'contactForm') {
      const body = `${val('message')}\n\n${val('name')}\n${val('email')}`;
      window.location.href = mailto(`${val('topic')} · from ${val('name')}`, body);
      toast('Opening your email app. Just press send!');
      return;
    }

    if (form.id === 'checkoutForm') {
      const entries = Object.entries(cart).filter(([id]) => byId[id]);
      const total = entries.reduce((s, [id, q]) => s + byId[id].price * q, 0);
      const lines = entries.map(([id, q]) => `- ${byId[id].name} (${byId[id].unit}) x ${q} = ${money(byId[id].price * q)}`);
      const body = [
        'Hello! I would like to order:', '', ...lines, '', `Subtotal: ${money(total)}`, '',
        `Name: ${val('name')}`, `Phone: ${val('phone')}`, `Email: ${val('email') || '-'}`,
        `Deliver to: ${val('address')}`, `Preferred date: ${val('date') || 'Flexible'}`, `Card message: ${val('note') || '-'}`,
      ].join('\n');
      window.location.href = mailto(`Order request from ${val('name')}`, body);
      toast('Opening your email app with your order. Just press send!');
    }
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeAll(); });
  $('#menuBtn').addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  });
  window.addEventListener('hashchange', route);

  // ---------- Boot ----------
  boot();
  $$('[data-email]').forEach(a => { a.href = `mailto:${SITE.email}`; a.textContent = SITE.email; });
  $('#year').textContent = new Date().getFullYear();
  renderCart();
  route();
  Reviews.load();
})();
