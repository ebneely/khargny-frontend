import { describe, expect, it } from 'vitest';
import { en, ar } from '@5argny/core/copy';
import { adultsMax, bookProblem, bookState, clampParty, egpNumber, kidsMax, partyLine, partyTotal, pastStatus, tripTime } from './booking-rules';

describe('booking total', () => {
  it('adults only: adults × price', () => expect(partyTotal({ priceEgp: 600, kidPriceEgp: null }, 2, 0)).toBe(1200));
  it('kids with no kid price pay the adult price', () => expect(partyTotal({ priceEgp: 600, kidPriceEgp: null }, 2, 1)).toBe(1800));
  it('kids pay the kid price when the trip has one', () => expect(partyTotal({ priceEgp: 600, kidPriceEgp: 250 }, 2, 3)).toBe(1950));
  it('a kid price of 0 is free kids, not the adult price', () => expect(partyTotal({ priceEgp: 600, kidPriceEgp: 0 }, 1, 2)).toBe(600));
  it('an older server with no kidPriceEgp at all: the adult price', () => expect(partyTotal({ priceEgp: 450 }, 1, 1)).toBe(900));
  it('a free trip is 0 whatever the party', () => expect(partyTotal({ priceEgp: 0, kidPriceEgp: null }, 4, 3)).toBe(0));
  it('money is written with Western digits and commas', () => {
    expect(egpNumber(1250)).toBe('1,250');
    expect(egpNumber(600)).toBe('600');
    expect(egpNumber(1000000)).toBe('1,000,000');
  });
});

describe('stepper limits', () => {
  it('adults: at least 1, at most seats left minus kids', () => {
    expect(adultsMax(5, 0)).toBe(5);
    expect(adultsMax(5, 2)).toBe(3);
    expect(adultsMax(1, 0)).toBe(1);
    expect(adultsMax(3, 3)).toBe(1); // never below 1
  });
  it('kids: at least 0, at most seats left minus adults', () => {
    expect(kidsMax(5, 1)).toBe(4);
    expect(kidsMax(5, 5)).toBe(0);
    expect(kidsMax(1, 1)).toBe(0);
  });
  it('never more than 20 people in all, even with many seats', () => {
    expect(adultsMax(50, 0)).toBe(20);
    expect(adultsMax(50, 5)).toBe(15);
    expect(kidsMax(50, 1)).toBe(19);
    expect(kidsMax(50, 20)).toBe(0);
  });
  it('a party too big for the seats left shrinks: kids first, one adult stays', () => {
    expect(clampParty(2, 3, 3)).toEqual({ adults: 2, kids: 1 });
    expect(clampParty(4, 1, 2)).toEqual({ adults: 2, kids: 0 });
    expect(clampParty(3, 0, 0)).toEqual({ adults: 1, kids: 0 });
    expect(clampParty(2, 2, 10, false)).toEqual({ adults: 2, kids: 0 });
  });
});

describe('listing foot', () => {
  const now = Date.parse('2026-12-04T10:00:00Z');
  it('a live future trip with seats: Book', () => expect(bookState({ status: 'live', startsAt: '2026-12-13T05:00:00Z', seatsLeft: 3 }, now)).toBe('open'));
  it('no seats left: Full', () => expect(bookState({ status: 'live', startsAt: '2026-12-13T05:00:00Z', seatsLeft: 0 }, now)).toBe('full'));
  it('started: no Book button', () => expect(bookState({ status: 'live', startsAt: '2026-12-04T09:00:00Z', seatsLeft: 3 }, now)).toBe('none'));
  it('not live: no Book button', () => expect(bookState({ status: 'pending', startsAt: '2026-12-13T05:00:00Z', seatsLeft: 3 }, now)).toBe('none'));
});

describe('answers and words', () => {
  it('each refusal has its own meaning, never a raw code', () => {
    expect(bookProblem({ status: 409, code: 'NOT_ENOUGH_SEATS' })).toBe('seats');
    expect(bookProblem({ status: 409, code: 'ALREADY_BOOKED' })).toBe('already');
    expect(bookProblem({ status: 404, code: 'TRIP_NOT_FOUND' })).toBe('closed');
    expect(bookProblem({ status: 422, code: 'DISCLAIMER_REQUIRED' })).toBe('disclaimer');
    expect(bookProblem({ status: 401, code: 'UNAUTHORIZED' })).toBe('signin');
    expect(bookProblem({ status: 403, code: 'OWN_TRIP' })).toBe('ownTrip');
    expect(bookProblem({ status: 403, code: 'CHAT_OWN_TRIP' })).toBe('ownTrip');
    expect(bookProblem({ status: 500, code: 'INTERNAL' })).toBe('other');
    expect(bookProblem(new Error('offline'))).toBe('other');
  });
  it('the party line in both languages', () => {
    expect(partyLine(en.book, 2, 1)).toBe('2 adults + 1 kid');
    expect(partyLine(en.book, 1, 0)).toBe('1 adult');
    expect(partyLine(en.book, 3, 2)).toBe('3 adults + 2 kids');
    expect(partyLine(ar.book, 2, 1)).toBe('2 كبار + طفل واحد');
  });
  it('trip time: English AM/PM in Cairo', () => expect(tripTime('2026-12-13T05:00:00Z')).toBe('7:00 AM'));
  it('past status', () => {
    expect(pastStatus({ status: 'booked', trip: { status: 'live' } })).toBe('ended');
    expect(pastStatus({ status: 'cancelled', trip: { status: 'live' } })).toBe('cancelled');
    expect(pastStatus({ status: 'cancelled', trip: { status: 'cancelled' } })).toBe('cancelledByHost');
  });
});
