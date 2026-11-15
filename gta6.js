const launchTime = new Date('2026-11-19T00:00:00+05:30').getTime();
const launchDate = '2026-11-19';
const GTA6_RATE = 250;
const units = [
  ['countdownDays', 24 * 60 * 60 * 1000],
  ['countdownHours', 60 * 60 * 1000],
  ['countdownMinutes', 60 * 1000],
  ['countdownSeconds', 1000]
];
const launchDateInput = document.getElementById('launchDate');
const launchDurationInput = document.getElementById('launchDuration');
const launchSlotGrid = document.getElementById('launchSlotGrid');
const launchContinue = document.getElementById('launchContinue');
const launchDateStep = document.getElementById('launchDateStep');
const launchTimeStep = document.getElementById('launchTimeStep');
let selectedTime = '';
let slotRequestId = 0;

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day));
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function timeLabel(value) {
  const [hour, minute] = value.split(':').map(Number);
  const suffix = hour < 12 ? 'AM' : 'PM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function dateLabel(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function slotRangeLabel(start, durationMinutes) {
  const startMinute = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  const endMinute = startMinute + durationMinutes;
  const end = `${String(Math.floor(endMinute / 60) % 24).padStart(2, '0')}:${String(endMinute % 60).padStart(2, '0')}`;
  return `${timeLabel(start)} – ${timeLabel(end)}`;
}

function renderLaunchSlotRange() {
  const range = document.getElementById('launchSlotRange');
  if (!selectedTime) {
    range.hidden = true;
    range.replaceChildren();
    return;
  }
  const durationMinutes = Number(launchDurationInput.value);
  const count = durationMinutes / 60;
  const startMinute = Number(selectedTime.slice(0, 2)) * 60 + Number(selectedTime.slice(3, 5));
  const blocks = Array.from({ length: count }, (_, index) => {
    const blockStart = startMinute + index * 60;
    const blockEnd = blockStart + 60;
    const start = `${String(Math.floor(blockStart / 60) % 24).padStart(2, '0')}:${String(blockStart % 60).padStart(2, '0')}`;
    const end = `${String(Math.floor(blockEnd / 60) % 24).padStart(2, '0')}:${String(blockEnd % 60).padStart(2, '0')}`;
    return `<span class="launch-hour-block"><strong>Slot ${index + 1}</strong><small>${timeLabel(start)}–${timeLabel(end)}</small></span>`;
  }).join('');
  range.innerHTML = `<p>Your ${count}-hour session reserves ${count} consecutive one-hour slots</p><div class="launch-hour-blocks">${blocks}</div>`;
  range.hidden = false;
}

function selectedSlotSummary() {
  if (!selectedTime) {
    document.getElementById('launchSelectedSummary').textContent = 'Choose an available time to continue.';
    launchContinue.disabled = true;
    renderLaunchSlotRange();
    return;
  }
  const durationMinutes = Number(launchDurationInput.value);
  const hours = durationMinutes / 60;
  document.getElementById('launchSelectedSummary').textContent =
    `${dateLabel(launchDateInput.value)} · ${slotRangeLabel(selectedTime, durationMinutes)} · ${hours} hour${hours === 1 ? '' : 's'} · ${hours} slot${hours === 1 ? '' : 's'} · ₹${hours * GTA6_RATE}`;
  launchContinue.disabled = false;
  renderLaunchSlotRange();
}

async function loadLaunchSlots() {
  const requestId = ++slotRequestId;
  selectedTime = '';
  selectedSlotSummary();
  launchSlotGrid.replaceChildren();
  const status = document.getElementById('launchSlotStatus');
  status.textContent = 'Checking live availability…';

  const query = new URLSearchParams({
    date: launchDateInput.value,
    hardware: 'ps5',
    duration_minutes: launchDurationInput.value,
    channel: 'gta6'
  });

  try {
    const response = await fetch(`/api/availability?${query}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Could not load time slots.');
    if (requestId !== slotRequestId) return;

    launchSlotGrid.innerHTML = payload.slots.map((slot) => {
      const state = slot.open ? 'available' : slot.reason.toLowerCase();
      const label = slot.open ? 'Open' : slot.reason;
      return `
        <button class="launch-slot ${slot.open ? '' : `is-${state}`}" type="button"
          data-time="${slot.time}" ${slot.open ? '' : 'disabled'}>
          <span>${timeLabel(slot.time)}</span><small>${slot.open ? `${label} · ${Number(launchDurationInput.value) / 60} slot${Number(launchDurationInput.value) === 60 ? '' : 's'}` : label}</small>
        </button>
      `;
    }).join('');
    status.textContent = payload.slots.some((slot) => slot.open)
      ? `Select a start time. Your session reserves ${Number(launchDurationInput.value) / 60} consecutive one-hour slots.`
      : 'No start times are available for this date and session length.';
  } catch (error) {
    if (requestId !== slotRequestId) return;
    status.textContent = error.message;
  }
}

function updateCountdown() {
  const remaining = launchTime - Date.now();
  if (remaining <= 0) {
    units.forEach(([id]) => { document.getElementById(id).textContent = '00'; });
    document.getElementById('countdownMessage').textContent = 'Launch day is here.';
    return;
  }
  let value = remaining;
  units.forEach(([id, length]) => {
    const element = document.getElementById(id);
    element.textContent = String(Math.floor(value / length)).padStart(2, '0');
    value %= length;
  });
}

updateCountdown();
window.setInterval(updateCountdown, 1000);

const today = localDateString();
launchDateInput.min = today > launchDate ? today : launchDate;
launchDateInput.max = addDays(today, 180);
launchDateInput.value = launchDateInput.min;
launchDurationInput.addEventListener('change', () => {
  selectedTime = '';
  selectedSlotSummary();
});
document.getElementById('launchChooseDate').addEventListener('click', () => {
  if (!launchDateInput.reportValidity()) return;
  document.getElementById('launchSelectedDate').textContent = dateLabel(launchDateInput.value);
  const hours = Number(launchDurationInput.value) / 60;
  document.getElementById('launchSelectedDuration').textContent = `${hours} hour${hours === 1 ? '' : 's'} · ${hours} consecutive slots`;
  launchDateStep.hidden = true;
  launchTimeStep.hidden = false;
  loadLaunchSlots();
});
document.getElementById('launchBackToDate').addEventListener('click', () => {
  selectedTime = '';
  selectedSlotSummary();
  launchSlotGrid.replaceChildren();
  launchTimeStep.hidden = true;
  launchDateStep.hidden = false;
});
launchSlotGrid.addEventListener('click', (event) => {
  const slot = event.target.closest('[data-time]');
  if (!slot || slot.disabled) return;
  selectedTime = slot.dataset.time;
  launchSlotGrid.querySelectorAll('[data-time]').forEach((button) => {
    button.classList.toggle('is-selected', button.dataset.time === selectedTime);
  });
  document.getElementById('launchSlotStatus').textContent =
    `Selected ${Number(launchDurationInput.value) / 60} consecutive one-hour slots starting at ${timeLabel(selectedTime)}.`;
  selectedSlotSummary();
});
launchContinue.addEventListener('click', () => {
  if (!selectedTime) return;
  const query = new URLSearchParams({
    book: 'gta6',
    date: launchDateInput.value,
    time: selectedTime,
    duration: launchDurationInput.value
  });
  window.location.assign(`/?${query}`);
});
