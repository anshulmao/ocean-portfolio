// An optional free-swim destination, deliberately outside the guided route and its completion state.
export const FIELD_STATION = Object.freeze({
  id: 'field-station',
  title: 'Field Station',
  description: 'Research shelf · 24 m',
  position: Object.freeze([-36, -28, -29]),
});
export const fieldStationOffTour = status => !status || status === 'off' || status === 'free';
