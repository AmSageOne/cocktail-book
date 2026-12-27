'use strict';
const $ = id => document.getElementById(id);
const maxVideoSeconds = 120;
const barLocations = ['San Francisco', 'Tahoe', 'Sun Valley', 'DC'];
const kinds = ['inventory', 'recipe', 'substitution', 'favorite', 'rating', 'vintage'];
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
function empty() { return Object.fromEntries(kinds.map(kind => [kind, {}])); }
function entries(value) { return Object.entries(value ?? {}).filter(([, item]) => item !== false); }
function key(value) { return value.trim().normalize('NFC').toLowerCase(); }
function own(object, prop) { return object && Object.hasOwn(object, prop) ? object[prop] : undefined; }

const starter = empty();
for (const item of defaults) starter.inventory[key(item)] = item;
const legacy = empty();
for (const item of load('barOwned', defaults)) legacy.inventory[key(item)] = item;
for (const item of load('barFav', [])) legacy.favorite[item] = true;
let guest = load('tahoe-guest-v2', legacy);
let session = load('tahoe-session-v2', null);
let cloud = session ? load('tahoe-cloud-' + session.user.id, { bars: [], data: {}, pending: {}, active: '' }) : null;
let mode = 'all';
let removal = null;
let shoppingLists = load('tahoe-shopping-v1', {});
let surpriseId = '';
let vintageOnly = false;
let busy = false;
let authBusy = false;
let recipeEdit = '';
let refresh;
let localError = false;
const origin = new URL('./', location.href).href;

const lillet = [
  ['Classic White Negroni with Lillet', 'Gin', 'Bitter', '1.5 oz gin;0.75 oz Suze;0.75 oz Lillet Blanc', 'Stir', 'Lemon peel'],
  ['Vesper', 'Gin', 'Dry', '1.5 oz gin;0.5 oz vodka;0.25 oz Lillet Blanc', 'Shake up', 'Lemon twist'],
  ['Lillet & Tonic', 'Aperitif', 'Refreshing', '2 oz Lillet Blanc;3 oz tonic water', 'Build', 'Lemon wheel'],
  ['Lillet Martini', 'Gin', 'Dry', '2 oz gin;0.75 oz Lillet Blanc;1 dash orange bitters', 'Stir up', 'Lemon twist']
];
const methods = {
  'Stir': 'Stir with ice and strain over fresh ice into a rocks glass.',
  'Stir up': 'Stir with ice and strain into a chilled coupe or martini glass.',
  'Shake': 'Shake with ice and strain over fresh ice into a rocks glass.',
  'Shake up': 'Shake with ice and strain into a chilled coupe.',
  'Build': 'Build over ice and stir gently. Add sparkling ingredients last.',
  'Fizz': 'Shake the still ingredients with ice, strain into a glass and top with the sparkling ingredient.',
  'Float': 'Shake everything except wine with ice, strain over fresh ice and float the wine.',
  'Hot': 'Combine in a heatproof glass. Float lightly whipped cream if the recipe calls for it.'
};

$('bar-tools').innerHTML = `
<div id="cloud" hidden>
  <form id="choose">
    <label for="bars">Active bar</label>
    <select id="bars"></select>
    <button type="button" id="sync">Sync now</button>
  </form>
  <div id="cloud-status"></div>
  <details id="account"><summary>Account</summary>
    <button type="button" class="account-home">← Back to Cocktails</button>
    <p id="account-email" class="account-email"></p>
    <button id="import-local">Copy this device’s inventory, favorites and ratings to bar</button>
    <button id="signout">Sign out</button>
  </details>
</div>
<details id="video-inventory">
  <summary>Scan bottles</summary>
  <p>Take a photo, choose up to 6 photos, or choose a video up to ${maxVideoSeconds} seconds. Keep labels close and well lit.</p>
  <div id="inventory-scan-actions" class="controls">
    <button type="button" data-inventory-file="take-bar-photo">Take photo</button>
    <button type="button" data-inventory-file="bar-photos">Scan photos</button>
    <button type="button" data-inventory-file="bar-video">Scan video</button>
    <button type="button" data-inventory-file="empty-bottle-photo">Scan empty bottle</button>
  </div>
  <input id="take-bar-photo" type="file" accept="image/*" capture="environment" hidden>
  <input id="bar-photos" type="file" accept="image/*" multiple hidden>
  <input id="bar-video" type="file" accept="video/*" hidden>
  <input id="empty-bottle-photo" type="file" accept="image/*" capture="environment" hidden>
  <p>Photos and videos stay on this device. Review the names before adding bottles.</p>
  <p id="video-status" role="status"></p>
  <form id="video-review" hidden>
    <label for="video-bottles">Review bottle names, one per line</label>
    <textarea id="video-bottles" rows="5" maxlength="4840"></textarea>
    <div id="scan-vintage"></div>
    <button id="submit-bottles">Submit bottles</button>
    <button id="cancel-scan" type="button">Cancel</button>
  </form>
  <button type="button" id="load-suggestions" hidden>Refresh pending suggestions</button>
  <div id="video-suggestions"></div>
</details>
<details id="shopping-panel"><summary>Shopping list <span id="shopping-count"></span></summary>
  <p>Saved on this device for the selected bar.</p>
  <p id="shopping-empty">Replacement suggestions appear here when you mark bottles out of stock.</p>
  <ul id="shopping-items"></ul>
  <div class="controls">
    <button type="button" id="share-shopping">Share list</button>
    <button type="button" id="download-shopping">Download list</button>
  </div>
  <form id="find-shopping">
    <label for="shopping-zip">Shopping ZIP code</label>
    <input id="shopping-zip" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required>
    <button id="find-bottles">Find retailers with ChatGPT</button>
  </form>
  <p id="shopping-status" role="status"></p>
</details>
<details open><summary>Bar inventory</summary>
  <div class="controls">
    <button type="button" id="share-inventory">Share inventory</button>
    <button type="button" id="download-inventory">Download inventory</button>
  </div>
  <p id="inventory-export-status" role="status" hidden></p>
  <p id="removal-status" role="status" hidden></p>
  <div id="removal-actions" class="controls" hidden>
    <button type="button" id="review-shopping">Review shopping list</button>
    <button type="button" id="undo-removal">Undo removal</button>
  </div>
  <label for="stocked-only"><input id="stocked-only" type="checkbox"> In stock only</label>
  <p>Check ingredients you have. Uncheck a bottle to remove it from the current inventory.</p>
  <form id="ingredient"><input name="item" maxlength="120" aria-label="Ingredient name" placeholder="Ingredient, e.g. Lillet Blanc" required><button>Add ingredient</button></form>
  <p>Mark a stocked amaro, vermouth, bitters, or other modifier as vintage to find drinks that can use it.</p>
  <input id="inventory-search" type="search" placeholder="Find an ingredient" aria-label="Find an ingredient">
  <div id="inventory"></div>
</details>
<details id="recipe-panel"><summary>Custom cocktails</summary>
  <form id="recipe">
    <input name="title" maxlength="120" placeholder="Cocktail name" aria-label="Cocktail name" required>
    <input name="spirit" maxlength="60" placeholder="Base spirit" aria-label="Base spirit" required>
    <input name="flavor" maxlength="60" placeholder="Flavor" aria-label="Flavor" required>
    <textarea name="ingredients" maxlength="2000" placeholder="One ingredient per line, e.g. 1 oz Lillet Blanc" aria-label="Ingredients" required></textarea>
    <select name="method" id="method" aria-label="Method"></select>
    <input name="garnish" maxlength="120" placeholder="Garnish (optional)" aria-label="Garnish">
    <button id="save-recipe">Add cocktail</button><button id="cancel-recipe" type="button" hidden>Cancel</button>
  </form>
</details>
<details><summary>Ingredient substitutions</summary>
  <p>Add a replacement for a missing ingredient. Recipes show the replacement when you have it in the selected bar.</p>
  <form id="substitution">
    <input name="from" maxlength="120" placeholder="Missing ingredient" aria-label="Missing ingredient" required>
    <input name="to" maxlength="120" placeholder="Use instead" aria-label="Replacement" required>
    <button>Save substitution</button>
  </form>
  <div id="substitutions"></div>
</details>
<details><summary>Backup & restore</summary>
  <p>Download a JSON backup of the selected bar, your favorites and your ratings. Restoring merges entries into the selected bar.</p>
  <button id="export">Download backup</button>
  <form id="restore"><input type="file" name="backup" accept=".json,application/json" aria-label="Backup file" required><button>Restore backup</button></form>
</details>`;
$('account-area').insertAdjacentHTML('afterbegin', `
<details id="signin-panel">
  <summary>Sign in to sync and use shared bars</summary>
  <button type="button" class="account-home">← Back to Cocktails</button>
  <form id="auth">
    <input name="email" type="email" aria-label="Email" placeholder="Email" autocomplete="email" required>
    <input name="password" type="password" aria-label="Password" placeholder="Password" autocomplete="current-password" minlength="6" required>
    <button value="signin">Sign in</button><button value="signup">Create account</button>
  </form>
</details>
<p id="notice" role="status" hidden></p>
`);
$('account-area').append($('account'));
$('bar-context').append($('cloud'));

function accountPanel() { return $(session ? 'account' : 'signin-panel'); }
function setAccountOpen(open) {
  accountPanel().open = open;
  $('account-toggle').setAttribute('aria-expanded', String(open));
}
$('account-toggle').onclick = () => setAccountOpen(!accountPanel().open);
for (const id of ['account', 'signin-panel']) {
  $(id).ontoggle = () => {
    if ($(id) === accountPanel()) {
      $('account-toggle').setAttribute('aria-expanded', String($(id).open));
    }
  };
}
function showBar(open) {
  setAccountOpen(false);
  $('bar-tools').hidden = !open;
  $('cocktails-view').hidden = open;
  for (const [id, selected] of [['show-cocktails', !open], ['show-bar', open]]) {
    $(id).classList.toggle('active', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
}
$('show-bar').onclick = () => showBar(true);
$('show-cocktails').onclick = () => showBar(false);
for (const link of document.querySelectorAll('.account-home')) {
  link.onclick = () => {
    showBar(false);
    $('show-cocktails').focus();
  };
}

for (const method of Object.keys(methods)) $('method').add(new Option(method, method));
const notice = message => {
  const status = $('notice');
  if (status.textContent !== message) status.textContent = message;
  status.hidden = !message;
};
const active = () => cloud?.bars.find(bar => bar.id === cloud.active);
const data = () => session ? cloud.data[cloud.active] ?? empty() : guest;
const editable = () => !session || ['owner', 'editor'].includes(active()?.role);
const canFavorite = () => !session || Boolean(active());
function saveCloud() { save('tahoe-cloud-' + session.user.id, cloud); }

function make(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function button(label, action, disabled = false) {
  const node = make('button', label);
  node.type = 'button';
  node.disabled = disabled;
  node.onclick = action;
  return node;
}
function ingredientName(line) {
  return line.replace(/^[\d.]+(?:\/\d+)?\s+(?:oz|ml|tsp|tbsp|dashes|dash|leaves|drops?)\s+/i, '')
    .replace(/^\d+\s+/, '').trim();
}
function catalog() {
  return [...recipes, ...lillet].map(recipe => [recipe[0], recipe])
    .concat(entries(data().recipe).filter(([, recipe]) => validRecipe(recipe)));
}
function ingredients(recipe) { return recipe[3].split(';').map(line => line.trim()).filter(Boolean); }
function vintageStocked(id) {
  return Boolean(own(data().inventory, id)) && own(data().vintage, id) === true;
}
function availability(line) {
  const name = ingredientName(line);
  const id = key(name);
  const inventory = data().inventory;
  const replacement = own(data().substitution, id);
  const stocked = typeof replacement === 'string' && own(inventory, key(replacement));
  if (own(inventory, id) && (!vintageOnly || vintageStocked(id) || !stocked || !vintageStocked(key(replacement)))) {
    return { name, ready: true, vintage: vintageStocked(id) };
  }
  return { name, ready: Boolean(stocked), replacement: stocked || '', vintage: Boolean(stocked) && vintageStocked(key(replacement)) };
}
const shoppingContext = () => session ? active() && 'bar:' + active().id : 'guest';
const shoppingList = () => shoppingLists[shoppingContext()] ?? [];
const selectedShopping = () => shoppingList().filter(item => item.selected);
const shoppingStatus = message => { $('shopping-status').textContent = message; };

function saveShopping(list) {
  const context = shoppingContext();
  if (!context) return false;
  const updated = { ...shoppingLists, [context]: list };
  try {
    save('tahoe-shopping-v1', updated);
  } catch {
    shoppingStatus('Could not save the shopping list on this device.');
    return false;
  }
  shoppingLists = updated;
  return true;
}

function removeStock(ids) {
  if (!editable() || !shoppingContext()) return false;
  const list = shoppingList();
  const items = ids.map(id => ({ id, label: own(data().inventory, id), vintage: vintageStocked(id) }))
    .filter(item => typeof item.label === 'string');
  if (!items.length) return false;
  const added = items.filter(item => !list.some(existing => existing.id === item.id));
  if (added.length && !saveShopping([...list, ...added.map(({ id, label }) => ({ id, label, selected: true, note: '' }))])) return false;
  removal = { context: shoppingContext(), items, added: added.map(item => item.id) };
  mutate(items.flatMap(({ id, vintage }) => [
    { kind: 'inventory', item: id, value: false },
    ...(vintage ? [{ kind: 'vintage', item: id, value: false }] : [])
  ]));
  return true;
}

function updateShoppingControls() {
  const count = selectedShopping().length;
  $('shopping-count').textContent = count ? '(' + count + ')' : '';
  for (const id of ['share-shopping', 'download-shopping', 'find-bottles']) $(id).disabled = !count;
}

function renderShopping(force = false) {
  if (removal?.context !== shoppingContext()) removal = null;
  const list = shoppingList();
  const message = removal && editable();
  $('removal-status').hidden = !message;
  $('removal-actions').hidden = !message;
  $('removal-status').textContent = message
    ? removal.items.map(item => item.label).join(', ') + ' marked out of stock. Check your shopping list for replacements.'
    : '';
  $('shopping-empty').hidden = Boolean(list.length);
  const fragment = document.createDocumentFragment();
  for (const item of list) {
    const row = make('li');
    const label = make('label');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = item.selected;
    check.onchange = () => {
      const saved = saveShopping(shoppingList().map(entry => entry.id === item.id ? { ...entry, selected: check.checked } : entry));
      if (!saved) check.checked = !check.checked;
      updateShoppingControls();
    };
    label.append(check, document.createTextNode(' ' + item.label));
    const note = make('input');
    note.type = 'text';
    note.value = item.note;
    note.maxLength = 120;
    note.placeholder = 'Size, quantity or note';
    note.setAttribute('aria-label', 'Shopping note for ' + item.label);
    note.onchange = () => {
      const saved = saveShopping(shoppingList().map(entry => entry.id === item.id ? { ...entry, note: note.value.trim() } : entry));
      if (!saved) note.value = shoppingList().find(entry => entry.id === item.id)?.note ?? '';
    };
    row.append(label, note, button('Remove from list', () => {
      if (saveShopping(shoppingList().filter(entry => entry.id !== item.id))) renderShopping(true);
    }));
    fragment.append(row);
  }
  const items = $('shopping-items');
  if (force || !items.contains(document.activeElement)) items.replaceChildren(fragment);
  updateShoppingControls();
}

$('review-shopping').onclick = () => {
  $('shopping-panel').open = true;
  $('shopping-panel').querySelector('summary').focus();
};
$('undo-removal').onclick = () => {
  if (!removal || removal.context !== shoppingContext() || !editable()) return;
  const { items, added } = removal;
  if (!saveShopping(shoppingList().filter(item => !added.includes(item.id)))) return;
  removal = null;
  mutate(items.filter(({ id }) => !own(data().inventory, id)).flatMap(({ id, label, vintage }) => [
    { kind: 'inventory', item: id, value: label },
    ...(vintage ? [{ kind: 'vintage', item: id, value: true }] : [])
  ]));
  renderShopping();
};

const shoppingTitle = () => (active()?.name ?? 'My Bar') + ' shopping list';
const shoppingText = () => [shoppingTitle(), ...selectedShopping()
  .map(item => '- ' + item.label + (item.note ? ' — ' + item.note : ''))].join('\n');

async function shareText(title, text, status, copiedMessage, unavailableMessage) {
  try {
    if (navigator.share) await navigator.share({ title, text });
    else {
      await navigator.clipboard.writeText(text);
      status(copiedMessage);
    }
  } catch (error) {
    if (error.name !== 'AbortError') status(unavailableMessage);
  }
}
function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = make('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('share-shopping').onclick = () => {
  if (!selectedShopping().length) return;
  return shareText(shoppingTitle(), shoppingText(), shoppingStatus,
    'Shopping list copied. Paste it into a text or email.',
    'Sharing is unavailable here. Download the list to send it.');
};
$('download-shopping').onclick = () => {
  if (selectedShopping().length) downloadText('bar-shopping-list.txt', shoppingText());
};
$('find-shopping').onsubmit = event => {
  event.preventDefault();
  const zip = $('shopping-zip').value;
  if (!selectedShopping().length || !/^[0-9]{5}$/.test(zip)) return;
  const prompt = 'Research current retailer listings for the shopping list below near US ZIP ' + zip
    + '. For each bottle, verify the name and requested size, list the retailer, price and stock where available, '
    + 'say whether pickup or delivery is offered for this ZIP, and link to the retailer product page. '
    + 'Flag unverified availability and clearly identify substitutions. Do not place an order.\n\n' + shoppingText();
  window.open('https://chatgpt.com/?q=' + encodeURIComponent(prompt), '_blank', 'noopener,noreferrer');
};

function inventoryExport() {
  const bar = active();
  if (session && !bar) return null;
  const name = bar?.name ?? 'My Bar';
  const title = name + ' inventory';
  const stocked = entries(data().inventory)
    .filter(([, label]) => typeof label === 'string')
    .sort((a, b) => a[1].localeCompare(b[1]));
  const lines = stocked.map(([id, label]) => '- ' + label + (vintageStocked(id) ? ' (vintage)' : ''));
  const heading = stocked.length ? stocked.length + ' in stock' : 'Nothing in stock';
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'bar';
  return { title, filename: slug + '-inventory.txt', text: [title, heading, '', ...lines].join('\n').trimEnd() + '\n' };
}
function inventoryExportStatus(message) {
  const status = $('inventory-export-status');
  status.textContent = message;
  status.hidden = !message;
}
$('share-inventory').onclick = () => {
  const file = inventoryExport();
  if (!file) return;
  inventoryExportStatus('');
  return shareText(file.title, file.text, inventoryExportStatus,
    'Inventory copied. Paste it into Messages or email.',
    'Sharing is unavailable here. Download the inventory to send it.');
};
$('download-inventory').onclick = () => {
  const file = inventoryExport();
  if (file) downloadText(file.filename, file.text);
};

function renderInventory() {
  for (const id of ['share-inventory', 'download-inventory']) $(id).disabled = Boolean(session && !active());
  const items = new Map();
  for (const [, recipe] of catalog()) {
    for (const line of ingredients(recipe)) {
      const name = ingredientName(line);
      items.set(key(name), name);
    }
  }
  for (const [id, label] of entries(data().inventory)) {
    if (typeof label === 'string') items.set(id, label);
  }
  const filter = key($('inventory-search').value);
  $('inventory').replaceChildren();
  for (const [id, label] of [...items].sort((a, b) => a[1].localeCompare(b[1]))) {
    if (!id.includes(filter) || ($('stocked-only').checked && !own(data().inventory, id))) continue;
    const row = make('label');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = Boolean(own(data().inventory, id));
    check.disabled = !editable();
    check.onchange = () => {
      if (check.checked) mutate([{ kind: 'inventory', item: id, value: label }]);
      else if (!removeStock([id])) check.checked = true;
    };
    row.append(check, make('span', label));
    if (check.checked) {
      const vintage = vintageStocked(id);
      if (editable()) {
        const toggle = button(vintage ? 'Vintage ✓' : 'Mark vintage', event => {
          event.preventDefault();
          mutate([{ kind: 'vintage', item: id, value: !vintage }]);
        });
        toggle.setAttribute('aria-label', 'Vintage modifier: ' + label);
        toggle.setAttribute('aria-pressed', String(vintage));
        row.append(toggle);
      } else if (vintage) {
        row.append(make('small', 'Vintage'));
      }
    }
    if (check.checked && editable()) row.append(button('Rename', event => {
      event.preventDefault();
      const next = prompt('Ingredient name', label)?.trim();
      if (next && next.length <= 120) {
        const changes = [{ kind: 'inventory', item: key(next), value: next }];
        if (key(next) !== id) {
          changes.unshift({ kind: 'inventory', item: id, value: false });
          if (vintageStocked(id)) changes.push(
            { kind: 'vintage', item: id, value: false },
            { kind: 'vintage', item: key(next), value: true }
          );
        }
        mutate(changes);
      }
    }));
    $('inventory').append(row);
  }
}
function filtered() {
  const query = key($('q').value);
  return catalog().filter(([id, recipe]) =>
    key(recipe.join(' ')).includes(query)
    && (!$('spirit').value || recipe[1] === $('spirit').value)
    && (!$('flavor').value || recipe[2] === $('flavor').value)
    && (mode !== 'ready' || ingredients(recipe).every(line => availability(line).ready))
    && (mode !== 'fav' || own(data().favorite, id) === true)
    && (!vintageOnly || ingredients(recipe).some(line => availability(line).vintage)));
}
function ratingControl(id, title) {
  const group = make('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Your rating for ' + title);
  const status = make('span');
  status.setAttribute('aria-live', 'polite');
  const stars = [];
  let rating = own(data().rating, id);
  function display() {
    for (const [index, star] of stars.entries()) {
      const score = index + 1;
      star.textContent = score <= rating ? '★' : '☆';
      star.setAttribute('aria-pressed', String(rating === score));
    }
    status.textContent = rating ? ' ' + rating + ' / 5' : ' Unrated';
  }
  for (let score = 1; score <= 5; score++) {
    const star = button('☆', () => {
      rating = rating === score ? false : score;
      mutate([{ kind: 'rating', item: id, value: rating }], false);
      display();
    }, !canFavorite());
    star.setAttribute('aria-label', score + (score === 1 ? ' star' : ' stars') + ' out of 5');
    stars.push(star);
    group.append(star);
  }
  group.append(status);
  display();
  return group;
}
function renderCards() {
  const matches = filtered();
  const one = matches.find(([id]) => id === surpriseId);
  if (!one) surpriseId = '';
  const list = one ? [one] : matches;
  $('surprise-back').hidden = !one;
  $('random').textContent = one ? 'Pick another' : 'Surprise me';
  $('count').textContent = list.length + ' of ' + catalog().length + ' cocktails'
    + (one ? ' · Surprise selection' : '');
  $('cards').replaceChildren();
  if (vintageOnly && !list.length) $('cards').append(make('p', 'No matching cocktails. Mark a stocked modifier as vintage in Bar inventory, or adjust your filters.'));
  for (const [id, recipe] of list) {
    const card = make('article');
    const favorite = own(data().favorite, id) === true;
    const star = button(favorite ? '♥' : '♡', () => {
      mutate([{ kind: 'favorite', item: id, value: !favorite }], false);
      renderCards();
    }, !canFavorite());
    star.className = 'star';
    star.setAttribute('aria-label', 'Toggle favorite for ' + recipe[0]);
    star.setAttribute('aria-pressed', String(favorite));
    const lines = ingredients(recipe);
    const available = lines.map(availability);
    const missing = available.filter(item => !item.ready).map(item => item.name);
    const vintage = [...new Set(available.filter(item => item.vintage).map(item => item.replacement || item.name))];
    const details = make('details');
    details.open = Boolean(one);
    const list = make('ul');
    for (const [index, line] of lines.entries()) {
      const { replacement, vintage } = available[index];
      const description = replacement ? line + ' · use ' + replacement : line;
      list.append(make('li', description + (vintage ? ' · Vintage' : '')));
    }
    details.append(make('summary', 'Recipe & method'), list,
      make('p', methods[recipe[4]] ?? recipe[4]), make('p', 'Garnish: ' + recipe[5]));
    const heading = make('h2', recipe[0]);
    if (one) heading.tabIndex = -1;
    card.append(star, heading, make('div', recipe[1] + ' · ' + recipe[2], 'tag'),
      make('p', missing.length ? 'Missing: ' + missing.join(', ') : '✓ Ingredients available',
        missing.length ? 'missing' : 'ready'), ratingControl(id, recipe[0]), details);
    if (vintage.length) card.insertBefore(make('p', 'Vintage modifier: ' + vintage.join(', '), 'tag'), details);
    if (id.startsWith('custom:') && editable()) {
      card.append(button('Edit', () => editRecipe(id, recipe)), button('Remove', () => {
        if (confirm('Remove ' + recipe[0] + '?')) mutate([{ kind: 'recipe', item: id, value: false }]);
      }));
    }
    $('cards').append(card);
  }
}
function render() {
  $('signin-panel').hidden = Boolean(session);
  $('account').hidden = !session;
  $('account-label').textContent = session ? 'Account' : 'Sign in';
  $('account-email').textContent = session ? 'Signed in as ' + (session.user.email || 'your account') : '';
  $('account-toggle').classList.toggle('signed-in', Boolean(session));
  $('account-toggle').setAttribute('aria-label', session ? 'Account, signed in' : 'Sign in');
  $('account-toggle').setAttribute('aria-controls', accountPanel().id);
  $('account-toggle').setAttribute('aria-expanded', String(accountPanel().open));
  $('account-toggle').hidden = false;
  $('app-nav').hidden = false;
  const status = $('notice');
  if (session && status.parentElement !== $('cloud-status')) $('cloud-status').append(status);
  if (!session && status.parentElement === $('cloud-status')) $('signin-panel').after(status);
  $('cloud').hidden = !session;
  $('bars').replaceChildren(...(cloud?.bars ?? []).map(bar => new Option(bar.name, bar.id)));
  if (cloud) $('bars').value = cloud.active;
  $('bars').disabled = !cloud?.bars.length;
  $('import-local').disabled = !active() || !editable();
  for (const id of ['ingredient', 'recipe', 'substitution', 'restore']) {
    for (const field of $(id).elements) field.disabled = !editable();
  }
  for (const [id, index] of [['spirit', 1], ['flavor', 2]]) {
    const selected = $(id).value;
    const values = [...new Set(catalog().map(([, recipe]) => recipe[index]))].sort();
    $(id).replaceChildren(new Option(id === 'spirit' ? 'All spirits' : 'All flavors', ''),
      ...values.map(value => new Option(value, value)));
    $(id).value = values.includes(selected) ? selected : '';
  }
  $('substitutions').replaceChildren();
  for (const [item, value] of entries(data().substitution)) {
    const row = make('p', item + ' → ' + value + ' ');
    row.append(button('Remove', () => mutate([{ kind: 'substitution', item, value: false }]), !editable()));
    $('substitutions').append(row);
  }
  renderVideoInventory();
  renderInventory();
  renderShopping();
  renderCards();
}
function validRecipe(recipe) {
  return Array.isArray(recipe) && recipe.length === 6
    && recipe.every((value, index) => typeof value === 'string' && value.length <= (index === 3 ? 2000 : 120));
}
const isPersonal = kind => kind === 'favorite' || kind === 'rating';
const validRating = value => Number.isInteger(value) && value >= 1 && value <= 5;
function mutate(changes, redraw = true) {
  if (!changes.every(change => isPersonal(change.kind) ? canFavorite() : editable())) return;
  if (!changes.length) return;
  const target = session ? cloud.data[cloud.active] ??= empty() : guest;
  for (const change of changes) {
    Object.defineProperty(target[change.kind] ??= {}, change.item, {
      value: change.value, writable: true, enumerable: true, configurable: true
    });
    if (session) {
      const pending = cloud.pending[cloud.active] ??= {};
      pending[change.kind + ':' + change.item] = change;
    }
  }
  try {
    if (session) saveCloud();
    else save('tahoe-guest-v2', guest);
    localError = false;
  } catch {
    localError = true;
    notice('Device storage is full or unavailable. Download a backup before closing the app.');
  }
  if (redraw) render();
  if (session) {
    if (!localError) notice('Changes queued for sync.');
    void sync();
  }
}

async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(endpoint + path, {
    method,
    headers: {
      apikey: publishableKey,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message ?? payload?.msg ?? payload?.error_description ?? 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return payload;
}
async function token() {
  if (!session) throw new Error('Sign in again to sync.');
  if (session.expires_at * 1000 > Date.now() + 60000) return session.access_token;
  const previous = session;
  const refreshToken = () => api('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: { refresh_token: previous.refresh_token }
  }).then(updated => {
    if (session !== previous) throw new Error('Account changed.');
    session = updated;
    save('tahoe-session-v2', session);
    return session.access_token;
  }).finally(() => { refresh = undefined; });
  refresh ??= refreshToken();
  return refresh;
}
async function rest(path, options = {}) {
  return api('/rest/v1/' + path, { ...options, token: await token() });
}
async function allRows(path) {
  const rows = [];
  for (let offset = 0; ; offset += 200) {
    const page = await rest(path + (path.includes('?') ? '&' : '?') + 'limit=200&offset=' + offset);
    rows.push(...page);
    if (page.length < 200) return rows;
  }
}
async function sync() {
  if (!session || busy) return;
  if (!navigator.onLine) { notice('Offline. Changes sync when you reconnect.'); return; }
  busy = true;
  $('signout').disabled = true;
  try {
    const before = JSON.stringify([cloud.bars, cloud.active, data()]);
    const user = session.user.id;
    const bars = await allRows('tahoe_bars?select=id,name,owner_id&order=id');
    bars.sort((a, b) => barLocations.indexOf(a.name) - barLocations.indexOf(b.name));
    const memberships = bars.some(bar => bar.owner_id !== null)
      ? await allRows('tahoe_members?select=bar_id,role,user_id&order=bar_id,user_id') : [];
    cloud.bars = bars.map(bar => ({
      ...bar,
      role: bar.owner_id === null ? 'editor' : bar.owner_id === user ? 'owner' : memberships.find(member =>
        member.bar_id === bar.id && member.user_id === user)?.role
    }));
    if (!active()) cloud.active = bars[0]?.id ?? '';
    for (const id of Object.keys(cloud.data)) {
      if (!bars.some(bar => bar.id === id) && !Object.keys(cloud.pending[id] ?? {}).length) delete cloud.data[id];
    }
    const selected = cloud.active;
    let blocked = false;
    for (const [id, queued] of Object.entries(cloud.pending)) {
      const bar = cloud.bars.find(bar => bar.id === id);
      const changes = Object.values(queued).filter(change =>
        bar && (isPersonal(change.kind) || ['owner', 'editor'].includes(bar.role)));
      if (changes.length !== Object.keys(queued).length) blocked = true;
      for (let start = 0; start < changes.length; start += 100) {
        const batch = changes.slice(start, start + 100);
        await rest('rpc/tahoe_put', { method: 'POST', body: { target: id, changes: batch } });
        for (const change of batch) {
          const id = change.kind + ':' + change.item;
          if (queued[id] === change) delete queued[id];
        }
        saveCloud();
      }
    }
    if (selected) {
      const rows = await allRows('tahoe_entries?bar_id=eq.' + selected + '&select=kind,item,value&order=kind,item');
      const snapshot = empty();
      for (const { kind, item, value } of [...rows, ...Object.values(cloud.pending[selected] ?? {})]) {
        if (kinds.includes(kind)) Object.defineProperty(snapshot[kind], item, {
          value, writable: true, enumerable: true, configurable: true
        });
      }
      cloud.data[selected] = snapshot;
    }
    saveCloud();
    const pending = Object.values(cloud.pending).some(item => Object.keys(item).length);
    notice(blocked ? 'Some edits remain on this device because access changed.'
      : pending ? 'Changes queued for sync.' : selected ? 'Synced. Offline edits save on this device.' : 'No bars loaded. Tap Sync now to retry.');
    if (before !== JSON.stringify([cloud.bars, cloud.active, data()])) render();
  } catch (error) {
    notice('Sync paused. Local edits are retained. ' + error.message);
    render();
  } finally {
    busy = false;
    $('signout').disabled = false;
  }
}
function run(action) {
  return Promise.resolve().then(action).catch(error => notice(error.message));
}
function values(form) { return new FormData(form); }
async function enter(account) {
  setAccountOpen(false);
  session = account;
  cloud = load('tahoe-cloud-' + session.user.id, { bars: [], data: {}, pending: {}, active: '' });
  save('tahoe-session-v2', session);
  render();
  $('account-toggle').focus();
  await sync();
}
function leave() {
  session = null;
  cloud = null;
  localStorage.removeItem('tahoe-session-v2');
  cancelRecipe();
  render();
}
$('auth').onsubmit = event => {
  event.preventDefault();
  if (authBusy) return;
  const form = event.target;
  const fields = values(form);
  const signup = event.submitter?.value === 'signup';
  authBusy = true;
  run(async () => {
    try {
      const account = await api(signup ? '/auth/v1/signup?redirect_to=' + encodeURIComponent(origin)
        : '/auth/v1/token?grant_type=password', {
        method: 'POST', body: { email: fields.get('email').trim(), password: fields.get('password') }
      });
      form.reset();
      if (account?.access_token) await enter(account);
      else notice('Check your email to confirm your account, then return here and sign in.');
    } finally { authBusy = false; }
  });
};
$('signout').onclick = () => run(async () => {
  if (busy) return;
  if (Object.values(cloud.pending).some(queue => Object.keys(queue).length)) {
    notice('Sync pending edits before signing out.'); return;
  }
  try { await api('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }); }
  catch (error) { if (![400, 401, 403].includes(error.status)) throw error; }
  setAccountOpen(false);
  leave();
  $('account-toggle').focus();
  notice('Signed out. This device’s original inventory and favorites are available.');
});
$('bars').onchange = () => {
  inventoryExportStatus('');
  cloud.active = $('bars').value;
  saveCloud();
  cancelRecipe();
  render();
  void sync();
};
$('sync').onclick = sync;
$('import-local').onclick = () => {
  if (!confirm('Copy this device’s inventory, favorites and ratings into the selected bar?')) return;
  mutate(kinds.flatMap(kind => entries(guest[kind]).map(([item, value]) => ({ kind, item, value }))));
};
$('ingredient').onsubmit = event => {
  event.preventDefault();
  const form = event.target;
  const item = values(form).get('item').trim();
  if (!item) return;
  form.reset();
  $('inventory-search').value = item;
  mutate([{ kind: 'inventory', item: key(item), value: item }]);
};
$('inventory-search').oninput = renderInventory;
$('stocked-only').onchange = renderInventory;
$('substitution').onsubmit = event => {
  event.preventDefault();
  const form = event.target;
  const fields = values(form);
  const from = key(fields.get('from'));
  const to = fields.get('to').trim();
  if (!from || !to || from === key(to)) { notice('Enter two different ingredients.'); return; }
  form.reset();
  mutate([{ kind: 'substitution', item: from, value: to }]);
};
function cancelRecipe() {
  recipeEdit = '';
  $('recipe').reset();
  $('save-recipe').textContent = 'Add cocktail';
  $('cancel-recipe').hidden = true;
}
function editRecipe(id, recipe) {
  recipeEdit = id;
  const fields = $('recipe').elements;
  const [title, spirit, flavor, lines, method, garnish] = recipe;
  fields.title.value = title;
  fields.spirit.value = spirit;
  fields.flavor.value = flavor;
  fields.ingredients.value = lines.split(';').join('\n');
  fields.method.value = method;
  fields.garnish.value = garnish;
  $('save-recipe').textContent = 'Save cocktail';
  $('cancel-recipe').hidden = false;
  showBar(true);
  $('recipe-panel').open = true;
  fields.title.focus();
}
$('cancel-recipe').onclick = cancelRecipe;
$('recipe').onsubmit = event => {
  event.preventDefault();
  const fields = values(event.target);
  const recipe = ['title', 'spirit', 'flavor', 'ingredients', 'method', 'garnish'].map(field => fields.get(field).trim());
  recipe[3] = recipe[3].split(/[;\n]/).map(line => line.trim()).filter(Boolean).join(';');
  if (!recipe.slice(0, 4).every(Boolean)) { notice('Enter a name, spirit, flavor and ingredients.'); return; }
  const item = recipeEdit || 'custom:' + crypto.randomUUID();
  cancelRecipe();
  mutate([{ kind: 'recipe', item, value: recipe }]);
};
$('export').onclick = () => {
  const payload = { format: 'tahoe-v2', name: active()?.name ?? 'My bar', data: data() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const link = make('a');
  link.href = url;
  link.download = 'Tahoe-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$('restore').onsubmit = event => {
  event.preventDefault();
  const form = event.target;
  const file = values(form).get('backup');
  run(async () => {
    if (file.size > 5000000) throw new Error('Backup exceeds 5 MB.');
    const backup = JSON.parse(await file.text());
    if (backup.format !== 'tahoe-v2' || !backup.data) throw new Error('Choose a Tahoe v2 JSON backup.');
    const changes = kinds.flatMap(kind => Object.entries(backup.data[kind] ?? {}).map(([item, value]) => {
      const valid = value === false || (
        kind === 'favorite' ? value === true :
        kind === 'rating' ? validRating(value) :
        kind === 'vintage' ? value === true :
        kind === 'recipe' ? item.startsWith('custom:') && validRecipe(value) :
        typeof value === 'string' && value.length > 0 && value.length <= 120);
      if (!item || item.length > 300 || !valid) throw new Error('This backup contains an invalid entry.');
      return { kind, item, value };
    }));
    if (confirm('Merge ' + changes.length + ' entries into the selected bar?')) {
      mutate(changes);
      form.reset();
    }
  });
};
const vintageFilter = button('Vintage Only', () => {
  surpriseId = '';
  vintageOnly = !vintageOnly;
  vintageFilter.classList.toggle('active', vintageOnly);
  vintageFilter.setAttribute('aria-pressed', String(vintageOnly));
  renderCards();
});
vintageFilter.setAttribute('aria-pressed', 'false');
vintageFilter.title = 'Show cocktails that use a stocked vintage modifier';
$('extra-filters').append(vintageFilter);
for (const id of ['all', 'ready', 'fav']) {
  $(id).onclick = () => {
    mode = id;
    surpriseId = '';
    for (const tab of ['all', 'ready', 'fav']) {
      $(tab).classList.toggle('active', tab === id);
      $(tab).setAttribute('aria-pressed', String(tab === id));
    }
    renderCards();
  };
}
for (const id of ['q', 'spirit', 'flavor']) $(id).oninput = () => {
  surpriseId = '';
  renderCards();
};
$('surprise-back').onclick = () => {
  surpriseId = '';
  renderCards();
  $('random').focus();
};
$('random').onclick = () => {
  const matches = filtered();
  if (!matches.length) {
    $('count').textContent = 'No matching cocktails. Try All or change your filters.';
    return;
  }
  const choices = matches.length > 1 ? matches.filter(([id]) => id !== surpriseId) : matches;
  surpriseId = choices[Math.floor(Math.random() * choices.length)][0];
  renderCards();
  $('cards').querySelector('h2')?.focus();
  if (matches.length === 1) $('count').textContent = 'Only one cocktail matches your filters.';
};
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
setInterval(() => { if (!document.hidden) void sync(); }, 15000);

let videoContext = null;
let mediaScan;
let scanningEmpty = false;
const scanVintage = new Map();
const scanVintageEvidence = new Map();
const scanLabelPreviews = new Map();
const labelReferences = new Map([
  ['campari', {
    current: 'https://www.campari.com/en-us/our-products/campari/',
    image: 'https://www.campari.com/wp-content/uploads/sites/2/2026/03/campari_red_bottle1-scaled-1.webp',
    earlier: 'https://www.camparigroup.com/sites/default/files/downloads/20160509_present_q1_2016_vfinal.pdf#page=37',
    history: 'https://www.mark-up.it/gruppo-campari-celebra-la-nuova-etichetta-campari/'
  }]
]);
function referenceLink(text, url) {
  const link = make('a', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function renderLabelComparison(id, label, check) {
  const reference = labelReferences.get(id);
  if (!reference) return null;
  const details = make('details');
  details.append(make('summary', 'Compare ' + label + ' packaging'));
  const photos = make('div', undefined, 'controls');
  for (const [caption, source] of [
    ['Your scan', scanLabelPreviews.get(id)], ['Current U.S. reference', reference.image]
  ]) {
    if (!source) continue;
    const figure = make('figure');
    figure.style.margin = '0';
    const image = make('img');
    image.src = source;
    image.alt = caption + ' of ' + label;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.style.maxWidth = '100%';
    image.style.maxHeight = '220px';
    image.style.objectFit = 'contain';
    figure.append(image, make('figcaption', caption));
    photos.append(figure);
  }
  const links = make('p');
  links.append(referenceLink('Current product page', reference.current), document.createTextNode(' · '),
    referenceLink('Earlier packaging', reference.earlier), document.createTextNode(' · '),
    referenceLink('Label history', reference.history));
  details.append(photos, links, make('p', 'Compare the same bottle size and market. If it only looks different, leave Vintage unchecked.'),
    button('Mark as earlier packaging', () => {
      scanVintage.set(id, true);
      check.checked = true;
    }));
  return details;
}
function scanBottleNames() {
  return [...new Map($('video-bottles').value.split(/\r?\n/).map(label => label.trim().normalize('NFC'))
    .filter(Boolean).map(label => [key(label), label])).values()];
}
function renderScanVintage() {
  const list = $('scan-vintage');
  list.replaceChildren();
  if (!editable() || scanningEmpty) return;
  for (const label of scanBottleNames().slice(0, 40)) {
    const id = key(label);
    const evidence = scanVintageEvidence.get(id);
    const row = make('div');
    const field = make('label');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = scanVintage.get(id) ?? Boolean(evidence || vintageStocked(id));
    check.onchange = () => scanVintage.set(id, check.checked);
    field.append(check, document.createTextNode(' Mark ' + label + ' vintage'));
    row.append(field);
    if (evidence) row.append(make('small', ' · ' + evidence));
    const comparison = renderLabelComparison(id, label, check);
    if (comparison) row.append(comparison);
    list.append(row);
  }
}
$('video-bottles').oninput = renderScanVintage;
function clearScanReview() {
  scanningEmpty = false;
  $('video-bottles').value = '';
  $('video-review').hidden = true;
  scanVintage.clear();
  scanVintageEvidence.clear();
  scanLabelPreviews.clear();
  $('scan-vintage').replaceChildren();
}
$('cancel-scan').onclick = () => {
  if (mediaScan) mediaScan.cancelled = true;
  clearScanReview();
  videoStatus('');
  renderVideoInventory();
};
const scanButtons = [...$('inventory-scan-actions').querySelectorAll('button')];
const videoStatus = message => { $('video-status').textContent = message; };
const currentVideoContext = () => session ? active() && session.user.id + ':' + active().id : 'guest';
function renderVideoInventory() {
  const context = currentVideoContext();
  $('load-suggestions').hidden = !active()?.owner_id;
  for (const control of scanButtons) {
    control.disabled = !context || Boolean(mediaScan)
      || (control.dataset.inventoryFile === 'empty-bottle-photo' && !editable());
  }
  if (videoContext !== context) {
    if (mediaScan) mediaScan.cancelled = true;
    clearScanReview();
  }
  $('submit-bottles').textContent = scanningEmpty ? 'Confirm out of stock'
    : editable() ? 'Add bottles to this bar' : 'Send for approval';
  if (videoContext === context) return;
  videoContext = context;
  $('video-suggestions').replaceChildren();
  videoStatus(context ? '' : 'Select a bar to scan your bottles.');
}

function videoEvent(video, name) {
  return new Promise((resolve, reject) => {
    const control = new AbortController();
    const finish = error => {
      clearTimeout(timer);
      control.abort();
      error ? reject(error) : resolve();
    };
    const timer = setTimeout(() => finish(new Error('This video took too long to load.')), 10000);
    video.addEventListener(name, () => finish(), { signal: control.signal });
    video.addEventListener('error', () => finish(new Error('This browser could not read the video. Try an H.264 MP4.')),
      { signal: control.signal });
  });
}

let ocrScript;
function loadBottleOcr() {
  if (ocrScript) return ocrScript;
  ocrScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
    const timeout = setTimeout(() => script.onerror(), 15000);
    script.onload = () => { clearTimeout(timeout); resolve(window.Tesseract); };
    script.onerror = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('The label reader could not load. Check your connection.'));
    };
    document.head.append(script);
  }).catch(error => { ocrScript = undefined; throw error; });
  return ocrScript;
}

const bottleText = value => ' ' + value.normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
function matchBottleLabels(samples, labels) {
  const aliases = new Map([
    ['lillet', 'Lillet Blanc'], ['aperol', 'Aperol'], ['campari', 'Campari'],
    ['cointreau', 'Cointreau'], ['suze', 'Suze'], ['bulleit bourbon', 'bourbon'],
    ['makers mark', 'bourbon'], ['tanqueray', 'gin'], ['bombay sapphire', 'gin'],
    ['grey goose', 'vodka'], ['johnnie walker', 'Scotch'], ['angostura aromatic', 'Angostura bitters']
  ]);
  for (const [name, label] of labels) aliases.set(name, label);
  return [...new Map([...aliases]
    .filter(([name]) => name.length >= 3 && samples.some(sample => sample.includes(bottleText(name))))
    .map(([, label]) => [key(label), label])).values()].sort((a, b) => a.localeCompare(b));
}

function vintageLabelEvidence(sample, year = new Date().getFullYear()) {
  const normalized = bottleText(sample);
  const vintage = normalized.match(/\b(?:vintage|millesime|vendange|harvest)\s+((?:18|19|20)\d{2})\b|\b((?:18|19|20)\d{2})\s+(?:vintage|millesime|vendange|harvest)\b/);
  const vintageYear = Number(vintage?.[1] ?? vintage?.[2]);
  if (vintageYear && vintageYear <= year) return '“' + vintage[0] + '”';
  const bottled = normalized.match(/\b(?:bottled|distilled)\s+(?:in\s+)?((?:18|19|20)\d{2})\b/);
  if (bottled && Number(bottled[1]) <= year - 20) return '“' + bottled[0] + '”';
  return '';
}

function olderPackagingEvidence(id, sample) {
  if (id === 'campari' && /\bfratelli campari successori\b/.test(bottleText(sample))) {
    return 'Earlier Campari label wording, documented as replaced in the 2016 redesign.';
  }
  return '';
}

function drawScanFrame(canvas, source, width, height) {
  const scale = Math.min(1, 1800 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
}

async function scanInventory(files, isVideo, emptyBottle) {
  const context = currentVideoContext();
  if (!context || mediaScan || $('submit-bottles').disabled || !files.length) return;
  const size = files.reduce((total, file) => total + file.size, 0);
  if (files.length > 6 || size > 100 * 1024 * 1024) {
    videoStatus('Choose up to 6 photos or 1 video, under 100 MB total.');
    return;
  }

  const labels = new Map(Object.entries(starter.inventory));
  for (const [, recipe] of catalog()) {
    for (const line of recipe[3].split(';')) {
      const label = ingredientName(line).trim();
      if (label) labels.set(key(label), label);
    }
  }
  for (const [id, label] of entries(data().inventory)) labels.set(id, label);
  if (scanningEmpty !== emptyBottle || emptyBottle) clearScanReview();
  scanningEmpty = emptyBottle;
  if (emptyBottle) {
    for (const id of labels.keys()) if (!own(data().inventory, id)) labels.delete(id);
  }
  const scan = {};
  mediaScan = scan;
  const stillHere = () => mediaScan === scan && !scan.cancelled && currentVideoContext() === context;
  for (const control of scanButtons) control.disabled = true;
  $('submit-bottles').disabled = true;
  videoStatus('Loading label reader…');

  const video = isVideo ? document.createElement('video') : null;
  const videoUrl = video ? URL.createObjectURL(files[0]) : null;
  const canvas = document.createElement('canvas');
  const samples = [];
  const previews = new Map();
  let worker;
  let timer;
  let unreadable = 0;
  try {
    await Promise.race([new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('The scan timed out. Try fewer photos or a shorter video.')), 90000);
    }), (async () => {
      if (video) {
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        const ready = videoEvent(video, 'loadeddata');
        video.src = videoUrl;
        await ready;
        if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0 || video.duration > maxVideoSeconds)
          throw new Error(`Choose a playable video up to ${maxVideoSeconds} seconds long.`);
      }
      const ocr = await loadBottleOcr();
      if (!stillHere()) return;
      const reader = await ocr.createWorker('eng');
      if (!stillHere()) { await reader.terminate(); return; }
      worker = reader;
      const read = async () => {
        const result = await worker.recognize(canvas);
        if (!stillHere()) return;
        const sample = result.data.text;
        samples.push(sample);
        for (const label of matchBottleLabels([bottleText(sample)], labels)) {
          const id = key(label);
          if (labelReferences.has(id) && (!previews.has(id) || olderPackagingEvidence(id, sample))) {
            previews.set(id, canvas.toDataURL('image/jpeg', 0.82));
          }
        }
      };
      if (video) {
        const frames = Math.min(8, Math.max(2, Math.ceil(video.duration / 2))) + Math.max(0, Math.ceil((video.duration - 60) / 7.5));
        for (let index = 0; index < frames && stillHere(); index++) {
          videoStatus('Reading video frame ' + (index + 1) + ' of ' + frames + '…');
          const seeked = videoEvent(video, 'seeked');
          video.currentTime = video.duration * (index + 0.5) / frames;
          await seeked;
          if (!stillHere()) return;
          drawScanFrame(canvas, video, video.videoWidth, video.videoHeight);
          await read();
        }
      } else {
        for (const [index, file] of files.entries()) {
          if (!stillHere()) return;
          videoStatus('Reading photo ' + (index + 1) + ' of ' + files.length + '…');
          const url = URL.createObjectURL(file);
          const image = new Image();
          try {
            image.src = url;
            await image.decode();
            if (!stillHere()) return;
            drawScanFrame(canvas, image, image.naturalWidth, image.naturalHeight);
          } catch {
            unreadable++;
            continue;
          } finally {
            URL.revokeObjectURL(url);
          }
          await read();
        }
      }
      if (!stillHere()) return;
      const evidence = new Map();
      for (const sample of samples) {
        const names = matchBottleLabels([bottleText(sample)], labels);
        if (names.length !== 1) continue;
        const id = key(names[0]);
        const date = vintageLabelEvidence(sample);
        const earlier = olderPackagingEvidence(id, sample);
        if (earlier || date) evidence.set(id, earlier || 'Label reads ' + date + '.');
      }
      const matches = matchBottleLabels(samples.map(bottleText), labels)
        .filter(label => emptyBottle ? Boolean(own(data().inventory, key(label)))
          : evidence.has(key(label)) || labelReferences.has(key(label)) || !own(data().inventory, key(label)));
      const combined = [...new Map([...matches, ...scanBottleNames()].map(label => [key(label), label])).values()];
      const next = combined.join('\n');
      const full = combined.length > 40 || next.length > 4840;
      if (!full) {
        $('video-bottles').value = next;
        for (const [id, cue] of evidence) scanVintageEvidence.set(id, cue);
        for (const [id, preview] of previews) scanLabelPreviews.set(id, preview);
        renderScanVintage();
      }
      $('video-review').hidden = false;
      const result = full ? 'Submit or shorten your current list before scanning more bottles.'
        : emptyBottle ? (matches.length ? 'Keep only the stocked bottle you want to remove, then confirm.'
          : 'No stocked bottle matched. Enter the exact inventory name or cancel and search My Bar.')
        : matches.length ? 'Review the bottle names and vintage checkboxes before submitting.'
        : 'No new labels matched. You can enter missed bottles below.';
      videoStatus((unreadable ? unreadable + ' photo(s) could not be read. Try JPEG or PNG. ' : '') + result);
    })()]);
  } catch (error) {
    if (stillHere()) {
      videoStatus(error.message);
      $('video-review').hidden = false;
    }
  } finally {
    clearTimeout(timer);
    mediaScan = null;
    if (worker) void worker.terminate().catch(() => {});
    if (video) {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(videoUrl);
    }
    $('submit-bottles').disabled = false;
    renderVideoInventory();
  }
}

for (const control of scanButtons) {
  const input = $(control.dataset.inventoryFile);
  control.onclick = () => input.click();
  input.onchange = () => {
    const files = [...input.files];
    input.value = '';
    void scanInventory(files, input.id === 'bar-video', input.id === 'empty-bottle-photo');
  };
}

$('video-review').onsubmit = async event => {
  event.preventDefault();
  const context = currentVideoContext();
  const selectedBar = active()?.id;
  const bottles = scanBottleNames();
  if (!context || !bottles.length || bottles.length > 40 || bottles.some(label => label.length > 120)) {
    videoStatus('Enter 1–40 bottle names, up to 120 characters each.'); return;
  }
  if (scanningEmpty) {
    if (!editable() || bottles.length !== 1 || !own(data().inventory, key(bottles[0]))) {
      videoStatus('Enter exactly one stocked bottle name to mark it out of stock.');
      return;
    }
    if (removeStock([key(bottles[0])])) {
      clearScanReview();
      renderVideoInventory();
      videoStatus('Bottle marked out of stock. Check the shopping list for its replacement.');
    } else videoStatus('Could not save the removal. Check the shopping list status.');
    return;
  }
  const items = bottles.filter(label => !own(data().inventory, key(label)));
  $('submit-bottles').disabled = true;
  try {
    if (editable()) {
      const changes = items.map(value => ({ kind: 'inventory', item: key(value), value }));
      for (const label of bottles) {
        const id = key(label);
        const stored = vintageStocked(id);
        const value = scanVintage.get(id) ?? Boolean(scanVintageEvidence.get(id) || stored);
        if (value !== stored) changes.push({ kind: 'vintage', item: id, value });
      }
      if (!changes.length) { videoStatus('No inventory changes to save.'); return; }
      mutate(changes);
    } else {
      if (!items.length) { videoStatus('Enter at least one new bottle.'); return; }
      await rest('tahoe_inventory_suggestions', { method: 'POST', body: { bar_id: selectedBar, items } });
    }
    if (currentVideoContext() !== context) return;
    clearScanReview();
    videoStatus(!session ? 'Inventory updated on this device.'
      : editable() ? 'Bar inventory updated.' : 'Suggestion sent to the bar’s editors.');
  } catch (error) {
    if (currentVideoContext() === context) videoStatus(error.message);
  } finally {
    $('submit-bottles').disabled = false;
  }
};

$('load-suggestions').onclick = async () => {
  const context = currentVideoContext();
  const bar = active()?.id;
  if (!bar) return;
  const list = $('video-suggestions');
  list.textContent = 'Loading suggestions…';
  try {
    const rows = await allRows('tahoe_inventory_suggestions?bar_id=eq.' + bar + '&select=id,items&order=id');
    if (currentVideoContext() !== context) return;
    list.textContent = rows.length ? '' : 'No pending suggestions.';
    for (const row of rows) {
      const group = make('fieldset');
      group.append(make('legend', 'Suggested bottles'));
      const choices = row.items.map(value => {
        const label = make('label');
        const input = make('input');
        input.type = 'checkbox';
        input.disabled = !editable();
        input.checked = !own(data().inventory, key(value));
        label.append(input, document.createTextNode(' ' + value));
        group.append(label, make('br'));
        return { input, value };
      });
      if (editable()) {
        const resolve = async approve => {
          if (currentVideoContext() !== context || !editable()) return;
          const accepted = approve ? [...new Map(choices.filter(({ input }) => input.checked)
            .map(({ value }) => [key(value), { item: key(value), value }])).values()] : [];
          if (approve && !accepted.length) { videoStatus('Select a bottle or dismiss the suggestion.'); return; }
          group.disabled = true;
          try {
            await rest('rpc/tahoe_resolve_inventory_suggestion', {
              method: 'POST', body: { target: bar, suggestion: row.id, accepted }
            });
            await sync();
            if (currentVideoContext() === context) {
              group.remove();
              videoStatus(approve ? 'Selected bottles added.' : 'Suggestion dismissed.');
            }
          } catch (error) {
            if (currentVideoContext() === context) videoStatus(error.message);
          } finally {
            group.disabled = false;
          }
        };
        group.append(button('Approve selected', () => resolve(true)), button('Dismiss', () => resolve(false)));
      }
      list.append(group);
    }
  } catch (error) {
    if (currentVideoContext() === context) list.textContent = error.message;
  }
};

render();
if (session) {
  notice('Connecting to your shared bars…');
  void sync();
}
const redirect = new URLSearchParams(location.hash.slice(1));
if (redirect.has('access_token') || redirect.has('error')) {
  history.replaceState(null, '', location.pathname + location.search);
  setAccountOpen(true);
  notice(redirect.has('error') ? 'Account confirmation failed. Check your email link.'
    : 'Account confirmed. Sign in with your email and password.');
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => { $('offline').textContent = 'Ready for offline use.'; })
    .catch(() => { $('offline').textContent = 'Offline setup unavailable. Open the hosted app in Safari.'; });
} else $('offline').textContent = 'Offline setup requires a supported browser.';
