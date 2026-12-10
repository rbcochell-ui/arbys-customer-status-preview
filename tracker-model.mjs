import {
  FORM_ONLY_SCHEMA,
  LEGACY_PROJECT_SCHEMA,
  OBSERVED_SUBSET_SCHEMA,
  ROSTER_PROJECT_SCHEMA,
} from './crypto.mjs';

export const STEP_STATUS_LABELS = Object.freeze({
  completed: 'Completed',
  scheduled: 'Scheduled',
  inProgress: 'In Progress',
  pending: 'Pending',
});

export const CUSTOMER_VISIT_NAMES = Object.freeze({
  Survey: 'Site Survey',
  LineRun: 'Line Run / Prep',
  Install: 'Installation',
  FireUp: 'Fire Up',
  Other: 'Additional Service Visit',
  Undefined: 'Service Visit (Scope Pending)',
});

const VISIT_PROGRESS_DISPLAY = Object.freeze({
  notConfirmed: {
    state: 'pending',
    label: 'Pending',
    copy: 'Scheduling details are being confirmed by our service team.',
  },
  scheduled: {
    state: 'scheduled',
    label: 'Scheduled',
    copy: 'This visit is on the schedule. Timing may adjust as site readiness is finalized.',
  },
  inProgress: {
    state: 'inProgress',
    label: 'In Progress',
    copy: 'Field work for this visit is currently underway.',
  },
  complete: {
    state: 'completed',
    label: 'Completed',
    copy: 'Field work for this visit has been marked complete.',
  },
  cancelled: {
    state: 'pending',
    label: 'Canceled',
    copy: 'This visit was canceled. Any replacement work order will appear once verified.',
  },
});

const OBSERVED_STATUS_DISPLAY = Object.freeze({
  PendingSchedule: {
    state: 'pending',
    label: 'Pending',
    copy: 'Waiting for a confirmed service date.',
  },
  PendingReadiness: {
    state: 'pending',
    label: 'Pending',
    copy: 'Waiting for site readiness review before scheduling.',
  },
  Open: {
    state: 'pending',
    label: 'Pending',
    copy: 'Work order is open and awaiting scheduling.',
  },
  Scheduled: {
    state: 'scheduled',
    label: 'Scheduled',
    copy: 'This visit is scheduled. Dates may adjust if site readiness changes.',
  },
  InProgress: {
    state: 'inProgress',
    label: 'In Progress',
    copy: 'This visit is currently underway.',
  },
  PendingCloseout: {
    state: 'inProgress',
    label: 'In Progress',
    copy: 'Field work is wrapping up and awaiting final closeout verification.',
  },
  Completed: {
    state: 'completed',
    label: 'Completed',
    copy: 'This visit has been marked complete.',
  },
  Closed: {
    state: 'completed',
    label: 'Completed',
    copy: 'This work order has been closed.',
  },
  Cancelled: {
    state: 'pending',
    label: 'Canceled',
    copy: 'This visit was canceled.',
  },
  NeedsReview: {
    state: 'pending',
    label: 'Pending',
    copy: 'Linked to your request; our coordination team is reviewing the latest update.',
  },
});

const dateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
});

export function formatUtcDate(isoDate) {
  return isoDate ? dateFormat.format(new Date(`${isoDate}T00:00:00Z`)) : null;
}

function classifyVisit(visit, isObserved) {
  if (isObserved) {
    return OBSERVED_STATUS_DISPLAY[visit.observedStatus] ?? OBSERVED_STATUS_DISPLAY.NeedsReview;
  }
  return VISIT_PROGRESS_DISPLAY[visit.progress] ?? VISIT_PROGRESS_DISPLAY.notConfirmed;
}

function summarizeVisitsForType(visits, visitType, isObserved) {
  const matching = (visits ?? []).filter((visit) => visit.visitType === visitType);
  if (matching.length === 0) return { present: false, state: 'pending', cancelledOnly: false };

  const active = matching.filter((visit) => (
    isObserved ? visit.observedStatus !== 'Cancelled' : visit.progress !== 'cancelled'
  ));
  if (active.length === 0) return { present: true, state: 'pending', cancelledOnly: true };

  const states = active.map((visit) => classifyVisit(visit, isObserved).state);
  if (states.includes('inProgress')) return { present: true, state: 'inProgress', cancelledOnly: false };
  if (states.every((s) => s === 'completed')) return { present: true, state: 'completed', cancelledOnly: false };
  if (states.includes('completed') && states.includes('scheduled')) {
    return { present: true, state: 'inProgress', cancelledOnly: false };
  }
  if (states.includes('scheduled')) return { present: true, state: 'scheduled', cancelledOnly: false };
  if (states.includes('completed')) return { present: true, state: 'inProgress', cancelledOnly: false };
  return { present: true, state: 'pending', cancelledOnly: false };
}

function buildStep(number, id, title, state, detail) {
  return {
    number,
    id,
    title,
    state,
    statusLabel: STEP_STATUS_LABELS[state],
    detail,
  };
}

function buildWhatsNext(project, steps) {
  const formOnly = project.schema === FORM_ONLY_SCHEMA;
  const partial = project.schema === OBSERVED_SUBSET_SCHEMA;
  const allComplete = steps.every((step) => step.state === 'completed');

  if (formOnly) {
    return {
      title: 'Reviewing request & preparing work orders',
      body: 'We received your submission and are confirming scope and service scheduling. Your tracker will update as each field visit is verified.',
    };
  }

  if (allComplete) {
    return {
      title: 'Project Complete — All Milestones Verified',
      body: 'All field work and equipment milestones for this project are verified complete. If you need any follow-up assistance, reply to the email that shared this link.',
    };
  }

  const activeStep = steps.find((step) => step.state === 'inProgress')
    ?? steps.find((step) => step.state === 'scheduled')
    ?? steps.find((step) => step.state === 'pending');

  if (!activeStep) {
    return {
      title: 'Final closeout verification',
      body: 'Field visits are complete and our coordination team is completing final project closeout checks.',
    };
  }

  if (activeStep.state === 'inProgress') {
    return {
      title: `${activeStep.title} is currently underway`,
      body: activeStep.id === 'fireUpComplete'
        ? 'Final fire-up and closeout checks are in progress. We will mark this project complete once final records are verified.'
        : `Our field team is actively working on ${activeStep.title.toLowerCase()}. Once verified complete, we will move directly to the next milestone.`,
    };
  }

  if (activeStep.state === 'scheduled') {
    return {
      title: `Up next: ${activeStep.title} (Scheduled)`,
      body: activeStep.id === 'installation' && project.confirmedInstallDate
        ? `Installation is confirmed for ${formatUtcDate(project.confirmedInstallDate)}. Please ensure site access is ready for the field team.`
        : `${activeStep.title} is on the schedule. We will update this page once the visit is completed and the next phase is confirmed.`,
    };
  }

  if (activeStep.id === 'siteSurvey') {
    return {
      title: 'Up next: Site Survey scheduling',
      body: partial
        ? 'We are verifying site survey and preparation work orders for your location. Updates will appear here as visits are confirmed.'
        : 'Our service coordination team is arranging the site survey to confirm installation requirements.',
    };
  }

  if (activeStep.id === 'lineRunPrep') {
    return {
      title: 'Up next: Line Run / Prep coordination',
      body: 'Our team is coordinating line run and site prep work ahead of equipment installation.',
    };
  }

  if (activeStep.id === 'installation') {
    return {
      title: 'Up next: Confirming your installation date',
      body: project.confirmedInstallDate
        ? `Installation is confirmed for ${formatUtcDate(project.confirmedInstallDate)}.`
        : 'Your installation date has not been confirmed yet. Once prep is ready and the field team locks in the window, it will appear here.',
    };
  }

  return {
    title: 'Up next: Fire Up & final sign-off',
    body: 'Once installation is verified, our team will complete equipment fire-up and final closeout checks.',
  };
}

export function buildTrackerViewModel(project) {
  const formOnly = project.schema === FORM_ONLY_SCHEMA;
  const rosterOnly = project.schema === ROSTER_PROJECT_SCHEMA;
  const partial = project.schema === OBSERVED_SUBSET_SCHEMA;
  const legacy = project.schema === LEGACY_PROJECT_SCHEMA;
  const isObserved = rosterOnly || partial;
  const visits = Array.isArray(project.visits) ? project.visits : [];

  const surveySummary = summarizeVisitsForType(visits, 'Survey', isObserved);
  const lineRunSummary = summarizeVisitsForType(visits, 'LineRun', isObserved);
  const installSummary = summarizeVisitsForType(visits, 'Install', isObserved);
  const fireUpSummary = summarizeVisitsForType(visits, 'FireUp', isObserved);

  // Step 1: Request Received
  const requestedFormatted = formatUtcDate(project.customerRequestedDate);
  const step1 = buildStep(
    1,
    'requestReceived',
    'Request Received',
    'completed',
    requestedFormatted
      ? `Request logged with a requested target date of ${requestedFormatted} (unconfirmed).`
      : 'Your equipment request has been logged by our coordination team.',
  );

  // Step 2: Site Survey
  let step2State = surveySummary.state;
  let step2Detail = 'Awaiting site survey verification.';
  if (formOnly) {
    step2State = 'pending';
    step2Detail = 'Work-order tracking has not been linked to this snapshot yet.';
  } else if (surveySummary.present) {
    if (surveySummary.cancelledOnly) {
      step2Detail = 'A prior survey visit was canceled; next step is pending confirmation.';
    } else if (step2State === 'completed') {
      step2Detail = 'Site survey has been verified complete.';
    } else if (step2State === 'inProgress') {
      step2Detail = 'Site survey is currently in progress.';
    } else if (step2State === 'scheduled') {
      step2Detail = 'Site survey is scheduled with the field team.';
    } else {
      step2Detail = 'Site survey work order is open and awaiting scheduling.';
    }
  } else if (legacy) {
    if (project.milestones.installation === 'complete' || project.milestones.workOrders === 'complete') {
      step2State = 'completed';
      step2Detail = 'Pre-installation planning and survey requirements verified.';
    } else if (project.milestones.workOrders === 'inProgress') {
      step2State = 'inProgress';
      step2Detail = 'Pre-installation work orders are underway.';
    }
  } else if (partial) {
    step2Detail = 'No site survey verified in this snapshot yet; other work orders may exist.';
  }
  const step2 = buildStep(2, 'siteSurvey', 'Site Survey', step2State, step2Detail);

  // Step 3: Line Run / Prep
  let step3State = lineRunSummary.state;
  let step3Detail = 'Awaiting line run and site prep confirmation.';
  if (formOnly) {
    step3State = 'pending';
    step3Detail = 'Prep and line run status will appear once work orders are verified.';
  } else if (lineRunSummary.present) {
    if (lineRunSummary.cancelledOnly) {
      step3Detail = 'A prior line run visit was canceled; next step is pending confirmation.';
    } else if (step3State === 'completed') {
      step3Detail = 'Line run and site preparation are verified complete.';
    } else if (step3State === 'inProgress') {
      step3Detail = 'Line run and site prep work are currently underway.';
    } else if (step3State === 'scheduled') {
      step3Detail = 'Line run / prep visit is scheduled.';
    } else {
      step3Detail = 'Line run / prep work order is open and awaiting scheduling.';
    }
  } else if (!isObserved) {
    if (project.milestones.equipmentDelivery === 'complete' || project.milestones.installation === 'complete') {
      step3State = 'completed';
      step3Detail = 'Equipment and pre-install readiness have been verified.';
    } else if (project.milestones.equipmentDelivery === 'inProgress') {
      step3State = 'inProgress';
      step3Detail = 'Equipment and site preparation are currently in progress.';
    }
  } else if (partial) {
    step3Detail = 'No line run / prep verified in this snapshot yet; other work orders may exist.';
  }
  const step3 = buildStep(3, 'lineRunPrep', 'Line Run / Prep', step3State, step3Detail);

  // Step 4: Installation
  const confirmedFormatted = formatUtcDate(project.confirmedInstallDate);
  let step4State = installSummary.state;
  let step4Detail = confirmedFormatted
    ? `Confirmed for ${confirmedFormatted}.`
    : 'Installation date not confirmed yet.';
  if (formOnly) {
    step4State = 'pending';
    step4Detail = 'Installation has not been scheduled or verified in this snapshot.';
  } else if (!isObserved) {
    if (project.milestones.installation === 'complete') {
      step4State = 'completed';
      step4Detail = confirmedFormatted
        ? `Equipment installation completed (${confirmedFormatted}).`
        : 'Equipment installation has been verified complete.';
    } else if (project.milestones.installation === 'inProgress' || installSummary.state === 'inProgress') {
      step4State = 'inProgress';
      step4Detail = confirmedFormatted
        ? `Installation is in progress (${confirmedFormatted}).`
        : 'Installation field work is currently underway.';
    } else if (installSummary.state === 'scheduled' || confirmedFormatted) {
      step4State = 'scheduled';
      step4Detail = confirmedFormatted
        ? `Confirmed installation date: ${confirmedFormatted}.`
        : 'Installation visit is scheduled. Final date confirmation pending.';
    }
  } else if (installSummary.present) {
    if (installSummary.cancelledOnly) {
      step4Detail = 'A prior installation visit was canceled; updated scheduling is pending.';
    } else if (step4State === 'completed') {
      step4Detail = 'Installation visit is marked complete in verified records.';
    } else if (step4State === 'inProgress') {
      step4Detail = 'Installation visit is currently underway.';
    } else if (step4State === 'scheduled') {
      step4Detail = 'Installation visit is scheduled (final install date not yet confirmed in this view).';
    } else {
      step4Detail = 'Installation work order is open; date not confirmed yet.';
    }
  } else if (partial) {
    step4Detail = 'Installation not yet verified in this snapshot; other work orders may exist.';
  }
  const step4 = buildStep(4, 'installation', 'Installation', step4State, step4Detail);

  // Step 5: Fire Up & Complete
  let step5State = fireUpSummary.state;
  let step5Detail = 'Awaiting equipment fire-up and final closeout verification.';
  if (formOnly) {
    step5State = 'pending';
    step5Detail = 'Fire-up and project closeout will be verified after installation.';
  } else if (!isObserved) {
    if (project.milestones.closeout === 'complete') {
      step5State = 'completed';
      step5Detail = 'Equipment fire-up and final closeout are verified complete.';
    } else if (project.milestones.closeout === 'inProgress'
      || fireUpSummary.state === 'inProgress'
      || fireUpSummary.state === 'completed') {
      step5State = 'inProgress';
      step5Detail = fireUpSummary.state === 'completed'
        ? 'Fire-up visit is complete; final project closeout is being verified.'
        : 'Fire-up and closeout checks are currently underway.';
    } else if (fireUpSummary.state === 'scheduled') {
      step5State = 'scheduled';
      step5Detail = 'Equipment fire-up visit is scheduled.';
    }
  } else if (fireUpSummary.present) {
    if (fireUpSummary.cancelledOnly) {
      step5Detail = 'A prior fire-up visit was canceled; updated scheduling is pending.';
    } else if (step5State === 'completed') {
      step5Detail = 'Fire-up visit is marked complete. Final project closeout is still being verified.';
    } else if (step5State === 'inProgress') {
      step5Detail = 'Fire-up visit is currently underway.';
    } else if (step5State === 'scheduled') {
      step5Detail = 'Fire-up visit is scheduled.';
    } else {
      step5Detail = 'Fire-up work order is open and awaiting scheduling.';
    }
  } else if (partial) {
    step5Detail = 'Fire-up not yet verified in this snapshot; final closeout pending.';
  }
  const step5 = buildStep(5, 'fireUpComplete', 'Fire Up & Complete', step5State, step5Detail);

  // Keep the 5-step bar consistent: if Installation or Fire Up is already complete,
  // earlier unlinked prep steps (e.g. single-visit remodels with no separate Survey/Line Run)
  // shouldn't sit awkwardly as Pending behind a Completed install.
  const installOrFireComplete = step4State === 'completed' || step5State === 'completed';
  if (!formOnly && installOrFireComplete) {
    if (!surveySummary.present && step2.state === 'pending') {
      step2.state = 'completed';
      step2.statusLabel = STEP_STATUS_LABELS.completed;
      step2.detail = 'Pre-installation planning verified (no separate survey required).';
    }
    if (!lineRunSummary.present && step3.state === 'pending') {
      step3.state = 'completed';
      step3.statusLabel = STEP_STATUS_LABELS.completed;
      step3.detail = 'Site preparation verified ahead of installation.';
    }
  }

  const steps = [step1, step2, step3, step4, step5];
  const completedCount = steps.filter((step) => step.state === 'completed').length;
  const progressPercent = Math.round((completedCount / steps.length) * 100);

  const hasStoreDetails = Boolean(project.store);
  const storeNumber = hasStoreDetails ? project.store.storeNumber : 'Private Link';
  const cityState = hasStoreDetails ? project.store.cityState : "Arby's Location";
  const packageScope = hasStoreDetails
    ? project.store.packageScope
    : formOnly
      ? 'Equipment Request (Intake Confirmed)'
      : 'Beverage Equipment Installation';

  const mappedVisits = visits.map((visit, index) => {
    const display = classifyVisit(visit, isObserved);
    return {
      ref: visit.ref,
      shortRef: visit.ref.slice(2).toUpperCase(),
      caption: partial
        ? `Verified Work Order · Ref ${visit.ref.slice(2).toUpperCase()}`
        : `Work Order ${index + 1} · Ref ${visit.ref.slice(2).toUpperCase()}`,
      title: CUSTOMER_VISIT_NAMES[visit.visitType] ?? 'Service Visit',
      state: display.state,
      badge: display.label,
      copy: display.copy,
    };
  });

  const visitEmptyText = mappedVisits.length > 0
    ? ''
    : legacy
      ? 'Individual work-order records are not published in this view.'
      : formOnly
        ? 'Work-order details have not been linked yet. Coordination may already be underway.'
        : partial
          ? 'No work orders have been verified in this snapshot yet. Other work orders may exist.'
          : 'No individual work orders are currently listed for this request.';

  const otherWorkOrdersNotice = formOnly
    ? 'This view confirms your initial request only. Work orders may already be in progress behind the scenes and will appear here once verified.'
    : partial
      ? 'Showing work orders verified to date; other work orders or scheduling steps may exist and will appear here as they are confirmed.'
      : 'Additional work orders or behind-the-scenes coordination steps may exist for your project and will reflect here as they are verified.';

  return {
    scope: formOnly ? 'form-only' : partial ? 'partial' : rosterOnly ? 'roster' : 'full',
    isLimitedView: formOnly || partial,
    header: {
      eyebrow: formOnly
        ? 'Request Confirmed'
        : partial
          ? 'Verified Progress Snapshot'
          : 'Equipment Milestone Tracker',
      title: hasStoreDetails
        ? `Arby's Store #${project.store.storeNumber}`
        : 'Equipment Installation Status',
      storeNumber,
      cityState,
      packageScope,
      hasStoreDetails,
    },
    dates: {
      requestedDateText: requestedFormatted ?? 'Not provided',
      requestedDateNote: 'Requested target date — planning estimate only, not a confirmed appointment.',
      confirmedDateText: confirmedFormatted ?? 'Not confirmed yet',
      confirmedDateNote: confirmedFormatted
        ? 'Confirmed by our service coordination team.'
        : 'A confirmed installation date will appear here once finalized.',
      isInstallConfirmed: Boolean(confirmedFormatted),
    },
    steps,
    completedCount,
    totalSteps: steps.length,
    progressPercent,
    whatsNext: buildWhatsNext(project, steps),
    otherWorkOrdersNotice,
    visits: mappedVisits,
    visitEmptyText,
  };
}
