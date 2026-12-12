# Bloom & Bough

Flower shop site: shop with basket, rare-species cabinet, reviews and a contact page.
No build step and no dependencies.

## Run

    npm start            # http://localhost:3000  (PORT=8080 npm start to change)

`server.js` serves `public/` and stores reviews in `data/reviews.json`, so every
visitor sees the same reviews. Needs Node 18+.

Opening `public/index.html` directly, or hosting `public/` on a static host
(Netlify, GitHub Pages), also works, but then reviews are saved only in each
visitor's own browser.

## Edit

- Prices, flowers, species, shop email, currency: `public/js/data.js`
- Shop name: `SITE.brand` in `data.js`, plus the header/footer/title in `public/index.html`
- Colours and fonts: the `:root` block at the top of `public/css/style.css`

## How orders and messages work

The basket's "Send order request" and the contact form open the visitor's email
app with everything pre-filled, addressed to the shop email. Nothing is charged
online; you confirm delivery and payment by replying.
