import { destinationsSpec } from './sync';
import { expeditionsSpec } from './expeditions';
import { momentsSpec } from './moments';
import { journeysSpec } from './journeys';
import { photosSpec } from './photos';
import { routesSpec } from './routes';
import { visitsSpec } from './visits';

/**
 * Every synced table, in push order: places, then visits and Moments that point at them, then photos,
 * so the server always knows a place before anything refers to it. Routes and journeys go last: they
 * can point at places, expeditions and (journeys) routes.
 */
export const SYNC_TABLES = [
  destinationsSpec,
  visitsSpec,
  momentsSpec,
  photosSpec,
  expeditionsSpec,
  routesSpec,
  journeysSpec,
];
