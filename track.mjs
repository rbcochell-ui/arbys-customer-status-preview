import {
  FORM_ONLY_SCHEMA,
  STALE_AFTER_MS,
  decryptProject,
  freshnessState,
  parseCapabilityLocation,
} from './crypto.mjs?v=five-step-1';
import { readEncryptedStatus } from './status-source.mjs?v=dual-carrier-1';
import { buildTrackerViewModel } from './tracker-model.mjs?v=five-step-1';

const loading = document.getElementById('loading');
const unavailable = document.getElementById('unavailable');
const projectArea = document.getElementById('project');
const headerVerifiedPill = document.getElementById('header-verified-pill');
const headerVerifiedText = document.getElementById('header-verified-text');
const stepperNodes = document.getElementById('stepper-nodes');
const stepperTrackFill = document.getElementById('stepper-track-fill');
const milestoneList = document.getElementById('milestone-list');
const visitList = document.getElementById('visit-list');
const visitEmpty = document.getElementById('visit-empty');
const freshnessWarning = document.getElementById('freshness-warning');

const timeFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
  timeZoneName: 'short',
});

let currentLoad = 0;
let activeFetch;
let freshnessDeadlineTimer;
let renderedVerifiedAtUtc;

function show(which) {
  loading.hidden = which !== 'loading';
  unavailable.hidden = which !== 'unavailable';
  projectArea.hidden = which !== 'project';
  headerVerifiedPill.hidden = which !== 'project';
  if (which !== 'project') {
    clearTimeout(freshnessDeadlineTimer);
    freshnessDeadlineTimer = undefined;
    renderedVerifiedAtUtc = undefined;
    stepperNodes.replaceChildren();
    milestoneList.replaceChildren();
    visitList.replaceChildren();
    visitEmpty.hidden = true;
    freshnessWarning.hidden = true;
  }
}

function renderFreshness(verifiedAtUtc, formOnly = false) {
  const state = freshnessState(verifiedAtUtc);
  freshnessWarning.dataset.state = state;
  headerVerifiedPill.dataset.freshness = state;
  freshnessWarning.hidden = state === 'current';
  if (state === 'stale') {
    document.getElementById('freshness-title').textContent = 'Update may be delayed';
    document.getElementById('freshness-copy').textContent = formOnly
      ? 'This snapshot is more than 24 hours old and confirms your initial request only. Please reply to the email that shared this link for the latest update.'
      : 'This verified snapshot is more than 24 hours old and may not reflect recent field changes. Please reply to the email that shared this link for a current update.';
  } else if (state === 'clockMismatch') {
    document.getElementById('freshness-title').textContent = 'Verification time needs review';
    document.getElementById('freshness-copy').textContent =
      'Your device clock and the verification timestamp do not align. Please reply to the email that shared this link for a current update.';
  }
}

function scheduleFreshnessDeadline(verifiedAtUtc, formOnly = false) {
  clearTimeout(freshnessDeadlineTimer);
  freshnessDeadlineTimer = undefined;
  renderedVerifiedAtUtc = verifiedAtUtc;
  if (freshnessState(verifiedAtUtc) !== 'current') return;
  const remaining = Date.parse(verifiedAtUtc) + STALE_AFTER_MS - Date.now();
  freshnessDeadlineTimer = setTimeout(() => {
    freshnessDeadlineTimer = undefined;
    if (renderedVerifiedAtUtc !== verifiedAtUtc || projectArea.hidden) return;
    renderFreshness(verifiedAtUtc, formOnly);
    if (freshnessState(verifiedAtUtc) === 'current') scheduleFreshnessDeadline(verifiedAtUtc, formOnly);
  }, Math.max(1, remaining + 1));
}

function renderStepperAndMilestones(vm) {
  const nodeItems = vm.steps.map((step) => {
    const li = document.createElement('li');
    li.className = 'stepper-node';
    li.dataset.state = step.state;
    const dot = document.createElement('span');
    dot.className = 'stepper-dot';
    dot.textContent = step.state === 'completed' ? '✓' : String(step.number);
    const label = document.createElement('span');
    label.className = 'stepper-label';
    label.textContent = step.title;
    li.append(dot, label);
    return li;
  });
  stepperNodes.replaceChildren(...nodeItems);

  // Fill progress rail across the 4 intervals between 5 nodes
  const highestActiveIndex = vm.steps.reduce((acc, step, idx) => (
    step.state === 'completed' || step.state === 'inProgress' ? idx : acc
  ), 0);
  const railPercent = Math.round((highestActiveIndex / (vm.steps.length - 1)) * 100);
  stepperTrackFill.style.width = `${railPercent}%`;

  const cards = vm.steps.map((step) => {
    const li = document.createElement('li');
    li.className = 'milestone-card';
    li.dataset.state = step.state;
    li.dataset.stepId = step.id;

    const top = document.createElement('div');
    top.className = 'milestone-card-top';

    const num = document.createElement('span');
    num.className = 'milestone-step-num';
    num.textContent = step.state === 'completed' ? '✓' : String(step.number);

    const badge = document.createElement('span');
    badge.className = 'milestone-badge';
    badge.textContent = step.statusLabel;

    top.append(num, badge);

    const heading = document.createElement('h3');
    heading.textContent = step.title;

    const detail = document.createElement('p');
    detail.textContent = step.detail;

    li.append(top, heading, detail);
    return li;
  });
  milestoneList.replaceChildren(...cards);
}

function renderVisits(vm) {
  visitEmpty.hidden = vm.visits.length > 0;
  visitEmpty.textContent = vm.visitEmptyText;

  const cards = vm.visits.map((visit) => {
    const item = document.createElement('li');
    item.className = 'visit-card';
    item.dataset.state = visit.state;
    item.dataset.visitRef = visit.ref;

    const top = document.createElement('div');
    top.className = 'visit-top';

    const name = document.createElement('div');
    const caption = document.createElement('span');
    caption.className = 'visit-caption';
    caption.textContent = visit.caption;
    const title = document.createElement('h3');
    title.textContent = visit.title;
    name.append(caption, title);

    const badge = document.createElement('span');
    badge.className = 'visit-badge';
    badge.textContent = visit.badge;

    top.append(name, badge);

    const explanation = document.createElement('p');
    explanation.textContent = visit.copy;

    item.append(top, explanation);
    return item;
  });
  visitList.replaceChildren(...cards);
}

function render(project) {
  const formOnly = project.schema === FORM_ONLY_SCHEMA;
  const vm = buildTrackerViewModel(project);

  projectArea.dataset.scope = vm.scope;
  document.getElementById('project-eyebrow').textContent = vm.header.eyebrow;
  document.getElementById('project-title').textContent = vm.header.title;
  document.getElementById('progress-count-text').textContent =
    `${vm.completedCount} of ${vm.totalSteps} Milestones Complete`;

  document.getElementById('meta-store-number').textContent = vm.header.storeNumber;
  document.getElementById('meta-city-state').textContent = vm.header.cityState;
  document.getElementById('meta-package-scope').textContent = vm.header.packageScope;

  const formattedVerified = timeFormat.format(new Date(project.lastVerifiedAtUtc));
  document.getElementById('source-time').textContent = formattedVerified;
  headerVerifiedText.textContent = `Last Verified: ${formattedVerified}`;

  document.getElementById('requested-date').textContent = vm.dates.requestedDateText;
  document.getElementById('requested-date-note').textContent = vm.dates.requestedDateNote;
  document.getElementById('confirmed-date').textContent = vm.dates.confirmedDateText;
  document.getElementById('confirmed-note').textContent = vm.dates.confirmedDateNote;
  document.getElementById('confirmed-date-block').classList.toggle('is-confirmed', vm.dates.isInstallConfirmed);

  document.getElementById('whats-next-heading').textContent = vm.whatsNext.title;
  document.getElementById('whats-next-body').textContent = vm.whatsNext.body;
  document.getElementById('other-work-orders-notice').textContent = vm.otherWorkOrdersNotice;

  renderFreshness(project.lastVerifiedAtUtc, formOnly);
  renderStepperAndMilestones(vm);
  renderVisits(vm);
  show('project');
  scheduleFreshnessDeadline(project.lastVerifiedAtUtc, formOnly);
}

async function refresh() {
  const sequence = ++currentLoad;
  activeFetch?.abort();
  activeFetch = new AbortController();
  show('loading');
  try {
    const { handle, key } = parseCapabilityLocation(window.location);
    if (!globalThis.crypto?.subtle) throw new Error('Secure browser context unavailable');
    const envelope = await readEncryptedStatus(handle, window.location.href, {
      signal: activeFetch.signal,
    });
    const project = await decryptProject(envelope, handle, key);
    if (sequence === currentLoad) render(project);
  } catch {
    if (sequence === currentLoad) show('unavailable');
  }
}

void refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
