import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FORM_ONLY_SCHEMA,
  LEGACY_PROJECT_SCHEMA,
  OBSERVED_SUBSET_SCHEMA,
  PROJECT_SCHEMA,
  ROSTER_PROJECT_SCHEMA,
  validateProject,
} from './crypto.mjs';
import { buildTrackerViewModel } from './tracker-model.mjs';

const handle = `p_${'b'.repeat(32)}`;
const EXPECTED_TITLES = [
  'Request Received',
  'Site Survey',
  'Line Run / Prep',
  'Installation',
  'Fire Up & Complete',
];

test('observed-v2 mid-flight project maps cleanly to 5 steps without confirming install date', () => {
  const project = validateProject({
    schema: OBSERVED_SUBSET_SCHEMA,
    slug: handle,
    customerRequestedDate: '2026-12-18',
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    store: {
      storeNumber: '4821',
      cityState: 'Columbus, OH',
      packageScope: 'Freestyle 9100 Upgrade & Line Run',
    },
    milestones: {
      requestReceived: 'complete',
      dateReview: 'pending',
      workOrders: 'pending',
      equipmentDelivery: 'pending',
      installation: 'pending',
      closeout: 'pending',
    },
    visits: [
      { ref: 'v_111111111111', visitType: 'Survey', observedStatus: 'Completed' },
      { ref: 'v_222222222222', visitType: 'LineRun', observedStatus: 'Scheduled' },
      { ref: 'v_333333333333', visitType: 'Install', observedStatus: 'PendingSchedule' },
    ],
  });

  const vm = buildTrackerViewModel(project);
  assert.deepEqual(vm.steps.map((s) => s.title), EXPECTED_TITLES);
  assert.deepEqual(vm.steps.map((s) => s.state), [
    'completed', 'completed', 'scheduled', 'pending', 'pending',
  ]);
  assert.deepEqual(vm.steps.map((s) => s.statusLabel), [
    'Completed', 'Completed', 'Scheduled', 'Pending', 'Pending',
  ]);
  assert.equal(vm.completedCount, 2);
  assert.equal(vm.dates.isInstallConfirmed, false);
  assert.equal(vm.dates.confirmedDateText, 'Not confirmed yet');
  assert.equal(vm.dates.requestedDateText, 'December 18, 2026');
  assert.equal(vm.header.storeNumber, '4821');
  assert.equal(vm.header.cityState, 'Columbus, OH');
  assert.equal(vm.header.packageScope, 'Freestyle 9100 Upgrade & Line Run');
  assert.match(vm.whatsNext.title, /Line Run \/ Prep/i);
  assert.match(vm.otherWorkOrdersNotice, /other work orders/i);

  // Ensure zero internal jargon leaks into rendered strings
  const serialized = JSON.stringify(vm);
  assert(!/thirsty/i.test(serialized), 'must not mention internal Thirsty system');
  assert(!/salesforce/i.test(serialized), 'must not mention Salesforce');
});

test('full v2 project with confirmed install date and active installation maps accurately', () => {
  const project = validateProject({
    schema: PROJECT_SCHEMA,
    slug: handle,
    customerRequestedDate: '2026-12-18',
    confirmedInstallDate: '2026-12-20',
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    milestones: {
      requestReceived: 'complete',
      dateReview: 'complete',
      workOrders: 'complete',
      equipmentDelivery: 'complete',
      installation: 'inProgress',
      closeout: 'pending',
    },
    visits: [
      { ref: 'v_111111111111', visitType: 'Survey', progress: 'complete' },
      { ref: 'v_222222222222', visitType: 'LineRun', progress: 'complete' },
      { ref: 'v_333333333333', visitType: 'Install', progress: 'inProgress' },
      { ref: 'v_444444444444', visitType: 'FireUp', progress: 'scheduled' },
    ],
  });

  const vm = buildTrackerViewModel(project);
  assert.deepEqual(vm.steps.map((s) => s.state), [
    'completed', 'completed', 'completed', 'inProgress', 'scheduled',
  ]);
  assert.equal(vm.dates.isInstallConfirmed, true);
  assert.equal(vm.dates.confirmedDateText, 'December 20, 2026');
  assert.equal(vm.header.hasStoreDetails, false);
  assert.equal(vm.header.storeNumber, 'Private Link');
  assert.match(vm.whatsNext.title, /Installation/i);
});

test('FORM-only project keeps steps 2-5 pending and never confirms install date', () => {
  const project = validateProject({
    schema: FORM_ONLY_SCHEMA,
    slug: handle,
    customerRequestedDate: '2027-01-10',
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    milestones: {
      requestReceived: 'complete',
      dateReview: 'pending',
      workOrders: 'pending',
      equipmentDelivery: 'pending',
      installation: 'pending',
      closeout: 'pending',
    },
    visits: [],
  });

  const vm = buildTrackerViewModel(project);
  assert.deepEqual(vm.steps.map((s) => s.state), [
    'completed', 'pending', 'pending', 'pending', 'pending',
  ]);
  assert.equal(vm.dates.isInstallConfirmed, false);
  assert.equal(vm.dates.confirmedDateText, 'Not confirmed yet');
  assert.equal(vm.visits.length, 0);
  assert.match(vm.otherWorkOrdersNotice, /behind the scenes/i);
});

test('roster-v1 and legacy v1 projects render all 5 steps gracefully', () => {
  const roster = validateProject({
    schema: ROSTER_PROJECT_SCHEMA,
    slug: handle,
    customerRequestedDate: null,
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    milestones: {
      requestReceived: 'complete',
      dateReview: 'pending',
      workOrders: 'inProgress',
      equipmentDelivery: 'pending',
      installation: 'pending',
      closeout: 'pending',
    },
    visits: [
      { ref: 'v_aaaaaaaaaaaa', visitType: 'Survey', observedStatus: 'InProgress' },
    ],
  });
  const rosterVm = buildTrackerViewModel(roster);
  assert.equal(rosterVm.steps[1].state, 'inProgress');
  assert.equal(rosterVm.dates.requestedDateText, 'Not provided');

  const legacy = validateProject({
    schema: LEGACY_PROJECT_SCHEMA,
    slug: handle,
    customerRequestedDate: '2026-12-15',
    confirmedInstallDate: null,
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    milestones: {
      requestReceived: 'complete',
      dateReview: 'pending',
      workOrders: 'pending',
      equipmentDelivery: 'pending',
      installation: 'pending',
      closeout: 'pending',
    },
  });
  const legacyVm = buildTrackerViewModel(legacy);
  assert.equal(legacyVm.steps.length, 5);
  assert.equal(legacyVm.dates.isInstallConfirmed, false);
});

test('privacy guardrails reject internal notes, pricing, contacts, and Salesforce URLs', () => {
  const base = {
    schema: OBSERVED_SUBSET_SCHEMA,
    slug: handle,
    customerRequestedDate: '2026-12-18',
    lastVerifiedAtUtc: '2026-12-09T18:00:00Z',
    milestones: {
      requestReceived: 'complete',
      dateReview: 'pending',
      workOrders: 'pending',
      equipmentDelivery: 'pending',
      installation: 'pending',
      closeout: 'pending',
    },
    visits: [],
  };

  // Extra top-level internal fields must fail closed
  assert.throws(() => validateProject({ ...base, internalNotes: 'Thirsty comment' }));
  assert.throws(() => validateProject({ ...base, pricing: '$4,200' }));
  assert.throws(() => validateProject({ ...base, providerContact: 'tech@vendor.example' }));
  assert.throws(() => validateProject({ ...base, salesforceUrl: 'https://sf.example/123' }));

  // Smuggling URLs, emails, or $ pricing inside optional store metadata must fail closed
  assert.throws(() => validateProject({
    ...base,
    store: { storeNumber: '4821', cityState: 'Columbus, OH', packageScope: 'Upgrade $2500' },
  }));
  assert.throws(() => validateProject({
    ...base,
    store: { storeNumber: '4821', cityState: 'tech@provider.com', packageScope: 'Upgrade' },
  }));
  assert.throws(() => validateProject({
    ...base,
    store: { storeNumber: '4821', cityState: 'Columbus, OH', packageScope: 'https://salesforce.com/x' },
  }));
});
