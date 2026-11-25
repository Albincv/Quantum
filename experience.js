/* Quantum Galaxy · player experience layer
   Game library, player journey, glass drawer, profile identity and tournaments. */

const QG_AVATARS = ['nova', 'rebel', 'ember', 'frost', 'vibe', 'sage'];
const QG_TIERS = [
  { name: 'Rookie', min: 0, next: 'Gamer', target: 200 },
  { name: 'Gamer', min: 200, next: 'Elite', target: 500 },
  { name: 'Elite', min: 500, next: 'Galaxy Legend', target: 1000 },
  { name: 'Galaxy Legend', min: 1000, next: null, target: null }
];

const QG_GAMES = [
  { title: 'Mortal Kombat', numeral: '1', genre: 'Fighting', note: 'Finish him', accent: '#ff4d6d', accent2: '#7b2cff', glyph: 'dragon' },
  { title: 'Gran Turismo', numeral: '7', genre: 'Racing', note: 'Race the grid', accent: '#37c6ff', accent2: '#1c2dff', glyph: 'car' },
  { title: 'UFC', numeral: '5', genre: 'Combat', note: 'Main event', accent: '#ff9f43', accent2: '#ff2d55', glyph: 'glove' },
  { title: 'WWE', numeral: '2K26', genre: 'Wrestling', note: 'Rumble ready', accent: '#ff3d8b', accent2: '#8b1cff', glyph: 'belt' },
  { title: 'GTA', numeral: 'V', genre: 'Open world', note: 'Vice City', accent: '#c9ff3d', accent2: '#0f9b6c', glyph: 'palm' },
  { title: 'GTA', numeral: 'VI', genre: 'Open world', note: 'Leonida', accent: '#ff6ad5', accent2: '#6a2bff', glyph: 'vice' },
  { title: 'EA FC', numeral: '26', genre: 'Football', note: 'The world’s game', accent: '#38ffb0', accent2: '#0a6cff', glyph: 'ball' },
  { title: 'Spider-Man', numeral: '2', genre: 'Action', note: 'Swing higher', accent: '#ff3b3b', accent2: '#2233ff', glyph: 'spider' },
  { title: 'Elden Ring', numeral: 'ER', genre: 'RPG', note: 'The Lands Between', accent: '#ffd76a', accent2: '#7b4dff', glyph: 'ring' }
];

const QG_GLYPHS = {
  dragon: '<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M45 148c23 14 51 18 78 8 23-9 37-30 33-50-4-22-30-31-48-19-13 9-11 30 4 35 12 4 23-5 21-16"/><path d="M104 139c-20 3-39-4-51-18-8-10-7-22 4-28 10-6 22 1 21 12"/><path d="M141 106l16-10-8 19 15 2-16 10"/><path d="M55 57l9 16M75 47l4 18M37 76l14 10"/><circle cx="122" cy="96" r="3"/></svg>',
  car: '<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M30 128h140l-11-34c-3-9-10-15-19-15h-39l-16 22H56c-8 0-15 5-18 12Z"/><path d="M73 101h49l12-14h8M42 146h116M58 128v18M142 128v18"/><circle cx="66" cy="144" r="13"/><circle cx="134" cy="144" r="13"/><path d="M22 88h31M14 104h27M172 88h-24"/></svg>',
  glove: '<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M55 70c0-11 9-20 20-20h46c15 0 27 12 27 27v44c0 17-14 31-31 31H72c-17 0-30-12-30-29V91Z"/><path d="M55 91H46c-8 0-14 7-13 15l3 21c1 9 9 15 18 13l19-5M148 83l10 12c5 6 4 15-2 19l-9 6"/><path d="M83 70V52c0-7 6-13 13-13s13 6 13 13v17M109 69V58c0-6 5-11 11-11s11 5 11 11v12"/><path d="M72 152c6 9 15 14 26 14h19c8 0 16-3 21-9"/></svg>',
  belt: '<svg viewBox="0 0 200 200" aria-hidden="true"><rect x="18" y="82" width="38" height="36" rx="9"/><rect x="144" y="82" width="38" height="36" rx="9"/><path d="M56 90h88v20H56z"/><circle cx="100" cy="100" r="35"/><circle cx="100" cy="100" r="24"/><path d="M100 78l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2Z"/></svg>',
  palm: '<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M104 172c-4-35 0-66 14-93"/><path d="M118 79c-17-16-38-17-52-4 14 2 26 8 36 17M118 79c-7-22 2-39 20-45-7 12-9 24-6 37M118 79c15-17 35-20 51-9-14 1-25 7-34 16M118 79c22-3 36 7 42 24-11-8-22-11-33-10"/><path d="M62 172h84" stroke-width="2"/><path d="M48 154c8-2 14 0 18 5M152 154c-8-2-14 0-18 5" stroke-width="2"/></svg>',
  vice: '<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="47"/><path d="M92 71l-20 58M103 71l20 58"/><path d="M52 100h22M126 100h22M58 82l17 8M142 82l-17 8"/><path d="M28 156l18-47 17 47M137 156l18-47 17 47" stroke-width="2"/><path d="M21 168h158" stroke-width="2"/><path d="M77 120c8 5 17 7 25 7s17-2 25-7"/></svg>',
  ball: '<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="55"/><path d="m100 72 26 19-10 30H84L74 91Z"/><path d="M100 45v27M126 91l22-9M116 121l15 22M84 121l-15 22M74 91l-22-9M58 70l16 21M142 70l-16 21M131 143l-15-22M69 143l15-22"/></svg>',
  spider: '<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M100 82c10 0 18 8 18 18s-8 18-18 18-18-8-18-18 8-18 18-18Z"/><path d="M100 82V62M92 86 76 70 62 66M108 86l16-16 14-4M86 100 64 96 48 104M86 112l-18 18-12 4M114 100l22-4 16 8M114 112l18 18 12 4M100 118v22"/><path d="M84 64c-6-8-4-16 3-20M116 64c6-8 4-16-3-20M100 140c0-8 6-14 14-16M100 140c0-8-6-14-14-16" stroke-width="2"/></svg>',
  ring: '<svg viewBox="0 0 200 200" aria-hidden="true"><ellipse cx="100" cy="92" rx="44" ry="58" transform="rotate(-24 100 92)"/><ellipse cx="100" cy="102" rx="34" ry="48" transform="rotate(-24 100 102)" opacity=".55"/><path d="M100 42c-8 14-8 27 0 39M100 58c12 4 20 14 22 27"/><circle cx="100" cy="153" r="4"/><path d="M72 166h56" stroke-width="2"/></svg>'
};

const qgState = {
  view: 'dashboard',
  tournaments: null,
  loadingTournaments: false,
  profileAvatar: 'nova',
  profileEditing: false,
  profileNotice: '',
  profileSaving: false,
  lastFocus: null,
  userId: null
};

const qgById = (id) => document.getElementById(id);

function qgAvatarSrc(name) {
  return `/assets/avatars/${QG_AVATARS.includes(name) ? name : 'nova'}.jpg`;
}

function qgTierInfo(tierName) {
  return QG_TIERS.find((tier) => tier.name === tierName) || QG_TIERS[0];
}

function qgTierProgress(xp) {
  const points = Number(xp) || 0;
  const index = Math.max(0, QG_TIERS.findIndex((tier, position) => (
    points >= tier.min && (!QG_TIERS[position + 1] || points < QG_TIERS[position + 1].min)
  )));
  const tier = QG_TIERS[index];
  const next = QG_TIERS[index + 1];
  const percent = next ? Math.max(0, Math.min(100, ((points - tier.min) / (next.min - tier.min)) * 100)) : 100;
  return { tier, next, percent, remaining: next ? Math.max(0, next.min - points) : 0, index };
}

function qgAvatarChoices(selected, context) {
  return QG_AVATARS.map((name) => `
    <button class="avatar-choice ${name === selected ? 'is-selected' : ''}" type="button"
      data-avatar-choice="${context}" data-avatar="${name}"
      role="radio" aria-checked="${name === selected}" aria-label="${name} avatar">
      <img src="${qgAvatarSrc(name)}" alt="">
      <span>${name}</span>
    </button>
  `).join('');
}

function qgShowView(view) {
  if (!currentUser) return showAuth();
  qgState.profileEditing = false;
  if (view !== 'profile') qgState.profileNotice = '';
  qgState.view = view;
  if (qgById('playerDrawer')?.hidden) {
    openDrawer(view);
    return;
  }
  qgRenderDrawerHeader();
  qgRenderView();
}

function openDrawer(view = 'dashboard') {
  if (!currentUser) return showAuth();
  const drawer = qgById('playerDrawer');
  if (!drawer) return;
  if (drawer.hidden) qgState.lastFocus = document.activeElement;
  drawer.hidden = false;
  document.body.classList.add('drawer-open');
  qgById('memberMenuButton')?.setAttribute('aria-expanded', 'true');
  qgState.view = view;
  qgState.profileEditing = false;
  qgState.profileNotice = '';
  qgState.profileSaving = false;
  qgRenderDrawerHeader();
  qgRenderView();
  requestAnimationFrame(() => {
    drawer.classList.add('is-open');
    drawer.querySelector('.drawer-close')?.focus({ preventScroll: true });
  });
}

function closeDrawer() {
  const drawer = qgById('playerDrawer');
  if (!drawer || drawer.hidden) return;
  qgState.profileEditing = false;
  qgState.profileNotice = '';
  drawer.classList.remove('is-open');
  document.body.classList.remove('drawer-open');
  qgById('memberMenuButton')?.setAttribute('aria-expanded', 'false');
  window.setTimeout(() => {
    drawer.hidden = true;
    if (qgState.lastFocus instanceof HTMLElement) qgState.lastFocus.focus({ preventScroll: true });
  }, 220);
}

function qgRenderDrawerHeader() {
  if (!currentUser) return;
  const handle = currentUser.username ? `@${currentUser.username}` : `@${currentUser.name.toLowerCase().replace(/\s+/g, '')}`;
  qgById('drawerTitle').textContent = currentUser.name;
  qgById('drawerHandle').textContent = handle;
  qgById('drawerTier').textContent = String(currentUser.membership_tier || 'Rookie').toUpperCase();
  qgById('drawerPoints').textContent = Number(currentUser.loyalty_points || 0).toLocaleString();
  qgById('drawerXp').textContent = Number(currentUser.tier_points || 0).toLocaleString();
  const avatar = qgById('drawerAvatar');
  avatar.src = qgAvatarSrc(currentUser.avatar);
  avatar.alt = `${currentUser.name}'s avatar`;
  const count = currentBookings.filter((booking) => ['Confirmed', 'Checked-in'].includes(booking.status)).length;
  qgById('drawerBookingCount').textContent = String(count);
}

function qgRenderView() {
  if (!currentUser) return;
  const container = qgById('drawerView');
  if (!container) return;
  document.querySelectorAll('[data-drawer-view]').forEach((button) => {
    const active = button.dataset.drawerView === qgState.view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  qgRenderDrawerHeader();
  if (qgState.view === 'profile') container.innerHTML = qgProfileView();
  else if (qgState.view === 'bookings') container.innerHTML = qgBookingsView();
  else if (qgState.view === 'tournaments') container.innerHTML = qgTournamentsView();
  else container.innerHTML = qgDashboardView();
  container.scrollTop = 0;
}

function qgDashboardView() {
  const user = currentUser;
  const progress = qgTierProgress(user.tier_points);
  const visits = Number(user.total_visits || 0);
  const nextBooking = currentBookings
    .filter((booking) => ['Confirmed', 'Checked-in'].includes(booking.status))
    .sort((a, b) => `${a.booking_date}T${a.start_time}`.localeCompare(`${b.booking_date}T${b.start_time}`))[0];
  const date = nextBooking ? new Date(`${nextBooking.booking_date}T00:00:00`) : null;
  const validDate = Boolean(date) && !Number.isNaN(date.getTime());
  return `
    <section class="drawer-hello">
      <p class="drawer-eyebrow">WELCOME BACK</p>
      <h3>${escapeHtml(String(user.name).split(' ')[0])}, your night is waiting.</h3>
      <p>${progress.next
        ? `${progress.remaining.toLocaleString()} XP to ${escapeHtml(progress.next.name)} · ${visits} session${visits === 1 ? '' : 's'} logged.`
        : `Top tier · Galaxy Legend · ${visits} sessions logged.`}</p>
    </section>
    ${nextBooking ? `
      <button class="drawer-next" type="button" data-ticket="${escapeHtml(nextBooking.id)}">
        <span class="drawer-next-date">
          <small>${validDate ? date.toLocaleDateString('en-IN', { weekday: 'short' }) : 'NEXT'}</small>
          <strong>${validDate ? date.getDate() : '—'}</strong>
          <small>${validDate ? date.toLocaleDateString('en-IN', { month: 'short' }) : ''}</small>
        </span>
        <span class="drawer-next-main">
          <small>UP NEXT</small>
          <strong>${escapeHtml(nextBooking.hardware_name)}</strong>
          <span>${escapeHtml(nextBooking.start_time)} · ${escapeHtml(bookingDurationLabel(nextBooking))}</span>
        </span>
        <span class="drawer-next-go">Ticket ↗</span>
      </button>
    ` : `
      <section class="drawer-next drawer-next--empty">
        <div><small>UP NEXT</small><strong>No session booked</strong><span>The room is free tonight.</span></div>
        <button class="mini-btn" type="button" data-book="ps5">Book</button>
      </section>
    `}
    <div class="drawer-quick">
      <button type="button" data-drawer-view="bookings"><span>Bookings</span><small>${currentBookings.length} total</small></button>
      <button type="button" data-hub-open="rewards"><span>Rewards</span><small>${Number(user.loyalty_points || 0).toLocaleString()} points</small></button>
      <button type="button" data-drawer-view="tournaments"><span>Tournaments</span><small>Compete</small></button>
    </div>
    <section class="dash-block">
      <div class="dash-block-head"><span class="drawer-eyebrow">TIER PROGRESS</span><strong>${Math.round(progress.percent)}%</strong></div>
      <div class="dash-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress.percent)}"><span style="width:${progress.percent}%"></span></div>
      <p class="dash-note">${progress.next ? `${escapeHtml(progress.tier.name)} → ${escapeHtml(progress.next.name)}` : 'Top tier · Galaxy Legend'}</p>
    </section>
    <div class="drawer-cta-row">
      <button class="btn btn-primary btn-sm" type="button" data-book="ps5">Book a session</button>
      <button class="btn btn-glass btn-sm" type="button" data-open-full-hub>Open full hub</button>
    </div>
  `;
}

function qgMemberSince(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase();
}

function qgProfileView() {
  if (qgState.profileEditing) return qgProfileEditView();
  const user = currentUser;
  const progress = qgTierProgress(user.tier_points);
  const handle = user.username ? `@${user.username}` : `@${String(user.name).toLowerCase().replace(/\s+/g, '')}`;
  return `
    <section class="profile-card">
      <span class="profile-card-orbit" aria-hidden="true"></span>
      <div class="profile-card-head">
        <span class="profile-avatar-frame">
          <img src="${qgAvatarSrc(user.avatar)}" alt="${escapeHtml(user.name)}'s avatar">
          <span class="profile-avatar-ring" aria-hidden="true"></span>
        </span>
        <div class="profile-card-copy">
          <p class="mono-meta">PLAYER CARD</p>
          <h3>${escapeHtml(user.name)}</h3>
          <p class="profile-handle">${escapeHtml(handle)}</p>
          <span class="profile-tier-pill">${escapeHtml(String(user.membership_tier || 'Rookie').toUpperCase())}</span>
        </div>
      </div>
      <div class="profile-card-foot">
        <span>${escapeHtml(user.member_id)} · SINCE ${qgMemberSince(user.created_at)}</span>
        <button id="profileEditTrigger" class="profile-edit-trigger" type="button" data-profile-edit>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>
          Edit identity
        </button>
      </div>
    </section>
    ${qgState.profileNotice ? `<p class="profile-saved" role="status"><span aria-hidden="true">✓</span>${escapeHtml(qgState.profileNotice)}</p>` : ''}
    <section class="dash-block profile-milestone">
      <div class="dash-block-head"><span class="mono-meta">NEXT MILESTONE</span><strong>${Math.round(progress.percent)}%</strong></div>
      <div class="dash-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress.percent)}"><span style="width:${progress.percent}%"></span></div>
      <p class="dash-note">${progress.next ? `${escapeHtml(progress.tier.name)} → ${escapeHtml(progress.next.name)} · ${progress.remaining.toLocaleString()} XP to go` : 'Top tier · Galaxy Legend'}</p>
    </section>
    <div class="dash-stat-grid profile-stat-grid">
      <article><span>SESSIONS</span><strong>${Number(user.total_visits || 0)}</strong><small>${Number(user.hours_played || 0).toFixed(1)} hours played</small></article>
      <article><span>POINTS</span><strong>${Number(user.loyalty_points || 0).toLocaleString()}</strong><small>Ready to spend</small></article>
      <article><span>SPEND</span><strong>₹${Number(user.lifetime_spending || 0).toLocaleString()}</strong><small>Lifetime</small></article>
    </div>
    <div class="profile-actions">
      <button class="btn btn-primary btn-sm" type="button" data-book="ps5">Book a session</button>
      <button class="btn btn-glass btn-sm" type="button" data-drawer-view="bookings">My bookings</button>
    </div>
    <div class="profile-facts">
      <div><span>EMAIL</span><strong>${escapeHtml(user.email || '—')}</strong></div>
      <div><span>PHONE</span><strong>${escapeHtml(user.phone || '—')}</strong></div>
      <div><span>MEMBER ID</span><strong>${escapeHtml(user.member_id || '—')}</strong></div>
      <div><span>PLAYER SINCE</span><strong>${qgMemberSince(user.created_at)}</strong></div>
    </div>
    <p class="profile-managed-note">Name, email and phone stay with the lounge. Use Edit identity to change your @handle or avatar.</p>
  `;
}

function qgProfileEditView() {
  const user = currentUser;
  const avatar = qgState.profileAvatar || user.avatar || 'nova';
  const handle = user.username ? `@${user.username}` : '@your_handle';
  return `
    <section class="profile-intro profile-edit-intro">
      <p class="mono-meta">EDIT PLAYER CARD</p>
      <h3>Make it unmistakably yours.</h3>
      <p>Your handle and avatar travel with you — on your pass, tickets, bookings and the leaderboard.</p>
    </section>
    <form id="editProfileForm" class="drawer-form profile-edit-form" novalidate>
      <div class="profile-live-preview">
        <span class="profile-preview-avatar"><img id="profilePreviewAvatar" src="${qgAvatarSrc(avatar)}" alt=""></span>
        <div>
          <span class="mono-meta">LIVE PREVIEW</span>
          <strong id="profilePreviewName">${escapeHtml(user.name)}</strong>
          <small id="profilePreviewHandle">${escapeHtml(handle)}</small>
        </div>
      </div>
      <label>Username
        <input id="profileUsername" name="username" minlength="3" maxlength="18" pattern="[A-Za-z0-9_]{3,18}" autocomplete="username" aria-describedby="profileUsernameHint" required value="${escapeHtml(user.username || '')}">
        <small id="profileUsernameHint" class="field-hint">Your unique @handle. Changing it keeps your points and history.</small>
      </label>
      <fieldset class="avatar-picker">
        <legend>Pick your look</legend>
        <div class="avatar-picker-grid" role="radiogroup" aria-label="Choose an avatar">
          ${qgAvatarChoices(avatar, 'profile')}
        </div>
      </fieldset>
      <div class="profile-edit-actions">
        <button class="btn btn-primary btn-sm" type="submit" disabled>No changes yet</button>
        <button class="btn btn-outline btn-sm" type="button" data-profile-cancel>Cancel</button>
      </div>
      <p id="profileError" class="form-error" hidden></p>
    </form>
    <p class="profile-managed-note">Your name, email and phone are managed by the lounge. Only your handle and avatar change here.</p>
  `;
}

function qgStartProfileEdit() {
  if (!currentUser) return;
  qgState.profileAvatar = currentUser.avatar || 'nova';
  qgState.profileEditing = true;
  qgState.profileNotice = '';
  qgRenderView();
  requestAnimationFrame(() => {
    const input = qgById('profileUsername');
    if (!input) return;
    input.focus({ preventScroll: true });
    input.select();
  });
}

function qgCancelProfileEdit() {
  if (!qgState.profileEditing || qgState.profileSaving) return;
  qgState.profileEditing = false;
  qgRenderView();
  requestAnimationFrame(() => qgById('profileEditTrigger')?.focus({ preventScroll: true }));
}

function qgUpdateProfileDraft() {
  const form = qgById('editProfileForm');
  if (!form || !currentUser) return;
  const input = qgById('profileUsername');
  const hint = qgById('profileUsernameHint');
  const save = form.querySelector('button[type="submit"]');
  const cancel = form.querySelector('[data-profile-cancel]');
  if (!input || !hint) return;
  const raw = input.value.trim().toLowerCase();
  const avatar = qgState.profileAvatar || currentUser.avatar || 'nova';
  const previewHandle = qgById('profilePreviewHandle');
  const previewAvatar = qgById('profilePreviewAvatar');
  if (previewHandle) previewHandle.textContent = `@${raw || 'your_handle'}`;
  if (previewAvatar) previewAvatar.src = qgAvatarSrc(avatar);
  const currentUsername = String(currentUser.username || '').toLowerCase();
  const changed = raw !== currentUsername || avatar !== (currentUser.avatar || 'nova');
  const valid = /^[a-z0-9_]{3,18}$/.test(raw);
  const checking = /checking/i.test(hint.textContent);
  const taken = hint.classList.contains('is-taken');
  if (save) {
    save.disabled = qgState.profileSaving || !changed || !valid || checking || taken;
    save.textContent = qgState.profileSaving ? 'Saving…' : changed ? 'Save changes' : 'No changes yet';
  }
  if (cancel) cancel.disabled = qgState.profileSaving;
  form.classList.toggle('is-dirty', changed);
}

function qgBookingsView() {
  const active = currentBookings.filter((booking) => ['Confirmed', 'Checked-in'].includes(booking.status));
  const past = currentBookings.filter((booking) => !['Confirmed', 'Checked-in'].includes(booking.status));
  const card = (booking) => {
    const date = new Date(`${booking.booking_date}T00:00:00`);
    const valid = !Number.isNaN(date.getTime());
    return `
      <article class="drawer-booking">
        <div class="drawer-booking-date">
          <span>${valid ? date.toLocaleDateString('en-IN', { weekday: 'short' }) : '—'}</span>
          <strong>${valid ? date.getDate() : '—'}</strong>
          <span>${valid ? date.toLocaleDateString('en-IN', { month: 'short' }) : ''}</span>
        </div>
        <div class="drawer-booking-main">
          <strong>${escapeHtml(booking.hardware_name)}</strong>
          <span>${escapeHtml(booking.start_time)} · ${bookingDurationLabel(booking)}</span>
          <span class="status-pill status-${escapeHtml(String(booking.status).toLowerCase().replace(/\s+/g, '-'))}">${escapeHtml(booking.status)}</span>
        </div>
        <div class="drawer-booking-side">
          <strong>₹${Number(booking.final_amount).toFixed(0)}</strong>
          <div>
            ${['Confirmed', 'Checked-in'].includes(booking.status) ? `<button class="mini-btn" type="button" data-ticket="${escapeHtml(booking.id)}">Ticket</button>` : ''}
            ${booking.status === 'Confirmed' ? `<button class="mini-btn is-danger" type="button" data-cancel="${escapeHtml(booking.id)}">Cancel</button>` : ''}
          </div>
        </div>
      </article>
    `;
  };
  return `
    <section class="profile-intro">
      <p class="mono-meta">YOUR SESSIONS</p>
      <h3>${active.length ? `${active.length} up next` : 'Nothing booked yet'}</h3>
      <p>Your passes, times and suite details, all in one place.</p>
    </section>
    ${active.length ? `<div class="drawer-booking-list">${active.map(card).join('')}</div>` : `
      <div class="drawer-empty">
        <span aria-hidden="true">✦</span>
        <p>The suite is waiting. Pick a night and make it yours.</p>
        <button class="btn btn-primary btn-sm" type="button" data-book="ps5">Book a session</button>
      </div>
    `}
    ${past.length ? `<div class="drawer-section-label">PAST & CLOSED</div><div class="drawer-booking-list">${past.map(card).join('')}</div>` : ''}
  `;
}

function qgTournamentsView() {
  if (!qgState.tournaments) {
    if (!qgState.loadingTournaments) qgLoadTournaments();
    return '<p class="empty-state">Loading tournaments…</p>';
  }
  const { tournaments, leaderboard, rank } = qgState.tournaments;
  return `
    <section class="profile-intro">
      <p class="mono-meta">LOUNGE COMPETITION</p>
      <h3>Step into the bracket.</h3>
      <p>Registering adds <strong>+25 points</strong> to your pass. Entry fees are paid at the lounge.</p>
    </section>
    <div class="tournament-list">
      ${tournaments.map((tournament) => {
        const full = Number(tournament.entries) >= Number(tournament.capacity);
        return `
          <article class="tournament-card" style="--accent:${escapeHtml(tournament.accent)}">
            <div class="tournament-top">
              <span class="tournament-game">${escapeHtml(tournament.game)}</span>
              <span class="tournament-date">${escapeHtml(String(tournament.starts_at).slice(0, 10))}</span>
            </div>
            <h4>${escapeHtml(tournament.title)}</h4>
            <p>${escapeHtml(tournament.format)} · ${escapeHtml(tournament.prize)}</p>
            <div class="tournament-meta">
              <span>₹${Number(tournament.entry_fee)} entry</span>
              <span>${Number(tournament.entries)} / ${Number(tournament.capacity)} players</span>
            </div>
            <div class="tournament-meter"><span style="width:${Math.min(100, (Number(tournament.entries) / Number(tournament.capacity)) * 100)}%"></span></div>
            <button class="btn ${tournament.joined ? 'btn-glass' : 'btn-primary'} btn-sm" type="button"
              ${tournament.joined || full ? 'disabled' : `data-tournament-join="${escapeHtml(tournament.id)}"`}>
              ${tournament.joined ? 'You’re in' : full ? 'Full' : 'Register'}
            </button>
          </article>
        `;
      }).join('')}
    </div>
    <section class="dash-block leaderboard">
      <div class="dash-block-head"><span class="mono-meta">GALAXY LEADERBOARD</span><strong>YOU · #${Number(rank || '—')}</strong></div>
      ${leaderboard.map((member, index) => `
        <div class="leader-row">
          <span class="leader-rank">${String(index + 1).padStart(2, '0')}</span>
          <img src="${qgAvatarSrc(member.avatar)}" alt="">
          <div><strong>@${escapeHtml(member.username || 'player')}</strong><small>${escapeHtml(member.membership_tier)}</small></div>
          <span>${Number(member.tier_points).toLocaleString()} XP</span>
        </div>
      `).join('')}
    </section>
  `;
}

async function qgLoadTournaments() {
  if (qgState.loadingTournaments) return;
  qgState.loadingTournaments = true;
  try {
    qgState.tournaments = await request('/tournaments');
    if (qgState.view === 'tournaments' && !qgById('playerDrawer')?.hidden) qgRenderView();
  } catch (error) {
    qgState.tournaments = null;
    if (qgState.view === 'tournaments') {
      const container = qgById('drawerView');
      if (container) container.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    }
  } finally {
    qgState.loadingTournaments = false;
  }
}

function qgRenderGames() {
  const rail = qgById('gameRail');
  if (!rail) return;
  rail.innerHTML = QG_GAMES.map((game) => `
    <article class="game-card" style="--accent:${game.accent};--accent-2:${game.accent2}">
      <div class="game-poster">
        <span class="game-no">${escapeHtml(game.numeral)}</span>
        <span class="game-genre">${escapeHtml(game.genre)}</span>
        <span class="game-emblem">${QG_GLYPHS[game.glyph] || QG_GLYPHS.ring}</span>
        <div class="game-poster-content">
          <h3 class="game-title">${escapeHtml(game.title)}<em>${escapeHtml(game.numeral)}</em></h3>
          <p>${escapeHtml(game.note)}</p>
        </div>
        <div class="game-poster-footer">
          <span class="game-platform">PS5</span>
          <button class="game-book" type="button" data-book="ps5" aria-label="Reserve the PS5 suite for ${escapeHtml(game.title)}">Reserve <span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </article>
  `).join('');
  rail.addEventListener('scroll', qgUpdateGameProgress, { passive: true });
  window.addEventListener('resize', qgUpdateGameProgress);
  qgUpdateGameProgress();
}

function qgUpdateGameProgress() {
  const rail = qgById('gameRail');
  const bar = qgById('gameProgress');
  if (!rail || !bar) return;
  const max = rail.scrollWidth - rail.clientWidth;
  bar.style.width = `${max > 0 ? Math.min(100, (rail.scrollLeft / max) * 100) : 100}%`;
  const previous = qgById('gamePrev');
  const next = qgById('gameNext');
  if (previous) previous.disabled = rail.scrollLeft < 8;
  if (next) next.disabled = rail.scrollLeft > max - 8;
}

function qgScrollGames(direction) {
  const rail = qgById('gameRail');
  if (!rail) return;
  const card = rail.querySelector('.game-card');
  const distance = card ? card.getBoundingClientRect().width + 22 : rail.clientWidth * 0.7;
  rail.scrollBy({ left: distance * direction, behavior: 'smooth' });
}

function qgRenderJourney() {
  const user = currentUser;
  const xp = Number(user?.tier_points || 0);
  const points = Number(user?.loyalty_points || 0);
  const progress = qgTierProgress(xp);
  const nodes = document.querySelectorAll('#tierPath .tier-node');
  nodes.forEach((node, index) => {
    node.classList.toggle('is-current', Boolean(user) && index === progress.index);
    node.classList.toggle('is-done', Boolean(user) && index < progress.index);
  });
  const label = qgById('journeyTierLabel');
  if (label) label.textContent = user ? String(progress.tier.name).toUpperCase() : 'GUEST';
  const xpValue = qgById('journeyXpValue');
  if (xpValue) xpValue.textContent = `${xp.toLocaleString()} XP`;
  const hint = qgById('journeyHint');
  if (hint) {
    hint.textContent = !user
      ? 'Sign in to see your live progress.'
      : progress.next ? `${progress.remaining.toLocaleString()} XP to ${progress.next.name}.` : 'Top tier reached. Galaxy Legend.';
  }
  const meter = qgById('journeyMeter');
  if (meter) meter.style.width = `${user ? progress.percent : 0}%`;
  const meterTrack = document.querySelector('.journey-meter');
  if (meterTrack) meterTrack.setAttribute('aria-valuenow', String(Math.round(user ? progress.percent : 0)));
  const pointsValue = qgById('journeyPointsValue');
  if (pointsValue) pointsValue.textContent = points.toLocaleString();
  const streak = qgById('journeyStreakValue');
  if (streak) streak.textContent = `${Number(user?.total_visits || 0)} nights`;
  const visits = Number(user?.total_visits || 0);
  const done = [visits >= 1, visits >= 5, Boolean(currentVouchers.length)];
  const cards = document.querySelectorAll('#questList .quest-card');
  cards.forEach((card, index) => {
    card.classList.toggle('is-done', Boolean(user) && done[index]);
    const check = card.querySelector('.quest-check');
    if (check) check.textContent = user && done[index] ? '✓' : '○';
  });
  const count = qgById('questCount');
  if (count) count.textContent = `${user ? done.filter(Boolean).length : 0} / 3`;
}

function qgSyncHeader() {
  const button = qgById('memberMenuButton');
  const authButton = qgById('authButton');
  const headerUser = qgById('headerUser');
  if (!button || !authButton || !headerUser) return;
  if (currentUser) {
    button.hidden = false;
    button.setAttribute('aria-label', `Open ${currentUser.username ? `@${currentUser.username}` : currentUser.name}'s player menu`);
    const image = qgById('headerAvatar');
    if (image) image.src = qgAvatarSrc(currentUser.avatar);
    headerUser.textContent = currentUser.username ? `@${currentUser.username}` : currentUser.name;
    headerUser.hidden = false;
    authButton.hidden = true;
  } else {
    button.hidden = true;
    headerUser.hidden = true;
    authButton.hidden = false;
    authButton.textContent = 'Sign in';
  }
  if (qgState.userId !== (currentUser?.id || null)) {
    qgState.userId = currentUser?.id || null;
    qgState.tournaments = null;
  }
  qgRenderJourney();
}

function qgRefresh() {
  qgSyncHeader();
  qgRenderJourney();
  if (currentUser && qgById('playerDrawer') && !qgById('playerDrawer').hidden) {
    qgRenderDrawerHeader();
    qgRenderView();
  }
}

function qgDebounceUsername(input, hint) {
  if (!input || !hint) return;
  window.clearTimeout(input._qgTimer);
  const raw = input.value.trim().toLowerCase();
  if (!raw) {
    hint.textContent = '3–18 letters, numbers or underscores.';
    hint.className = 'field-hint';
    qgUpdateProfileDraft();
    return;
  }
  if (!/^[a-z0-9_]{3,18}$/.test(raw)) {
    hint.textContent = 'Usernames use 3–18 letters, numbers, or underscores.';
    hint.className = 'field-hint is-taken';
    qgUpdateProfileDraft();
    return;
  }
  if (currentUser && raw === String(currentUser.username || '').toLowerCase()) {
    hint.textContent = 'This is your current username.';
    hint.className = 'field-hint is-ok';
    qgUpdateProfileDraft();
    return;
  }
  hint.textContent = 'Checking availability…';
  hint.className = 'field-hint';
  qgUpdateProfileDraft();
  input._qgTimer = window.setTimeout(async () => {
    try {
      const result = await fetch(`/api/username-available?username=${encodeURIComponent(raw)}`).then((response) => response.json());
      if (input.value.trim().toLowerCase() !== raw) return;
      if (result.available) {
        hint.textContent = `@${raw} is yours.`;
        hint.className = 'field-hint is-ok';
      } else {
        hint.textContent = `@${raw} is taken${result.suggestion ? ` — try @${result.suggestion}` : ''}.`;
        hint.className = 'field-hint is-taken';
      }
    } catch {
      hint.textContent = 'Availability check unavailable. You can still try saving.';
      hint.className = 'field-hint';
    }
    qgUpdateProfileDraft();
  }, 420);
}

async function qgSaveProfile(event) {
  event.preventDefault();
  if (!currentUser || qgState.profileSaving) return;
  const form = event.target;
  const input = form.elements.username;
  const errorNode = qgById('profileError');
  const hint = qgById('profileUsernameHint');
  if (!input || !errorNode) return;
  errorNode.hidden = true;
  const username = input.value.trim().toLowerCase();
  const avatar = qgState.profileAvatar || currentUser.avatar || 'nova';
  if (!/^[a-z0-9_]{3,18}$/.test(username)) {
    errorNode.textContent = 'Usernames use 3–18 letters, numbers, or underscores.';
    errorNode.hidden = false;
    input.focus({ preventScroll: true });
    return;
  }
  if (username === String(currentUser.username || '').toLowerCase() && avatar === (currentUser.avatar || 'nova')) {
    qgCancelProfileEdit();
    return;
  }
  qgState.profileSaving = true;
  qgUpdateProfileDraft();
  try {
    const result = await request('/me/profile', {
      method: 'POST',
      body: JSON.stringify({ username, avatar })
    });
    qgState.profileSaving = false;
    qgState.profileAvatar = result.user.avatar;
    qgState.profileEditing = false;
    qgState.profileNotice = 'Player card updated. Your new look is live.';
    setLoggedIn(result.user);
    renderAccount();
    showMessage(`Saved. You are now @${result.user.username}.`);
    requestAnimationFrame(() => qgById('profileEditTrigger')?.focus({ preventScroll: true }));
  } catch (error) {
    qgState.profileSaving = false;
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    if (hint && /taken/i.test(error.message)) {
      hint.textContent = error.message;
      hint.className = 'field-hint is-taken';
    }
    qgUpdateProfileDraft();
    if (/taken/i.test(error.message)) {
      input.focus({ preventScroll: true });
      input.select();
    }
  }
}

async function qgJoinTournament(id, button) {
  if (!button || button.disabled) return;
  button.disabled = true;
  button.textContent = 'Registering…';
  try {
    const result = await request(`/tournaments/${encodeURIComponent(id)}/join`, { method: 'POST' });
    showMessage(`Registered. +${result.bonus} points added to your pass.`);
    qgState.tournaments = null;
    await refreshAccount();
    await qgLoadTournaments();
  } catch (error) {
    showMessage(error.message, true);
    button.disabled = false;
    button.textContent = 'Register';
  }
}

function qgWire() {
  qgById('memberMenuButton')?.addEventListener('click', () => openDrawer('dashboard'));
  qgById('journeyCta')?.addEventListener('click', () => (currentUser ? openDrawer('dashboard') : showAuth()));
  qgById('journeyOpenDash')?.addEventListener('click', () => (currentUser ? openDrawer('dashboard') : showAuth()));
  qgById('gamePrev')?.addEventListener('click', () => qgScrollGames(-1));
  qgById('gameNext')?.addEventListener('click', () => qgScrollGames(1));
  qgById('registerUsername')?.addEventListener('input', (event) => qgDebounceUsername(event.target, qgById('usernameStatus')));

  document.addEventListener('click', async (event) => {
    const viewButton = event.target.closest('[data-drawer-view]');
    if (viewButton) return qgShowView(viewButton.dataset.drawerView);

    if (event.target.closest('[data-profile-edit]')) return qgStartProfileEdit();
    if (event.target.closest('[data-profile-cancel]')) return qgCancelProfileEdit();

    if (event.target.closest('[data-drawer-close]')) return closeDrawer();

    const avatarChoice = event.target.closest('[data-avatar-choice]');
    if (avatarChoice) {
      const context = avatarChoice.dataset.avatarChoice;
      const avatar = avatarChoice.dataset.avatar;
      const grid = avatarChoice.closest('.avatar-picker-grid');
      grid?.querySelectorAll('[data-avatar-choice]').forEach((button) => {
        const selected = button === avatarChoice;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-checked', String(selected));
      });
      if (context === 'register') {
        const input = qgById('registerAvatar');
        if (input) input.value = avatar;
      } else {
        qgState.profileAvatar = avatar;
        qgUpdateProfileDraft();
      }
      return;
    }

    if (event.target.closest('[data-open-full-hub]')) {
      closeDrawer();
      return showAccount();
    }

    const joinButton = event.target.closest('[data-tournament-join]');
    if (joinButton) return qgJoinTournament(joinButton.dataset.tournamentJoin, joinButton);

    if (event.target.closest('#drawerLogout')) {
      try {
        await request('/auth/logout', { method: 'POST' });
        setLoggedOut();
        closeDrawer();
        showMessage('You have signed out.');
      } catch (error) {
        showMessage(error.message, true);
      }
    }
  });

  document.addEventListener('submit', (event) => {
    if (event.target.id === 'editProfileForm') qgSaveProfile(event);
  });

  document.addEventListener('input', (event) => {
    if (event.target.id === 'profileUsername') {
      qgUpdateProfileDraft();
      qgDebounceUsername(event.target, qgById('profileUsernameHint'));
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !qgById('playerDrawer')?.hidden) closeDrawer();
  });
}

let qgScrollFrame = 0;

function qgUpdateScrollEffects() {
  qgScrollFrame = 0;
  const header = document.querySelector('.qg-header');
  const progress = qgById('scrollProgress');
  const scrolled = window.scrollY;
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  header?.classList.toggle('is-scrolled', scrolled > 18);
  if (progress) progress.style.width = `${scrollable > 0 ? Math.min(100, (scrolled / scrollable) * 100) : 0}%`;

  const links = Array.from(document.querySelectorAll('.site-nav a[href^="#"]'));
  const sections = links
    .map((link) => ({ link, section: document.querySelector(link.getAttribute('href')) }))
    .filter((item) => item.section);
  const reference = window.innerHeight * 0.36;
  let current = null;
  sections.forEach((item) => {
    if (item.section.getBoundingClientRect().top <= reference) current = item.link;
  });
  links.forEach((link) => link.classList.toggle('is-current', link === current));

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('[data-parallax]').forEach((item) => {
    const rect = item.getBoundingClientRect();
    const speed = Number(item.dataset.parallax) || 0;
    const offset = (rect.top + rect.height / 2 - window.innerHeight / 2) * speed;
    item.style.setProperty('--parallax-y', `${Math.max(-18, Math.min(18, offset)).toFixed(2)}px`);
  });
}

function qgInitMotion() {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealItems = Array.from(document.querySelectorAll('[data-reveal]'));

  if (!reduceMotion) document.documentElement.classList.add('motion-ready');

  if (!reduceMotion && 'IntersectionObserver' in window) {
    const revealer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealItems.forEach((item) => revealer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add('is-visible'));
  }

  const heroVisual = document.querySelector('.hero-visual');
  if (heroVisual && !reduceMotion && window.matchMedia('(pointer: fine)').matches) {
    heroVisual.addEventListener('pointermove', (event) => {
      const rect = heroVisual.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      heroVisual.style.setProperty('--hero-mx', `${(x * 8).toFixed(2)}px`);
      heroVisual.style.setProperty('--hero-my', `${(y * 8).toFixed(2)}px`);
    });
    heroVisual.addEventListener('pointerleave', () => {
      heroVisual.style.setProperty('--hero-mx', '0px');
      heroVisual.style.setProperty('--hero-my', '0px');
    });
  }

  const requestUpdate = () => {
    if (!qgScrollFrame) qgScrollFrame = requestAnimationFrame(qgUpdateScrollEffects);
  };
  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', requestUpdate);
  qgUpdateScrollEffects();
}

function qgInitialize() {
  qgWire();
  qgRenderGames();
  qgRenderJourney();
  qgSyncHeader();
  qgInitMotion();
  document.documentElement.classList.add('qg-ready');
}

window.qgExperience = {
  openDrawer,
  closeDrawer,
  refresh: qgRefresh,
  syncHeader: qgSyncHeader
};

qgInitialize();
