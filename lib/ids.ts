/** Event ids are random UUIDs. Anything else (e.g. an event code like "EV-01") is not a valid event link. */
export const isEventId = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
