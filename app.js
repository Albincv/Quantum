const API = '/api';
const TOKEN_KEY = 'quantum-galaxy-session';
const PS5_RATES = { 1: 200, 2: 300, 3: 360, 4: 400 };
const VR_RATE_PER_20_MINUTES = 100;

let token = localStorage.getItem(TOKEN_KEY) || '';
let currentUser = null;
let currentBookings = [];
let currentVouchers = [];
let currentLedger = [];
let currentPromotions = [];
let membershipTiers = [];
let membershipRewards = [];
let staffRewards = [];
let staffRewardStats = [];
let currentLookupMember = null;
let staffPromoCodes = [];
let staffPromotions = [];
let selectedTime = '';
let appliedPromo = null;
let bookingStep = 'date';
let bookingSlotRequestId = 0;
let pendingBooking = null;
let pendingBookingSelection = null;
let qrObjectUrl = '';
let bookingQrObjectUrl = '';

const byId = (id) => document.getElementById(id);
const bookingType = byId('bookingType');
const playerCount = byId('playerCount');
const durationSelect = byId('bookingDuration');
const bookingDate = byId('bookingDate');
const slotGrid = byId('slotGrid');
const bookingDateStep = byId('bookingDateStep');
const bookingTimeStep = byId('bookingTimeStep');
const bookingPromoCode = byId('bookingPromoCode');

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API}${path}`, { ...options, headers });
  let payload = {};
  try {
    payload = await response.json();
  } catch (error) {
    if (response.ok) throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
  return payload;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysToLocalDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateString(date);
}

function formatTimeSlot(value) {
  const [hour, minute] = value.split(':').map(Number);
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function formatBookingDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  });
}

function formatBookingTimeRange(booking) {
  const [hour, minute] = booking.start_time.split(':').map(Number);
  const start = hour * 60 + minute;
  const end = start + Math.round(Number(booking.duration_hours) * 60);
  const endTime = `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  return `${formatTimeSlot(booking.start_time)}–${formatTimeSlot(endTime)}`;
}

function showMessage(message, isError = false) {
  const node = byId('siteMessage');
  node.textContent = message;
  node.classList.toggle('error', isError);
  node.classList.add('visible');
  window.clearTimeout(showMessage.timer);
  showMessage.timer = window.setTimeout(() => node.classList.remove('visible'), 4500);
}

function openModal(id) {
  const modal = byId(id);
  modal.hidden = false;
  requestAnimationFrame(() => modal.classList.add('active'));
}

function closeModal(id) {
  const modal = byId(id);
  modal.classList.remove('active');
  window.setTimeout(() => { modal.hidden = true; }, 180);
}

function showAuth(mode = 'login') {
  window.qgExperience?.closeDrawer?.();
  setAuthMode(mode);
  openModal('authModal');
}

function setAuthMode(mode) {
  const registering = mode === 'register';
  byId('loginForm').hidden = registering;
  byId('registerForm').hidden = !registering;
  document.querySelectorAll('[data-auth-tab]').forEach((button) => {
    button.classList.toggle('active', button.dataset.authTab === mode);
  });
  byId('authTitle').textContent = registering ? 'Create your account' : 'Sign in to continue';
}

function setLoggedIn(user) {
  currentUser = user;
  document.body.classList.toggle('staff-mode', user.role === 'staff');
  byId('authButton').textContent = 'Sign out';
  byId('authButton').hidden = true;
  byId('headerUser').textContent = user.username ? `@${user.username}` : user.name;
  byId('headerUser').hidden = false;
  byId('accountNav').hidden = user.role === 'staff';
  byId('staffNav').hidden = user.role !== 'staff';
  const menuButton = byId('memberMenuButton');
  const headerAvatar = byId('headerAvatar');
  if (menuButton) {
    menuButton.hidden = false;
    menuButton.setAttribute('aria-label', `Open ${user.username ? `@${user.username}` : user.name}'s player menu`);
  }
  if (headerAvatar) headerAvatar.src = `/assets/avatars/${user.avatar || 'nova'}.jpg`;
  window.qgExperience?.syncHeader?.();
}

function setLoggedOut() {
  currentUser = null;
  currentBookings = [];
  currentVouchers = [];
  currentLedger = [];
  currentPromotions = [];
  membershipTiers = [];
  membershipRewards = [];
  currentLookupMember = null;
  token = '';
  localStorage.removeItem(TOKEN_KEY);
  document.body.classList.remove('staff-mode');
  byId('authButton').textContent = 'Sign in';
  byId('authButton').hidden = false;
  byId('headerUser').hidden = true;
  byId('accountNav').hidden = true;
  byId('staffNav').hidden = true;
  byId('memberMenuButton').hidden = true;
  window.qgExperience?.closeDrawer?.();
  byId('accountSection').hidden = true;
  byId('staffSection').hidden = true;
  byId('walkinResult').hidden = true;
  byId('walkinResult').replaceChildren();
  byId('memberLookupResult').hidden = true;
  byId('memberLookupResult').replaceChildren();
  byId('memberLookupQuery').value = '';
  byId('bonusForm').hidden = true;
  byId('bonusForm').reset();
  ['memberQr', 'passCardQr', 'drawerPassQr'].forEach((id) => {
    const image = byId(id);
    if (!image) return;
    image.hidden = true;
    image.removeAttribute('src');
  });
  if (byId('passQrFallback')) byId('passQrFallback').hidden = false;
  if (qrObjectUrl) URL.revokeObjectURL(qrObjectUrl);
  qrObjectUrl = '';
  if (bookingQrObjectUrl) URL.revokeObjectURL(bookingQrObjectUrl);
  bookingQrObjectUrl = '';
  byId('bookingTicketQr').removeAttribute('src');
  byId('bookingTicketQr').hidden = true;
  byId('bookingTicketQrPlaceholder').hidden = false;
}

async function finishAuthentication(result) {
  token = result.token;
  localStorage.setItem(TOKEN_KEY, token);
  await refreshAccount();
  closeModal('authModal');
  showMessage(`Signed in as ${currentUser.name}.`);
  if (currentUser.role === 'staff') {
    pendingBooking = null;
    pendingBookingSelection = null;
    showStaff();
  } else if (pendingBooking) {
    const type = pendingBooking;
    const selection = pendingBookingSelection;
    pendingBooking = null;
    pendingBookingSelection = null;
    openBooking(type, selection);
  }
}

async function refreshAccount() {
  const [profile, bookings, ledger] = await Promise.all([
    request('/me'),
    request('/me/bookings'),
    request('/me/ledger')
  ]);
  setLoggedIn(profile.user);
  currentBookings = bookings;
  currentVouchers = profile.vouchers;
  currentLedger = ledger;
  currentPromotions = profile.promotions || [];
  membershipTiers = profile.tiers;
  membershipRewards = profile.rewards;
  if (currentUser.role === 'staff') {
    byId('accountSection').hidden = true;
    await loadStaffDesk();
  } else {
    byId('staffSection').hidden = true;
    renderAccount();
  }
}

function renderAccount() {
  if (!currentUser) return;
  byId('memberName').textContent = currentUser.name;
  byId('memberUsername').textContent = currentUser.username ? `@${currentUser.username}` : '';
  byId('memberId').textContent = currentUser.member_id;
  byId('memberTierBadge').textContent = String(currentUser.membership_tier).toUpperCase();
  byId('memberPoints').textContent = Number(currentUser.loyalty_points).toLocaleString();
  byId('memberXp').textContent = Number(currentUser.tier_points).toLocaleString();
  const tierIndex = Math.max(0, membershipTiers.findIndex((tier) => tier.name === currentUser.membership_tier));
  const tier = membershipTiers[tierIndex];
  const nextTier = membershipTiers[tierIndex + 1];
  const tierPoints = Number(currentUser.tier_points);
  const progress = nextTier
    ? Math.max(0, Math.min(100, ((tierPoints - tier.min) / (nextTier.min - tier.min)) * 100))
    : 100;
  byId('progressTier').textContent = tier.name;
  byId('progressTarget').textContent = nextTier ? `${nextTier.min - tierPoints} XP to ${nextTier.name}` : 'MAX LEVEL';
  byId('tierProgress').style.width = `${progress}%`;
  byId('tierProgress').parentElement.setAttribute('aria-valuenow', String(Math.round(progress)));
  byId('progressCopy').textContent = nextTier
    ? `${tierPoints.toLocaleString()} / ${nextTier.min} lifetime XP · earn 10 XP and 10 reward points per completed hour. Spending reward points never lowers your tier.`
    : `${tierPoints.toLocaleString()} lifetime XP · you have reached the top tier.`;
  byId('tierPerks').innerHTML = tier.perks.map((perk) => `<li>${escapeHtml(perk)}</li>`).join('');
  const memberSinceDate = currentUser.created_at ? new Date(`${String(currentUser.created_at).slice(0, 10)}T00:00:00`) : null;
  const memberSince = memberSinceDate && !Number.isNaN(memberSinceDate.getTime())
    ? memberSinceDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase()
    : '—';
  const handleLabel = currentUser.username ? `@${currentUser.username}` : currentUser.name;
  if (byId('hubSubtitle')) byId('hubSubtitle').textContent = `${handleLabel} · ${String(tier.name).toUpperCase()} · MEMBER SINCE ${memberSince}`;
  if (byId('hubBookingCount')) byId('hubBookingCount').textContent = String(currentBookings.filter((booking) => ['Confirmed', 'Checked-in'].includes(booking.status)).length);
  if (byId('passModalName')) {
    byId('passModalName').textContent = currentUser.name;
    byId('passModalHandle').textContent = handleLabel;
    byId('passModalTier').textContent = String(tier.name).toUpperCase();
    byId('passModalId').textContent = currentUser.member_id;
    byId('passModalPoints').textContent = Number(currentUser.loyalty_points).toLocaleString();
    byId('passModalXp').textContent = tierPoints.toLocaleString();
    byId('passModalSince').textContent = memberSince;
    byId('passModalTarget').textContent = nextTier ? `${nextTier.min - tierPoints} XP to ${nextTier.name}` : 'MAX LEVEL';
    byId('passModalProgress').style.width = `${progress}%`;
    byId('passModalPerks').innerHTML = tier.perks.map((perk) => `<li>${escapeHtml(perk)}</li>`).join('');
  }
  byId('memberStats').innerHTML = [
    { value: Number(currentUser.total_visits).toLocaleString(), label: 'Sessions completed' },
    { value: Number(currentUser.hours_played).toFixed(1), label: 'Hours played' },
    { value: `₹${Number(currentUser.lifetime_spending).toLocaleString()}`, label: 'Lifetime spend' }
  ].map((stat) => `<article class="member-stat"><strong>${escapeHtml(stat.value)}</strong><span>${escapeHtml(stat.label)}</span></article>`).join('');
  renderAchievements();
  renderRewards();
  renderVouchers();
  renderMemberPromotions();
  renderLedger();
  renderBookings();
  loadMemberQr().catch((error) => showMessage(error.message, true));
  window.qgExperience?.refresh?.();
}

function renderAchievements() {
  const visits = Number(currentUser.total_visits);
  const hours = Number(currentUser.hours_played);
  const achievements = [
    { name: 'First session', detail: 'Complete your first booking', earned: visits >= 1 },
    { name: 'Regular', detail: 'Complete 5 sessions', earned: visits >= 5 },
    { name: 'Veteran', detail: 'Complete 10 sessions', earned: visits >= 10 },
    { name: 'Time traveler', detail: 'Play for 5 hours', earned: hours >= 5 }
  ];
  byId('achievementList').innerHTML = achievements.map((achievement) => `
    <span class="achievement ${achievement.earned ? 'earned' : ''}" title="${escapeHtml(achievement.detail)}">
      <span>${achievement.earned ? '★' : '☆'}</span>${escapeHtml(achievement.name)}
    </span>
  `).join('');
}

function renderRewards() {
  const points = Number(currentUser.loyalty_points);
  byId('rewardList').innerHTML = membershipRewards.map((reward) => `
    <article class="reward-card">
      <div class="reward-info">
        <h4>${escapeHtml(reward.label)}</h4>
        <p class="muted">${Number(reward.cost).toLocaleString()} points</p>
        <p class="reward-details">${escapeHtml(reward.details)}</p>
        <p class="reward-hint">${reward.claimed
          ? 'Already claimed. Each reward is available once per member.'
          : points >= reward.cost
            ? 'Ready to claim. Your voucher expires in 90 days.'
          : `Earn ${(reward.cost - points).toLocaleString()} more points to unlock.`}</p>
      </div>
      <button class="btn btn-outline btn-sm" type="button" data-reward="${escapeHtml(reward.id)}"
        aria-label="Claim ${escapeHtml(reward.label)}"
        ${reward.claimed || points < reward.cost ? 'disabled' : ''}>${reward.claimed ? 'Claimed' : 'Claim reward'}</button>
    </article>
  `).join('');
}

function renderVouchers() {
  byId('voucherList').innerHTML = currentVouchers.length
    ? currentVouchers.map((voucher) => `
      <article class="ledger-row">
        <div>
          <strong>${escapeHtml(voucher.label)}</strong>
          <span>Code ${escapeHtml(voucher.code || '—')} · ${Number(voucher.cost).toLocaleString()} points</span>
          <p class="voucher-howto">${voucher.status === 'Open'
            ? `Show this code to staff by ${escapeHtml(voucher.expires_at || 'its expiry date')}.`
            : `${escapeHtml(voucher.status)}${voucher.used_at ? ` · ${escapeHtml(voucher.used_at)}` : ''}`}</p>
        </div>
        <span class="voucher-status voucher-${escapeHtml(String(voucher.status).toLowerCase())}">${escapeHtml(voucher.status)}</span>
      </article>
    `).join('')
    : '<p class="empty-state">Claim a reward with your points and its voucher will appear here.</p>';
}

function renderMemberPromotions() {
  const container = byId('memberPromotions');
  container.innerHTML = currentPromotions.length
    ? currentPromotions.map((promotion) => `
      <article class="member-promotion">
        <p class="card-kicker">LOUNGE UPDATE</p>
        <h4>${escapeHtml(promotion.title)}</h4>
        <p>${escapeHtml(promotion.message)}</p>
      </article>
    `).join('')
    : '<p class="empty-state">No new offers today. Check back soon.</p>';
}

function renderLedger() {
  byId('ledgerList').innerHTML = currentLedger.length
    ? currentLedger.slice(0, 10).map((entry) => `
      <article class="ledger-row">
        <div>
          <strong>${escapeHtml(entry.reason)}</strong>
          <span>${escapeHtml(entry.created_at)}${entry.actor_name ? ` · Staff: ${escapeHtml(entry.actor_name)}` : ''}</span>
        </div>
        <strong class="${Number(entry.points) < 0 ? 'points-negative' : 'points-positive'}">
          ${Number(entry.xp_delta) ? `${Number(entry.xp_delta) > 0 ? '+' : ''}${Number(entry.xp_delta)} XP` : ''}
          ${Number(entry.xp_delta) && Number(entry.points) ? ' · ' : ''}
          ${Number(entry.points) ? `${Number(entry.points) > 0 ? '+' : ''}${Number(entry.points)} pts` : ''}
        </strong>
      </article>
    `).join('')
    : '<p class="empty-state">Complete a session to start your progress.</p>';
}

async function loadMemberQr() {
  const response = await fetch(`${API}/me/qr`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) throw new Error('Could not load your membership QR code.');
  const blob = await response.blob();
  if (qrObjectUrl) URL.revokeObjectURL(qrObjectUrl);
  qrObjectUrl = URL.createObjectURL(blob);
  ['memberQr', 'passCardQr', 'drawerPassQr'].forEach((id) => {
    const image = byId(id);
    if (!image) return;
    image.src = qrObjectUrl;
    image.hidden = false;
  });
  const fallback = byId('passQrFallback');
  if (fallback) fallback.hidden = true;
}

async function loadBookingTicketQr(booking) {
  const placeholder = byId('bookingTicketQrPlaceholder');
  const image = byId('bookingTicketQr');
  placeholder.textContent = 'Preparing your QR pass…';
  placeholder.hidden = false;
  image.hidden = true;
  const response = await fetch(`${API}/me/bookings/${encodeURIComponent(booking.id)}/qr`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    const payload = await response.json();
    throw new Error(payload.error || 'Could not load the booking QR code.');
  }
  const blob = await response.blob();
  if (bookingQrObjectUrl) URL.revokeObjectURL(bookingQrObjectUrl);
  bookingQrObjectUrl = URL.createObjectURL(blob);
  image.src = bookingQrObjectUrl;
  image.alt = `QR code for booking ${booking.booking_reference}`;
  image.hidden = false;
  placeholder.hidden = true;
}

function bookingDurationLabel(booking) {
  if (booking.hardware_id === 'vr') {
    return `${Math.round(Number(booking.duration_hours) * 60)} minutes`;
  }
  return `${Number(booking.duration_hours)} hour${Number(booking.duration_hours) === 1 ? '' : 's'}`;
}

function renderBookings() {
  const container = byId('bookingList');
  if (!currentBookings.length) {
    container.innerHTML = '<p class="empty-state">You do not have any bookings yet.</p>';
    return;
  }
  container.innerHTML = currentBookings.map((booking) => `
    <article class="booking-item">
      <div>
        <p class="card-kicker">${escapeHtml(booking.booking_reference)}</p>
        <h3>${escapeHtml(booking.hardware_name)}</h3>
        <p class="muted">${escapeHtml(booking.booking_date)} at ${escapeHtml(booking.start_time)} · ${bookingDurationLabel(booking)}</p>
        <p class="booking-meta">${escapeHtml(booking.session_type)} · ${escapeHtml(booking.status)}</p>
      </div>
      <div class="booking-side">
        <strong>₹${Number(booking.final_amount).toFixed(0)}</strong>
        <div class="booking-actions">
          ${['Confirmed', 'Checked-in'].includes(booking.status) ? `<button class="btn btn-outline btn-sm" type="button" data-ticket="${escapeHtml(booking.id)}">View ticket</button>` : ''}
          ${booking.status === 'Confirmed' ? `<button class="btn btn-outline btn-sm" type="button" data-cancel="${escapeHtml(booking.id)}">Cancel</button>` : ''}
        </div>
      </div>
    </article>
  `).join('');
}

async function redeemReward(id, button) {
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    const result = await request('/rewards/redeem', {
      method: 'POST',
      body: JSON.stringify({ reward_id: id })
    });
    await refreshAccount();
    showMessage(`${result.voucher.label} added to your vouchers.`);
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function wireExperienceSlider() {
  const slider = byId('experienceSlider');
  if (!slider) return;
  const headline = byId('experienceSlide');
  const overline = byId('experienceSlideOverline');
  const caption = byId('experienceSlideCaption');
  const counter = byId('experienceCounter');
  const controls = Array.from(slider.querySelectorAll('[data-experience-slide]'));
  const previousButton = byId('experiencePrevious');
  const nextButton = byId('experienceNext');
  const autoplayButton = byId('experienceAutoplay');
  const messages = [
    { before: 'A room that’s ', highlight: 'yours', after: '.', overline: '01 — YOUR SESSION', caption: 'One setup, one group, one session at a time. No queue behind you, no strangers in your night.' },
    { before: 'The ', highlight: 'details', after: ' matter.', overline: '02 — THE DETAILS', caption: 'Immersive sound, a big screen and a space designed to disappear around you.' },
    { before: 'Come as you ', highlight: 'are', after: '.', overline: '03 — YOUR PEOPLE', caption: 'Bring your people, settle in, and let the night take its time.' },
    { before: 'Stay for the ', highlight: 'afterglow', after: '.', overline: '04 — THE AFTERGLOW', caption: 'The café keeps pouring until midnight. The best part is what happens after the game.' }
  ];
  let activeIndex = 0;
  let intervalId = 0;
  let manuallyPaused = false;
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

  const showSlide = (index) => {
    activeIndex = (index + messages.length) % messages.length;
    const message = messages[activeIndex];
    const accent = document.createElement('span');
    accent.className = 'promise-highlight';
    accent.textContent = message.highlight;
    headline.classList.add('is-changing');
    headline.replaceChildren(document.createTextNode(message.before), accent, document.createTextNode(message.after));
    overline.textContent = message.overline;
    caption.textContent = message.caption;
    counter.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(messages.length).padStart(2, '0')}`;
    controls.forEach((button, buttonIndex) => {
      button.setAttribute('aria-pressed', String(buttonIndex === activeIndex));
    });
    window.requestAnimationFrame(() => headline.classList.remove('is-changing'));
  };
  const stopAutoplay = () => {
    window.clearInterval(intervalId);
    intervalId = 0;
  };
  const syncAutoplayButton = () => {
    const motionDisabled = motionPreference.matches;
    autoplayButton.disabled = motionDisabled;
    autoplayButton.textContent = motionDisabled ? 'Motion off' : manuallyPaused ? 'Play' : 'Pause';
    autoplayButton.setAttribute('aria-label', motionDisabled ? 'Message rotation is off because reduced motion is enabled' : manuallyPaused ? 'Play message rotation' : 'Pause message rotation');
    autoplayButton.setAttribute('aria-pressed', String(manuallyPaused));
  };
  const startAutoplay = () => {
    if (intervalId || manuallyPaused || document.hidden || motionPreference.matches) return;
    intervalId = window.setInterval(() => showSlide(activeIndex + 1), 6000);
  };

  controls.forEach((button) => {
    button.addEventListener('click', () => showSlide(Number(button.dataset.experienceSlide)));
  });
  previousButton.addEventListener('click', () => showSlide(activeIndex - 1));
  nextButton.addEventListener('click', () => showSlide(activeIndex + 1));
  autoplayButton.addEventListener('click', () => {
    manuallyPaused = !manuallyPaused;
    syncAutoplayButton();
    if (manuallyPaused) stopAutoplay();
    else startAutoplay();
  });
  syncAutoplayButton();
  slider.addEventListener('mouseenter', stopAutoplay);
  slider.addEventListener('mouseleave', startAutoplay);
  slider.addEventListener('focusin', stopAutoplay);
  slider.addEventListener('focusout', (event) => {
    if (!slider.contains(event.relatedTarget)) startAutoplay();
  });
  motionPreference.addEventListener('change', (event) => {
    syncAutoplayButton();
    if (event.matches) stopAutoplay();
    else startAutoplay();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAutoplay();
    else startAutoplay();
  });
  startAutoplay();
}

let activeHubTab = 'overview';

function showHubTab(tab) {
  if (!document.querySelector(`#accountSection [data-hub-panel="${tab}"]`)) return;
  activeHubTab = tab;
  document.querySelectorAll('#accountSection [data-hub-tab]').forEach((button) => {
    const active = button.dataset.hubTab === tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('#accountSection [data-hub-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.hubPanel !== tab;
  });
}

function showAccount() {
  if (!currentUser) return showAuth();
  if (currentUser.role === 'staff') return showStaff();
  document.body.classList.remove('staff-mode');
  byId('staffSection').hidden = true;
  byId('accountSection').hidden = false;
  showHubTab(activeHubTab);
  byId('accountSection').scrollIntoView({ behavior: 'smooth' });
  refreshAccount().catch((error) => showMessage(error.message, true));
}

function showStaff() {
  if (!currentUser || currentUser.role !== 'staff') return showMessage('Staff access is required.', true);
  document.body.classList.add('staff-mode');
  byId('accountSection').hidden = true;
  byId('staffSection').hidden = false;
  byId('staffSection').scrollIntoView({ behavior: 'smooth' });
  loadStaffDesk().catch((error) => showMessage(error.message, true));
}

function setDurationOptions() {
  const type = bookingType.value;
  const stepMinutes = type === 'vr' ? 20 : 60;
  const maxMinutes = type === 'vr' ? 240 : 480;
  const values = Array.from({ length: maxMinutes / stepMinutes }, (_, index) => (index + 1) * stepMinutes);
  durationSelect.innerHTML = values.map((minutes) => {
    const label = type === 'vr'
      ? `${minutes} minutes · ${minutes / 20} slot${minutes === 20 ? '' : 's'} · ₹${(minutes / 20) * VR_RATE_PER_20_MINUTES}`
      : `${minutes / 60} hour${minutes === 60 ? '' : 's'} · ${minutes / 60} slot${minutes === 60 ? '' : 's'}`;
    return `<option value="${minutes}">${label}</option>`;
  }).join('');
  playerCount.closest('label').hidden = type !== 'ps5';
  playerCount.value = '1';
  byId('bookingHoursNote').textContent = 'Regular PS5 and VR sessions run 4 PM–midnight.';
}

function setBookingStep(step) {
  bookingStep = step;
  bookingDateStep.hidden = step !== 'date';
  bookingTimeStep.hidden = step !== 'time';
  const dateProgress = byId('bookingProgressDate');
  const timeProgress = byId('bookingProgressTime');
  dateProgress.classList.toggle('active', step === 'date');
  timeProgress.classList.toggle('active', step === 'time');
  if (step === 'date') {
    dateProgress.setAttribute('aria-current', 'step');
    timeProgress.removeAttribute('aria-current');
    bookingSlotRequestId += 1;
    slotGrid.removeAttribute('aria-busy');
    byId('confirmBooking').disabled = true;
  } else {
    timeProgress.setAttribute('aria-current', 'step');
    dateProgress.removeAttribute('aria-current');
  }
  if (step === 'time') {
    const date = new Date(`${bookingDate.value}T00:00:00`);
    byId('bookingSelectedDate').textContent = date.toLocaleDateString('en-IN', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }
}

function resetPromoApplication(message = '') {
  appliedPromo = null;
  const status = byId('promoCodeStatus');
  status.textContent = message;
  status.classList.remove('error', 'success');
  if (message) status.classList.add('error');
  updateBookingPrice();
}

async function continueToBookingTimes() {
  if (!bookingDate.reportValidity()) return;
  const date = bookingDate.value;
  if (date < bookingDate.min || (bookingDate.max && date > bookingDate.max)) {
    return showBookingError('Choose a date within the available booking window.');
  }
  selectedTime = '';
  byId('bookingError').hidden = true;
  setBookingStep('time');
  await refreshSlots();
}

function openBooking(type = 'ps5', selection = null) {
  if (!currentUser) {
    pendingBooking = type;
    pendingBookingSelection = selection;
    showAuth();
    return;
  }
  bookingType.value = type;
  setDurationOptions();
  const today = localDateString();
  const bounds = { min: today, max: addDaysToLocalDate(180) };
  const maxDate = bounds.max;
  const requestedDate = selection?.date;
  const dateIsValid = requestedDate && requestedDate >= bounds.min && requestedDate <= maxDate;
  const requestedDuration = Number(selection?.duration);
  const durationStep = type === 'vr' ? 20 : 60;
  const maxDuration = type === 'vr' ? 240 : 480;
  if (requestedDuration >= durationStep && requestedDuration <= maxDuration && requestedDuration % durationStep === 0) {
    durationSelect.value = String(requestedDuration);
  }
  bookingDate.value = dateIsValid ? requestedDate : bounds.min;
  bookingDate.min = bounds.min;
  bookingDate.max = maxDate;
  selectedTime = dateIsValid ? String(selection?.time || '') : '';
  appliedPromo = null;
  bookingPromoCode.value = '';
  byId('promoCodeStatus').textContent = '';
  byId('promoCodeStatus').classList.remove('error', 'success');
  byId('confirmBooking').disabled = true;
  slotGrid.replaceChildren();
  renderBookingSlotRange();
  setBookingStep(dateIsValid && selectedTime ? 'time' : 'date');
  updateBookingPrice();
  openModal('bookingModal');
  if (bookingStep === 'time') refreshSlots().catch((error) => showBookingError(error.message));
}

function getBookingDetails() {
  const type = bookingType.value;
  const durationMinutes = Number(durationSelect.value);
  const players = Number(playerCount.value);
  const hardware = type === 'vr' ? 'vr' : 'ps5';
  const subtotal = type === 'vr'
    ? (durationMinutes / 20) * VR_RATE_PER_20_MINUTES
    : (durationMinutes / 60) * PS5_RATES[players];
  const discountRate = { Rookie: 0, Gamer: 0.05, Elite: 0.1, 'Galaxy Legend': 0.15 }[currentUser?.membership_tier] || 0;
  const tierDiscount = Math.round(subtotal * discountRate);
  const promoDiscount = appliedPromo ? Math.min(subtotal - tierDiscount, Number(appliedPromo.promo_discount)) : 0;
  const discount = tierDiscount + promoDiscount;
  return {
    type, hardware, durationMinutes, players, subtotal, tierDiscount,
    promoDiscount, discount, price: subtotal - discount
  };
}

function updateBookingPrice() {
  const details = getBookingDetails();
  byId('bookingPrice').textContent = `₹${details.price}`;
  byId('bookingPriceNote').textContent = details.promoDiscount
    ? `${appliedPromo.code} saves ₹${details.promoDiscount}${details.tierDiscount ? ` · ₹${details.tierDiscount} member savings` : ''}.`
    : details.tierDiscount
      ? `Includes ₹${details.tierDiscount} member discount.`
      : 'Your tier discount is applied at checkout.';
}

function showBookingError(message) {
  const error = byId('bookingError');
  error.textContent = message;
  error.hidden = false;
}

function bookingBlockSummary(details = getBookingDetails()) {
  const blockMinutes = details.hardware === 'vr' ? 20 : 60;
  const count = details.durationMinutes / blockMinutes;
  const unit = details.hardware === 'vr' ? '20-minute VR slots' : 'one-hour slots';
  return { blockMinutes, count, unit };
}

async function refreshSlots({ preserveError = false } = {}) {
  const details = getBookingDetails();
  const date = bookingDate.value;
  if (bookingStep !== 'time') return;
  const requestId = ++bookingSlotRequestId;
  if (!preserveError) byId('bookingError').hidden = true;
  if (!date) {
    slotGrid.innerHTML = '';
    slotGrid.removeAttribute('aria-busy');
    byId('slotMessage').textContent = 'Choose a date to check current availability.';
    byId('confirmBooking').disabled = true;
    return;
  }
  slotGrid.replaceChildren();
  slotGrid.setAttribute('aria-busy', 'true');
  byId('slotMessage').textContent = 'Checking live availability…';
  byId('confirmBooking').disabled = true;
  const params = new URLSearchParams({
    date,
    hardware: details.hardware,
    duration_minutes: String(details.durationMinutes)
  });
  let availability;
  try {
    availability = await request(`/availability?${params}`);
  } catch (error) {
    if (requestId !== bookingSlotRequestId || bookingStep !== 'time') return;
    slotGrid.removeAttribute('aria-busy');
    byId('slotMessage').textContent = 'Availability could not load. Please try again.';
    throw error;
  }
  if (requestId !== bookingSlotRequestId || bookingStep !== 'time') return;
  const slots = availability.slots;
  const { count, unit } = bookingBlockSummary(details);
  slotGrid.removeAttribute('aria-busy');
  if (!slots.some((slot) => slot.time === selectedTime && slot.open > 0)) selectedTime = '';
  slotGrid.innerHTML = slots.map((slot) => `
    <button class="slot-button ${slot.time === selectedTime ? 'selected' : ''}" type="button"
      data-time="${escapeHtml(slot.time)}" ${slot.open ? '' : 'disabled'}>
      <span>${escapeHtml(formatTimeSlot(slot.time))}</span>
      <small>${slot.open ? `${count} slot${count === 1 ? '' : 's'}` : escapeHtml(slot.reason || 'Unavailable')}</small>
    </button>
  `).join('');
  byId('slotMessage').textContent = slots.length
    ? (slots.some((slot) => slot.open)
      ? `Select a start time. Your session reserves ${count} consecutive ${unit}.`
      : 'No times are available for this date and session length.')
    : 'No sessions are available for this date.';
  renderBookingSlotRange();
  byId('confirmBooking').disabled = !selectedTime;
}

function renderBookingSlotRange() {
  const container = byId('bookingSlotRange');
  if (!selectedTime) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  const details = getBookingDetails();
  const durationMinutes = details.durationMinutes;
  const { blockMinutes, count, unit } = bookingBlockSummary(details);
  const start = Number(selectedTime.slice(0, 2)) * 60 + Number(selectedTime.slice(3, 5));
  const blocks = Array.from({ length: count }, (_, index) => {
    const blockStart = start + index * blockMinutes;
    const blockEnd = blockStart + blockMinutes;
    return `<span class="booking-hour-block"><strong>Slot ${index + 1}</strong><small>${formatTimeSlot(`${String(Math.floor(blockStart / 60) % 24).padStart(2, '0')}:${String(blockStart % 60).padStart(2, '0')}`)}–${formatTimeSlot(`${String(Math.floor(blockEnd / 60) % 24).padStart(2, '0')}:${String(blockEnd % 60).padStart(2, '0')}`)}</small></span>`;
  }).join('');
  const durationLabel = details.hardware === 'vr' ? `${durationMinutes} minutes` : `${durationMinutes / 60}-hour session`;
  container.innerHTML = `<p>Your ${durationLabel} · ${count} consecutive ${unit}</p><div class="booking-hour-blocks">${blocks}</div>`;
  container.hidden = false;
}

async function applyPromoCode() {
  const code = bookingPromoCode.value.trim().toUpperCase();
  const status = byId('promoCodeStatus');
  status.classList.remove('error', 'success');
  if (!code) {
    status.textContent = 'Enter a promo code first.';
    status.classList.add('error');
    return;
  }
  const details = getBookingDetails();
  const button = byId('applyPromoCode');
  button.disabled = true;
  status.textContent = 'Checking code…';
  try {
    const result = await request('/promo-codes/validate', {
      method: 'POST',
      body: JSON.stringify({
        promo_code: code,
        hardware_id: details.hardware,
        duration_minutes: details.durationMinutes,
        player_count: details.players
      })
    });
    appliedPromo = result;
    bookingPromoCode.value = result.code;
    status.textContent = `${result.code} applied · you save ₹${result.promo_discount}.`;
    status.classList.add('success');
    updateBookingPrice();
  } catch (error) {
    appliedPromo = null;
    status.textContent = error.message;
    status.classList.add('error');
    updateBookingPrice();
  } finally {
    button.disabled = false;
  }
}

async function submitBooking(event) {
  event.preventDefault();
  if (!currentUser) return showAuth();
  if (!selectedTime) return showBookingError('Select an available start time.');
  const details = getBookingDetails();
  const body = {
    hardware_id: details.hardware,
    booking_date: bookingDate.value,
    start_time: selectedTime,
    duration_minutes: details.durationMinutes,
    promo_code: appliedPromo?.code || ''
  };
  if (details.hardware === 'ps5') body.player_count = details.players;
  byId('confirmBooking').disabled = true;
  byId('bookingError').hidden = true;
  let result;
  try {
    result = await request('/bookings', { method: 'POST', body: JSON.stringify(body) });
  } catch (error) {
    showBookingError(error.message);
    try {
      await refreshSlots({ preserveError: true });
    } catch (refreshError) {
      showMessage(`The booking failed and availability could not refresh: ${refreshError.message}`, true);
    }
    byId('confirmBooking').disabled = !selectedTime;
    return;
  }
  closeModal('bookingModal');
  showBookingTicket(result.booking);
  try {
    await refreshAccount();
  } catch (error) {
    showMessage(`Your booking is saved, but the player hub could not refresh: ${error.message}`, true);
  }
}

function renderConfirmation(booking) {
  byId('confirmationTitle').textContent = 'Your session is reserved';
  byId('confirmationModal').querySelector('.eyebrow').textContent = 'Booking confirmed';
  const status = byId('ticketStatus');
  status.textContent = booking.status.toUpperCase();
  status.classList.remove('pending');
  byId('ticketPlayerName').textContent = booking.customer_name || currentUser?.name || 'Player';
  byId('ticketSessionType').textContent = booking.session_type;
  byId('ticketReference').textContent = booking.booking_reference;
  byId('ticketDate').textContent = formatBookingDate(booking.booking_date);
  byId('ticketTime').textContent = formatBookingTimeRange(booking);
  byId('ticketDuration').textContent = bookingDurationLabel(booking);
  byId('ticketSetup').textContent = booking.hardware_name;
  byId('ticketAmount').textContent = `₹${Number(booking.final_amount).toLocaleString('en-IN')}`;
  byId('ticketPaymentLabel').textContent = 'AMOUNT DUE AT THE LOUNGE';
  byId('ticketNote').textContent = 'Show this QR pass or booking reference at check-in. Payment is due at the lounge; nothing has been charged online.';
  byId('bookingTicketQr').hidden = true;
  byId('bookingTicketQrPlaceholder').textContent = 'Preparing your QR pass…';
  byId('bookingTicketQrPlaceholder').hidden = false;
  if (bookingQrObjectUrl) URL.revokeObjectURL(bookingQrObjectUrl);
  bookingQrObjectUrl = '';
}

function showBookingTicket(booking) {
  renderConfirmation(booking);
  openModal('confirmationModal');
  loadBookingTicketQr(booking).catch((error) => {
    byId('bookingTicketQrPlaceholder').textContent = 'QR unavailable. Show your booking reference to staff.';
    showMessage(`Your booking is saved, but its QR pass could not be loaded: ${error.message}`, true);
  });
}

async function cancelBooking(id) {
  if (!window.confirm('Cancel this reservation?')) return;
  try {
    await request(`/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
    await refreshAccount();
    showMessage('Booking cancelled.');
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function loadStaffDesk() {
  if (!currentUser || currentUser.role !== 'staff') return;
  const date = byId('staffDate').value || localDateString();
  const overview = await request(`/admin/overview?date=${encodeURIComponent(date)}`);
  byId('staffSummary').innerHTML = `
    <span><strong>${overview.stats.active}</strong> bookings</span>
    <span><strong>${overview.stats.checked_in}</strong> checked in</span>
    <span><strong>₹${Number(overview.stats.revenue).toFixed(0)}</strong> booked</span>
    <span><strong>${overview.stats.members}</strong> members</span>
  `;
  renderStations(overview.stations);
  renderStaffVouchers(overview.vouchers);
  staffRewards = overview.rewards;
  staffRewardStats = overview.loyalty.rewards;
  renderLoyaltySummary(overview.loyalty);
  renderAdminRewards();
  renderLoyaltyActivity(overview.loyalty_activity);
  staffPromoCodes = overview.promo_codes;
  staffPromotions = overview.promotions;
  renderPromoCodes(staffPromoCodes);
  renderStaffPromotions(staffPromotions);
  const container = byId('staffBookingList');
  if (!overview.bookings.length) {
    container.innerHTML = '<p class="empty-state">No bookings for this date.</p>';
  } else {
    container.innerHTML = overview.bookings.map((booking) => `
      <article class="booking-item">
        <div>
          <p class="card-kicker">${escapeHtml(booking.booking_reference)} · ${escapeHtml(booking.status)}</p>
          <h3>${escapeHtml(booking.customer_name)} · ${escapeHtml(booking.hardware_name)}</h3>
          <p class="muted">${escapeHtml(booking.start_time)} · ${bookingDurationLabel(booking)} · ${escapeHtml(booking.customer_phone || 'No phone on file')}</p>
        </div>
        <div class="booking-side">
          <strong>₹${Number(booking.final_amount).toFixed(0)}</strong>
          ${booking.status === 'Confirmed' ? `<button class="btn btn-primary btn-sm" type="button" data-status="${escapeHtml(booking.id)}" data-next="Checked-in">Check in</button>` : ''}
          ${booking.status === 'Checked-in' ? `<button class="btn btn-outline btn-sm" type="button" data-status="${escapeHtml(booking.id)}" data-next="Completed">Complete &amp; record payment</button>` : ''}
        </div>
      </article>
    `).join('');
  }
}

function renderLoyaltySummary(summary) {
  const repeatVisits = `${Number(summary.repeat_members_90d).toLocaleString()} / ${Number(summary.active_members_90d).toLocaleString()} (${Number(summary.repeat_rate_90d)}%)`;
  byId('loyaltyMetrics').innerHTML = [
    { value: Number(summary.members).toLocaleString(), label: 'Members' },
    { value: Number(summary.points_outstanding).toLocaleString(), label: 'Unspent reward points' },
    { value: Number(summary.lifetime_xp).toLocaleString(), label: 'Lifetime XP earned' },
    { value: repeatVisits, label: 'Repeat members · last 90 days' },
    { value: Number(summary.redemptions_30d).toLocaleString(), label: 'Claims · last 30 days' },
    { value: Number(summary.points_spent_30d).toLocaleString(), label: 'Points spent · last 30 days' }
  ].map((stat) => `
    <article class="member-stat"><strong>${escapeHtml(stat.value)}</strong><span>${escapeHtml(stat.label)}</span></article>
  `).join('');
}

function renderAdminRewards() {
  const container = byId('rewardAdminList');
  container.innerHTML = staffRewards.length
    ? staffRewards.map((reward) => {
      const stats = staffRewardStats.find((item) => item.id === reward.id) || {};
      return `
        <article class="marketing-item">
          <div>
            <strong>${escapeHtml(reward.label)} · ${Number(reward.cost).toLocaleString()} pts · ${reward.active ? 'Active' : 'Paused'}</strong>
            <span>${escapeHtml(reward.details)}</span>
            <span>${Number(stats.claims || 0)} claims · ${Number(stats.used || 0)} used · ${Number(stats.expired || 0)} expired · ${Number(stats.points_spent || 0).toLocaleString()} points spent${reward.updated_by_name ? ` · Last edited by ${escapeHtml(reward.updated_by_name)}` : ''}</span>
          </div>
          <div class="marketing-item-actions">
            <button class="btn btn-outline btn-sm" type="button" data-edit-reward="${escapeHtml(reward.id)}">Edit</button>
          </div>
        </article>
      `;
    }).join('')
    : '<p class="empty-state">No rewards in the catalogue.</p>';
}

function renderLoyaltyActivity(entries) {
  byId('loyaltyActivity').innerHTML = entries.length
    ? entries.map((entry) => `
      <article class="ledger-row">
        <div>
          <strong>${escapeHtml(entry.member_name)} · ${escapeHtml(entry.member_id)}</strong>
          <span>${escapeHtml(entry.reason)} · ${escapeHtml(entry.created_at)} · ${escapeHtml(entry.staff_name || 'Staff account unavailable')}</span>
        </div>
        <strong class="points-positive">+${Number(entry.xp_delta)} XP · +${Number(entry.points)} pts</strong>
      </article>
    `).join('')
    : '<p class="empty-state">No manual point adjustments yet.</p>';
}

function renderStations(stations) {
  byId('stationList').innerHTML = stations.map((station) => `
    <article class="station-admin-row">
      <div><strong>${escapeHtml(station.station_name)}</strong><span>${escapeHtml(station.station_code)} · ${escapeHtml(station.display_specs)}</span></div>
      <div class="station-admin-actions">
        <span class="station-status">${escapeHtml(station.status)}</span>
        ${station.status === 'Available' ? `
          <button type="button" class="btn btn-outline btn-sm" data-station="${escapeHtml(station.id)}" data-state="Cleaning">Cleaning</button>
          <button type="button" class="btn btn-outline btn-sm" data-station="${escapeHtml(station.id)}" data-state="Maintenance">Maintenance</button>
        ` : `<button type="button" class="btn btn-outline btn-sm" data-station="${escapeHtml(station.id)}" data-state="Available">Set available</button>`}
      </div>
    </article>
  `).join('');
}

function renderStaffVouchers(vouchers) {
  byId('staffVoucherList').innerHTML = vouchers.length
    ? vouchers.map((voucher) => `
      <article class="ledger-row">
        <div>
          <strong>${escapeHtml(voucher.label)} · ${escapeHtml(voucher.status)}</strong>
          <span>${escapeHtml(voucher.member_name)} · ${escapeHtml(voucher.member_id)} · ${escapeHtml(voucher.code || 'No code')}</span>
          <span>${Number(voucher.cost).toLocaleString()} points · expires ${escapeHtml(voucher.expires_at || 'not set')}${voucher.used_by_name ? ` · used by ${escapeHtml(voucher.used_by_name)}` : ''}</span>
        </div>
        ${voucher.status === 'Open' ? `<button class="btn btn-outline btn-sm" type="button" data-voucher="${escapeHtml(voucher.id)}">Mark used</button>` : ''}
      </article>
    `).join('')
    : '<p class="empty-state">No member vouchers yet.</p>';
}

function renderPromoCodes(promoCodes) {
  const container = byId('promoCodeList');
  container.innerHTML = promoCodes.length
    ? promoCodes.map((promo) => `
      <article class="marketing-item">
        <div>
          <strong>${escapeHtml(promo.code)} · ${promo.discount_type === 'percentage' ? `${Number(promo.discount_value)}%` : `₹${Number(promo.discount_value)}`}</strong>
          <span>${Number(promo.uses_count)} / ${Number(promo.max_uses)} redemptions · ${promo.active ? 'Active' : 'Paused'}</span>
        </div>
        <div class="marketing-item-actions">
          <button class="btn btn-outline btn-sm" type="button" data-edit-promo-code="${escapeHtml(promo.id)}">Edit</button>
          <button class="btn btn-outline btn-sm" type="button" data-delete-promo-code="${escapeHtml(promo.id)}">Delete</button>
        </div>
      </article>
    `).join('')
    : '<p class="empty-state">No promo codes created yet.</p>';
}

function renderStaffPromotions(promotions) {
  const container = byId('promotionList');
  container.innerHTML = promotions.length
    ? promotions.map((promotion) => `
      <article class="marketing-item">
        <div>
          <strong>${escapeHtml(promotion.title)}</strong>
          <span>${escapeHtml(promotion.message)}</span>
          <span>${promotion.active ? 'Visible to members' : 'Paused'}</span>
        </div>
        <div class="marketing-item-actions">
          <button class="btn btn-outline btn-sm" type="button" data-edit-promotion="${escapeHtml(promotion.id)}">Edit</button>
          <button class="btn btn-outline btn-sm" type="button" data-delete-promotion="${escapeHtml(promotion.id)}">Delete</button>
        </div>
      </article>
    `).join('')
    : '<p class="empty-state">No member promotions created yet.</p>';
}

function resetRewardForm() {
  const form = byId('rewardForm');
  form.reset();
  byId('rewardId').value = '';
  byId('rewardSave').textContent = 'Create reward';
  byId('rewardError').hidden = true;
  form.querySelector('[data-reset-reward]').hidden = true;
}

function editReward(id) {
  const reward = staffRewards.find((item) => item.id === id);
  if (!reward) return showMessage('That reward is no longer available.', true);
  const form = byId('rewardForm');
  form.elements.id.value = reward.id;
  form.elements.label.value = reward.label;
  form.elements.cost.value = reward.cost;
  form.elements.details.value = reward.details;
  form.elements.active.checked = Boolean(reward.active);
  byId('rewardSave').textContent = 'Save reward';
  byId('rewardError').hidden = true;
  form.querySelector('[data-reset-reward]').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function saveRewardForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const errorNode = byId('rewardError');
  errorNode.hidden = true;
  const id = form.elements.id.value;
  const data = Object.fromEntries(new FormData(form));
  data.cost = Number(data.cost);
  data.active = form.elements.active.checked;
  try {
    await request(id ? `/admin/rewards/${encodeURIComponent(id)}` : '/admin/rewards', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    return;
  }
  resetRewardForm();
  try {
    await loadStaffDesk();
    showMessage(id ? 'Reward updated.' : 'Reward created.');
  } catch (error) {
    showMessage(`Reward saved, but the desk could not refresh: ${error.message}`, true);
  }
}

async function updateBookingStatus(id, status) {
  try {
    await request(`/admin/bookings/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status })
    });
    await loadStaffDesk();
    showMessage(`Booking ${status.toLowerCase()}.`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function updateStationStatus(id, status) {
  try {
    await request(`/admin/stations/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status })
    });
    await loadStaffDesk();
    showMessage(`Setup marked ${status.toLowerCase()}.`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

function resetPromoCodeForm() {
  const form = byId('promoCodeForm');
  form.reset();
  updatePromoDiscountLimit();
  byId('promoCodeId').value = '';
  byId('promoCodeSave').textContent = 'Create promo code';
  byId('promoCodeError').hidden = true;
  form.querySelector('[data-reset-promo-code]').hidden = true;
}

function editPromoCode(id) {
  const promo = staffPromoCodes.find((item) => item.id === id);
  if (!promo) return showMessage('That promo code is no longer available.', true);
  const form = byId('promoCodeForm');
  form.elements.id.value = promo.id;
  form.elements.code.value = promo.code;
  form.elements.discount_type.value = promo.discount_type;
  updatePromoDiscountLimit(promo.discount_type);
  form.elements.discount_value.value = promo.discount_value;
  form.elements.max_uses.value = promo.max_uses;
  form.elements.active.checked = Boolean(promo.active);
  byId('promoCodeSave').textContent = 'Save changes';
  byId('promoCodeError').hidden = true;
  form.querySelector('[data-reset-promo-code]').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function updatePromoDiscountLimit(type = byId('promoCodeForm').elements.discount_type.value) {
  byId('promoCodeForm').elements.discount_value.max = type === 'percentage' ? '100' : '100000';
}

async function savePromoCode(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const errorNode = byId('promoCodeError');
  errorNode.hidden = true;
  const id = form.elements.id.value;
  const data = Object.fromEntries(new FormData(form));
  data.discount_value = Number(data.discount_value);
  data.max_uses = Number(data.max_uses);
  data.active = form.elements.active.checked;
  try {
    await request(id ? `/admin/promo-codes/${encodeURIComponent(id)}` : '/admin/promo-codes', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    return;
  }
  resetPromoCodeForm();
  try {
    await loadStaffDesk();
    showMessage(id ? 'Promo code updated.' : 'Promo code created.');
  } catch (error) {
    showMessage(`Promo code saved, but the desk could not refresh: ${error.message}`, true);
  }
}

async function deletePromoCode(id) {
  if (!window.confirm('Delete this promo code? Existing bookings will keep their saved discount details.')) return;
  try {
    await request(`/admin/promo-codes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    showMessage(error.message, true);
    return;
  }
  resetPromoCodeForm();
  try {
    await loadStaffDesk();
    showMessage('Promo code deleted.');
  } catch (error) {
    showMessage(`Promo code deleted, but the desk could not refresh: ${error.message}`, true);
  }
}

function resetPromotionForm() {
  const form = byId('promotionForm');
  form.reset();
  byId('promotionId').value = '';
  byId('promotionSave').textContent = 'Publish promotion';
  byId('promotionError').hidden = true;
  form.querySelector('[data-reset-promotion]').hidden = true;
}

function editPromotion(id) {
  const promotion = staffPromotions.find((item) => item.id === id);
  if (!promotion) return showMessage('That promotion is no longer available.', true);
  const form = byId('promotionForm');
  form.elements.id.value = promotion.id;
  form.elements.title.value = promotion.title;
  form.elements.message.value = promotion.message;
  form.elements.active.checked = Boolean(promotion.active);
  byId('promotionSave').textContent = 'Save changes';
  byId('promotionError').hidden = true;
  form.querySelector('[data-reset-promotion]').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function savePromotion(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const errorNode = byId('promotionError');
  errorNode.hidden = true;
  const id = form.elements.id.value;
  const data = Object.fromEntries(new FormData(form));
  data.active = form.elements.active.checked;
  try {
    await request(id ? `/admin/promotions/${encodeURIComponent(id)}` : '/admin/promotions', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    return;
  }
  resetPromotionForm();
  try {
    await loadStaffDesk();
    showMessage(id ? 'Promotion updated.' : 'Promotion published.');
  } catch (error) {
    showMessage(`Promotion saved, but the desk could not refresh: ${error.message}`, true);
  }
}

async function deletePromotion(id) {
  if (!window.confirm('Delete this promotion from the member hub?')) return;
  try {
    await request(`/admin/promotions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    showMessage(error.message, true);
    return;
  }
  resetPromotionForm();
  try {
    await loadStaffDesk();
    showMessage('Promotion deleted.');
  } catch (error) {
    showMessage(`Promotion deleted, but the desk could not refresh: ${error.message}`, true);
  }
}

async function awardBonus(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const memberId = currentLookupMember?.id;
  const errorNode = byId('bonusError');
  errorNode.hidden = true;
  if (!memberId) {
    errorNode.textContent = 'Search for a member first.';
    errorNode.hidden = false;
    return;
  }
  const data = Object.fromEntries(new FormData(form));
  try {
    await request(`/admin/members/${encodeURIComponent(memberId)}/bonus`, {
      method: 'POST',
      body: JSON.stringify({ points: Number(data.points), reason: data.reason })
    });
    form.reset();
    showMessage('XP and reward points awarded.');
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    return;
  }
  try {
    await loadStaffDesk();
    await searchMember(byId('memberLookupQuery').value);
  } catch (error) {
    showMessage(`Points were awarded, but the desk could not refresh: ${error.message}`, true);
  }
}

async function createWalkinMember(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const errorNode = byId('walkinError');
  errorNode.hidden = true;
  byId('walkinResult').hidden = true;
  const data = Object.fromEntries(new FormData(form));
  try {
    const result = await request('/admin/members/walkin', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    const member = result.member;
    byId('walkinResult').innerHTML = `
      <h4>Member created</h4>
      <p><strong>${escapeHtml(member.name)}</strong> · ${escapeHtml(member.member_id)}</p>
      <p>Phone: ${escapeHtml(member.phone)}</p>
      <p>Email: ${escapeHtml(member.email)}</p>
      <p>One-time password: <code>${escapeHtml(result.temporary_password)}</code></p>
      <p class="muted">Share these sign-in details directly with the customer. This password is shown only in this response.</p>
    `;
    byId('walkinResult').hidden = false;
    form.reset();
    showMessage('Walk-in member account created.');
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
    return;
  }
  try {
    await loadStaffDesk();
  } catch (error) {
    showMessage(`Member created, but the desk could not refresh: ${error.message}`, true);
  }
}

async function searchMember(rawQuery) {
  const resultNode = byId('memberLookupResult');
  const errorNode = byId('memberLookupError');
  currentLookupMember = null;
  byId('bonusForm').hidden = true;
  resultNode.hidden = true;
  errorNode.hidden = true;
  const query = String(rawQuery || '').trim();
  if (!query) {
    errorNode.textContent = 'Enter a member ID or phone number.';
    errorNode.hidden = false;
    return;
  }
  try {
    const result = await request('/admin/scan', {
      method: 'POST',
      body: JSON.stringify({ query })
    });
    const member = result.member;
    const reservation = result.reservation;
    currentLookupMember = member;
    resultNode.innerHTML = `
      <h4>${escapeHtml(member.name)} · ${escapeHtml(member.member_id)}</h4>
      <p>Phone: ${escapeHtml(member.phone || 'No phone on file')}</p>
      <p>Email: ${escapeHtml(member.email)}</p>
      <p>${escapeHtml(member.membership_tier)} · ${Number(member.tier_points).toLocaleString()} lifetime XP · ${Number(member.loyalty_points).toLocaleString()} spendable points</p>
      <p>${Number(member.total_visits)} completed bookings · ${Number(member.hours_played).toFixed(1)} hours · ₹${Number(member.lifetime_spending).toLocaleString()} lifetime spend</p>
      ${reservation ? `<div class="scan-booking-match"><strong>${escapeHtml(reservation.booking_reference)} · ${escapeHtml(reservation.status)}</strong><span>${escapeHtml(formatBookingDate(reservation.booking_date))} · ${escapeHtml(formatBookingTimeRange(reservation))}</span><span>${escapeHtml(reservation.hardware_name)} · ${escapeHtml(reservation.session_type)}</span></div>` : ''}
    `;
    resultNode.hidden = false;
    byId('bonusForm').hidden = false;
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
  }
}

async function downloadXlsx() {
  const errorNode = byId('exportError');
  errorNode.hidden = true;
  try {
    const response = await fetch(`${API}/admin/export.xlsx`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.error || 'The workbook could not be downloaded.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'quantum-galaxy-export.xlsx';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    errorNode.textContent = error.message;
    errorNode.hidden = false;
  }
}

async function useVoucher(id) {
  try {
    await request(`/admin/vouchers/${encodeURIComponent(id)}/use`, { method: 'POST' });
    await loadStaffDesk();
    showMessage('Voucher marked as used.');
  } catch (error) {
    showMessage(error.message, true);
  }
}

function wireForms() {
  byId('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const errorNode = byId('loginError');
    errorNode.hidden = true;
    try {
      await finishAuthentication(await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify(data)
      }));
      form.reset();
    } catch (error) {
      errorNode.textContent = error.message;
      errorNode.hidden = false;
    }
  });

  byId('registerForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const errorNode = byId('registerError');
    errorNode.hidden = true;
    try {
      await finishAuthentication(await request('/auth/register', {
        method: 'POST',
        body: JSON.stringify(data)
      }));
      form.reset();
    } catch (error) {
      errorNode.textContent = error.message;
      errorNode.hidden = false;
    }
  });

  byId('bookingForm').addEventListener('submit', submitBooking);
  byId('printBookingTicket').addEventListener('click', () => window.print());
  byId('bonusForm').addEventListener('submit', awardBonus);
  byId('walkinForm').addEventListener('submit', createWalkinMember);
  byId('promoCodeForm').addEventListener('submit', savePromoCode);
  byId('rewardForm').addEventListener('submit', saveRewardForm);
  byId('promotionForm').addEventListener('submit', savePromotion);
  byId('memberLookupForm').addEventListener('submit', (event) => {
    event.preventDefault();
    searchMember(byId('memberLookupQuery').value);
  });
}

function wireControls() {
  document.addEventListener('click', async (event) => {
    const closeButton = event.target.closest('[data-close]');
    if (closeButton) return closeModal(closeButton.dataset.close);

    const passTrigger = event.target.closest('[data-open-pass]');
    if (passTrigger) {
      event.preventDefault();
      if (!currentUser) return showAuth();
      window.qgExperience?.closeDrawer?.();
      openModal('passModal');
      return;
    }

    const passBookButton = event.target.closest('[data-pass-book]');
    if (passBookButton) {
      closeModal('passModal');
      return openBooking(passBookButton.dataset.passBook || 'ps5');
    }

    const hubLink = event.target.closest('[data-hub-open]');
    if (hubLink) {
      if (!currentUser) return showAuth();
      const tab = hubLink.dataset.hubOpen;
      if (byId('passModal') && !byId('passModal').hidden) closeModal('passModal');
      window.qgExperience?.closeDrawer?.();
      showAccount();
      showHubTab(tab);
      return;
    }

    const hubTabButton = event.target.closest('[data-hub-tab]');
    if (hubTabButton) return showHubTab(hubTabButton.dataset.hubTab);

    const passwordToggle = event.target.closest('[data-password-toggle]');
    if (passwordToggle) {
      const input = byId(passwordToggle.dataset.passwordToggle);
      if (!input) return;
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      passwordToggle.setAttribute('aria-pressed', String(visible));
      passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      input.focus();
      return;
    }

    const bookingButton = event.target.closest('[data-book]');
    if (bookingButton) return openBooking(bookingButton.dataset.book);

    const authTab = event.target.closest('[data-auth-tab]');
    if (authTab) return setAuthMode(authTab.dataset.authTab);

    const slot = event.target.closest('[data-time]');
    if (slot && !slot.disabled) {
      selectedTime = slot.dataset.time;
      slotGrid.querySelectorAll('[data-time]').forEach((button) => {
        button.classList.toggle('selected', button.dataset.time === selectedTime);
      });
      byId('confirmBooking').disabled = false;
      const { count, unit } = bookingBlockSummary();
      byId('slotMessage').textContent = `Selected ${count} consecutive ${unit} starting at ${formatTimeSlot(selectedTime)}.`;
      renderBookingSlotRange();
      return;
    }

    const editPromoCodeButton = event.target.closest('[data-edit-promo-code]');
    if (editPromoCodeButton) return editPromoCode(editPromoCodeButton.dataset.editPromoCode);

    const editRewardButton = event.target.closest('[data-edit-reward]');
    if (editRewardButton) return editReward(editRewardButton.dataset.editReward);

    const deletePromoCodeButton = event.target.closest('[data-delete-promo-code]');
    if (deletePromoCodeButton) return deletePromoCode(deletePromoCodeButton.dataset.deletePromoCode);

    const editPromotionButton = event.target.closest('[data-edit-promotion]');
    if (editPromotionButton) return editPromotion(editPromotionButton.dataset.editPromotion);

    const deletePromotionButton = event.target.closest('[data-delete-promotion]');
    if (deletePromotionButton) return deletePromotion(deletePromotionButton.dataset.deletePromotion);

    if (event.target.closest('[data-reset-promo-code]')) return resetPromoCodeForm();
    if (event.target.closest('[data-reset-promotion]')) return resetPromotionForm();
    if (event.target.closest('[data-reset-reward]')) return resetRewardForm();

    const cancelButton = event.target.closest('[data-cancel]');
    if (cancelButton) return cancelBooking(cancelButton.dataset.cancel);

    const ticketButton = event.target.closest('[data-ticket]');
    if (ticketButton) {
      const booking = currentBookings.find((item) => item.id === ticketButton.dataset.ticket);
      if (!booking) return showMessage('That booking ticket is no longer available.', true);
      return showBookingTicket(booking);
    }

    const statusButton = event.target.closest('[data-status]');
    if (statusButton) return updateBookingStatus(statusButton.dataset.status, statusButton.dataset.next);

    const stationButton = event.target.closest('[data-station]');
    if (stationButton) return updateStationStatus(stationButton.dataset.station, stationButton.dataset.state);

    const rewardButton = event.target.closest('[data-reward]');
    if (rewardButton) return redeemReward(rewardButton.dataset.reward, rewardButton);

    const voucherButton = event.target.closest('[data-voucher]');
    if (voucherButton) return useVoucher(voucherButton.dataset.voucher);

  });

  byId('authButton').addEventListener('click', async () => {
    if (!currentUser) return showAuth();
    try {
      await request('/auth/logout', { method: 'POST' });
      setLoggedOut();
      showMessage('You have signed out.');
    } catch (error) {
      showMessage(error.message, true);
    }
  });
  byId('accountNav').addEventListener('click', showAccount);
  byId('staffNav').addEventListener('click', showStaff);
  bookingType.addEventListener('change', () => {
    selectedTime = '';
    const today = localDateString();
    bookingDate.value = today;
    bookingDate.min = today;
    bookingDate.max = addDaysToLocalDate(180);
    setDurationOptions();
    setBookingStep('date');
    resetPromoApplication();
    updateBookingPrice();
  });
  byId('promoCodeForm').elements.discount_type.addEventListener('change', (event) => {
    updatePromoDiscountLimit(event.target.value);
  });
  playerCount.addEventListener('change', () => {
    const message = appliedPromo || bookingPromoCode.value.trim()
      ? 'Session details changed. Apply the code again.'
      : '';
    resetPromoApplication(message);
  });
  durationSelect.addEventListener('change', () => {
    selectedTime = '';
    const message = appliedPromo || bookingPromoCode.value.trim()
      ? 'Session length changed. Apply the code again.'
      : '';
    resetPromoApplication(message);
    if (bookingStep === 'time') refreshSlots().catch((error) => showBookingError(error.message));
  });
  bookingDate.addEventListener('change', () => {
    selectedTime = '';
    if (bookingStep === 'time') refreshSlots().catch((error) => showBookingError(error.message));
  });
  byId('bookingContinueToTimes').addEventListener('click', () => {
    continueToBookingTimes().catch((error) => showBookingError(error.message));
  });
  byId('bookingBackToDate').addEventListener('click', () => {
    selectedTime = '';
    renderBookingSlotRange();
    setBookingStep('date');
  });
  byId('applyPromoCode').addEventListener('click', applyPromoCode);
  bookingPromoCode.addEventListener('input', () => {
    if (appliedPromo && bookingPromoCode.value.trim().toUpperCase() !== appliedPromo.code) {
      resetPromoApplication('Code changed. Apply the new code.');
    }
  });
  byId('staffDate').addEventListener('change', () => {
    loadStaffDesk().catch((error) => showMessage(error.message, true));
  });
  byId('exportXlsxButton').addEventListener('click', downloadXlsx);
  document.querySelectorAll('.modal-overlay').forEach((modal) => {
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal(modal.id);
    });
  });
}

async function initialize() {
  wireControls();
  wireForms();
  wireExperienceSlider();
  bookingDate.min = localDateString();
  bookingDate.max = '';
  byId('staffDate').value = localDateString();
  setDurationOptions();
  bookingDate.max = addDaysToLocalDate(180);

  if (token) {
    try {
      await refreshAccount();
      if (currentUser.role === 'staff') {
        pendingBooking = null;
        pendingBookingSelection = null;
        showStaff();
      } else if (pendingBooking) {
        const type = pendingBooking;
        const selection = pendingBookingSelection;
        pendingBooking = null;
        pendingBookingSelection = null;
        openBooking(type, selection);
      }
    } catch {
      setLoggedOut();
      if (pendingBooking) showAuth();
    }
  } else if (pendingBooking) {
    showAuth();
  }
}

initialize();
