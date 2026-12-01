/**
 * Libo Essentials public shop switch.
 *
 * false = /shop, /shop/:slug, /shop/bag, /shop/orders and /shop-terms redirect
 * to the home page; /admin/shop works as normal so products, mockups and
 * stock can be prepared before launch (Noah, 1 Dec 2026: launch mid January
 * 2027 once suppliers confirm). Flip to true in a PR to open the shop.
 */
export const SHOP_PUBLIC = false;
