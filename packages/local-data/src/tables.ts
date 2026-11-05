import { destinationsSpec } from './sync';
import { momentsSpec } from './moments';
import { visitsSpec } from './visits';

/**
 * Every synced table, in push order: places before the visits and Moments that point at them,
 * so the server always knows a place before anything refers to it.
 */
export const SYNC_TABLES = [destinationsSpec, visitsSpec, momentsSpec];
