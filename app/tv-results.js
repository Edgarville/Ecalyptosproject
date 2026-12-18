/* Résultats publics uniquement : aucun accès au tirage final masqué. */
(function () {
  'use strict';
  const root = document.getElementById('tv-results');
  if (!root) return;
  const portraits = [
    {id:'psd', short:'PSDE', zoom:1.75, position:'50% 0%'},
    {id:'pciv', short:'UC–PC', zoom:2.05, position:'50% 0%'},
    {id:'dci', short:'DCI', zoom:1, position:'54% 50%'},
    {id:'ap', short:'AP', zoom:1.8, position:'50% 0%'},
    {id:'cdu', short:'CDU', zoom:2.3, position:'50% 0%'},
    {id:'lnr', short:'LNR', zoom:1.5, position:'50% 0%'},
    {id:'pcn', short:'PCN', zoom:1.55, position:'50% 0%'}
  ];
  const number = new Intl.NumberFormat('fr-FR');
  const percent = new Intl.NumberFormat('fr-FR', {minimumFractionDigits:2,maximumFractionDigits:2});
  let collapsed = false;
  function node(tag, className, parent, text) {
    const element = document.createElement(tag);
    if (className) element.setAttribute('class', className);
    if (text !== undefined) element.textContent = text;
    if (parent) parent.append(element);
    return element;
  }
  function text(element, value) { if (element.textContent !== value) element.textContent = value; }
  const heading = node('div', 'tv-heading', root);
  const kicker = node('div', 'tv-kicker', heading);
  node('span', 'tv-signal', kicker).setAttribute('aria-hidden', 'true');
  const state = node('span', '', kicker, 'EN DIRECT');
  node('strong', 'tv-title', heading, 'LA DIÈTE');
  const progress = node('span', 'tv-progress', heading, '0,00 % dépouillés');
  const total = node('span', 'tv-total', heading, '0 / 397 sièges');
  const tray = node('div', 'tv-leaders', root);
  tray.setAttribute('id', 'tv-leaders');
  tray.setAttribute('role', 'list');
  const cards = portraits.map(portrait => {
    const card = node('div', 'tv-leader', tray);
    card.setAttribute('data-tv-party', portrait.id);
    card.setAttribute('role', 'listitem');
    const frame = node('div', 'tv-photo-frame', card);
    node('span', 'tv-photo-fallback', frame, portrait.short).setAttribute('aria-hidden', 'true');
    const image = node('img', 'tv-photo', frame);
    image.setAttribute('alt', '');
    image.setAttribute('width', '64'); image.setAttribute('height', '82');
    image.setAttribute('decoding', 'async');
    image.style.objectPosition = portrait.position;
    image.style.transform = 'scale(' + portrait.zoom + ')';
    image.addEventListener('error', () => { frame.classList.add('tv-photo-unavailable'); });
    image.addEventListener('load', () => { frame.classList.remove('tv-photo-unavailable'); });
    const stripe = node('i', 'tv-party-stripe', frame);
    stripe.setAttribute('aria-hidden', 'true');
    const copy = node('div', 'tv-leader-copy', card);
    node('strong', 'tv-party-name', copy, portrait.short);
    const count = node('strong', 'tv-seat-count', copy, '0');
    node('span', 'tv-seat-label', copy, 'SIÈGES');
    const track = node('div', 'tv-bar-track', copy);
    track.setAttribute('aria-hidden', 'true');
    const fill = node('i', 'tv-bar-fill', track);
    node('i', 'tv-majority-tick', track);
    return {portrait, card, frame, image, stripe, count, fill, currentSeats:0};
  });
  const orderedCards = cards.slice();
  const other = node('div', 'tv-other', root);
  node('span', '', other, 'AUTRES');
  const otherCount = node('strong', '', other, '0');
  node('span', 'tv-other-label', other, 'sièges');
  const majority = node('span', 'tv-majority-label', other, 'Majorité · 199');
  const toggle = node('button', 'tv-toggle', root, '⌄');
  toggle.setAttribute('type', 'button');
  toggle.setAttribute('aria-controls', 'tv-leaders');
  function setCollapsed(value) {
    collapsed = Boolean(value);
    root.setAttribute('data-collapsed', String(collapsed));
    document.body.classList.toggle('tv-results-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Déployer le bandeau des résultats' : 'Réduire le bandeau des résultats');
    toggle.setAttribute('title', collapsed ? 'Déployer le bandeau' : 'Réduire le bandeau');
    text(toggle, collapsed ? '⌃' : '⌄');
  }
  toggle.addEventListener('click', () => setCollapsed(!collapsed));
  setCollapsed(false);
  function update({result, parties = [], progressive = false, paused = false, capacity = 397} = {}) {
    const visible = Boolean(progressive && result);
    root.hidden = !visible;
    document.body.classList.toggle('tv-results-visible', visible);
    if (!visible) return;
    const partyIds = result.party_ids || parties.map(party => party.id);
    const seats = result.seats?.total || [];
    const byId = new Map(parties.map(party => [party.id, party]));
    const assigned = seats.reduce((sum, value) => sum + value, 0);
    const complete = !result.reporting || result.reporting.complete;
    const counted = complete ? 100 : Math.min(99.99, result.reporting.counted_percent || 0);
    text(state, complete ? 'RÉSULTAT DÉFINITIF' : paused ? 'EN PAUSE · PROVISOIRE' : 'EN DIRECT · PROVISOIRE');
    root.setAttribute('data-state', complete ? 'complete' : paused ? 'paused' : 'live');
    text(progress, percent.format(counted) + ' % dépouillés');
    text(total, number.format(assigned) + ' / ' + number.format(capacity) + ' sièges');
    text(majority, 'Majorité · ' + number.format(Math.floor(capacity / 2) + 1));
    let featured = 0;
    for (const card of cards) {
      const {portrait, image, stripe, fill} = card;
      const party = byId.get(portrait.id);
      const index = partyIds.indexOf(portrait.id);
      card.card.hidden = !party || index < 0;
      card.currentSeats = card.card.hidden ? -1 : (seats[index] || 0);
      if (card.card.hidden) continue;
      const count = seats[index] || 0;
      featured += count;
      const color = party.color;
      stripe.style.backgroundColor = color;
      fill.style.backgroundColor = color;
      fill.style.transform = 'scaleX(' + Math.min(1, count / capacity) + ')';
      text(card.count, number.format(count));
      card.card.setAttribute('aria-label', party.name + ' : ' + number.format(count) + ' sièges' + (complete ? ' définitifs' : ' provisoires'));
      card.card.setAttribute('title', party.name + ' · ' + number.format(count) + ' sièges');
      if (!image.getAttribute('src')) image.setAttribute('src', 'app/images/leaders/' + portrait.id + '.png');
    }
    // Tri stable : les ex aequo conservent leur ordre précédent.
    orderedCards.sort((a,b) => b.currentSeats - a.currentSeats);
    orderedCards.forEach((card,index) => {
      if (tray.children[index] !== card.card) tray.insertBefore(card.card, tray.children[index] || null);
    });
    text(otherCount, number.format(assigned - featured));
  }
  window.EdgarvilleTvResults = Object.freeze({update, setCollapsed});
})();
