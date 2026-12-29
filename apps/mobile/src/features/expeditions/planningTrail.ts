import { legDistancesM } from '@wandering/geo';
import type { Destination, Expedition } from '@wandering/local-data';

/**
 * The planning trail (ADR 0021): five steps that take an expedition from an idea to "charted".
 * Each step ticks itself off from what the expedition already holds, so there is nothing extra to
 * remember; when all five are done, the expedition earns its "Charted" stamp.
 */
export type PlanStep = 'dream' | 'places' | 'dates' | 'bookings' | 'ready';

export const PLAN_STEPS: readonly PlanStep[] = ['dream', 'places', 'dates', 'bookings', 'ready'];

export interface StepCopy {
  /** On the trail. */
  title: string;
  /** The friendly question at the top of the step. */
  question: string;
  /** One line under the question. */
  help: string;
  /** The trail's main button when this step is next. */
  next: string;
}

export const STEP_COPY: Record<PlanStep, StepCopy> = {
  dream: {
    title: 'The dream',
    question: 'What is this trip about?',
    help: 'Give it a name and a line on why you’re going. It’s what you’ll read on the road.',
    next: 'Next: say why you’re going',
  },
  places: {
    title: 'Places',
    question: 'Where will you go?',
    help: 'Search any city, town or spot, or pick from your wishlist. Add them in the order you’ll travel.',
    next: 'Next: choose your places',
  },
  dates: {
    title: 'Dates',
    question: 'When are you going?',
    help: 'The day you leave and the day you’re back.',
    next: 'Next: pick your dates',
  },
  bookings: {
    title: 'Getting there',
    question: 'How are you getting there?',
    help: 'Drop in an e-ticket and Wandering fills it in. Flights, stays, trains: once they’re all booked, this step is done.',
    next: 'Next: add your bookings',
  },
  ready: {
    title: 'Ready to go',
    question: 'What do you need before you leave?',
    help: 'A short list to tick off. When every item is ticked, the expedition is charted.',
    next: 'Next: get ready to go',
  },
};

const live = (x: Expedition) => x.bookings.filter((b) => b.status !== 'cancelled');

/** Whether a step is done, from what the expedition holds. */
export function stepDone(x: Expedition, step: PlanStep): boolean {
  switch (step) {
    case 'dream':
      return Boolean(x.title.trim() && x.intention?.trim());
    case 'places':
      return x.itinerary.length > 0;
    case 'dates':
      return Boolean(x.startDate && x.endDate);
    case 'bookings': {
      const b = live(x);
      return b.length > 0 && b.every((y) => y.status === 'booked');
    }
    case 'ready':
      return x.checklist.length > 0 && x.checklist.every((c) => c.done);
  }
}

/** Days from the first to the last day, both included. */
export function tripDays(x: Pick<Expedition, 'startDate' | 'endDate'>): number | null {
  if (!x.startDate || !x.endDate) return null;
  const ms = Date.parse(`${x.endDate}T00:00:00Z`) - Date.parse(`${x.startDate}T00:00:00Z`);
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 86_400_000) + 1 : null;
}

/** A few words under each step on the trail. */
export function stepSummary(x: Expedition, step: PlanStep): string | null {
  switch (step) {
    case 'dream':
      return x.intention?.trim() || null;
    case 'places':
      return x.itinerary.length
        ? `${x.itinerary.length} ${x.itinerary.length === 1 ? 'stop' : 'stops'}`
        : null;
    case 'dates': {
      const d = tripDays(x);
      return d ? `${d} ${d === 1 ? 'day' : 'days'}` : null;
    }
    case 'bookings': {
      const b = live(x);
      if (!b.length) return null;
      return `${b.filter((y) => y.status === 'booked').length} of ${b.length} booked`;
    }
    case 'ready':
      return x.checklist.length
        ? `${x.checklist.filter((c) => c.done).length} of ${x.checklist.length} ready`
        : null;
  }
}

export interface Trail {
  steps: { step: PlanStep; done: boolean; summary: string | null }[];
  doneCount: number;
  /** The first step still to do, or null when the expedition is charted. */
  next: PlanStep | null;
  complete: boolean;
}

export function planningTrail(x: Expedition): Trail {
  const steps = PLAN_STEPS.map((step) => ({
    step,
    done: stepDone(x, step),
    summary: stepSummary(x, step),
  }));
  const next = steps.find((s) => !s.done)?.step ?? null;
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, doneCount, next, complete: next === null };
}

/** The step after `step` on the trail, or null after the last. */
export function stepAfter(step: PlanStep): PlanStep | null {
  return PLAN_STEPS[PLAN_STEPS.indexOf(step) + 1] ?? null;
}

export function isPlanStep(v: unknown): v is PlanStep {
  return typeof v === 'string' && (PLAN_STEPS as readonly string[]).includes(v);
}

/** The numbers on a stamp: stops, days, distance along the stops, and bookings made. */
export function tripStats(x: Expedition, places: readonly Destination[]) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const points = x.itinerary.flatMap((s) => {
    const p = byId.get(s.destinationId);
    return p ? [p.location] : [];
  });
  const km = Math.round(legDistancesM(points).reduce((a, m) => a + m, 0) / 1000);
  return {
    stops: x.itinerary.length,
    days: tripDays(x),
    km,
    booked: x.bookings.filter((b) => b.status === 'booked').length,
  };
}

/** Today as YYYY-MM-DD, in the phone's own time zone (the day you'd write in a journal). */
export function todayLocal(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Ideas for the "Ready to go" list, one tap each. */
export const READY_SUGGESTIONS = [
  'Passport',
  'Visa',
  'Travel insurance',
  'Copies of tickets',
  'Phone charger',
  'Plug adapter',
  'Medicines',
  'Some local cash',
] as const;
