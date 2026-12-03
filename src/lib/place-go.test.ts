import { expect, test } from 'vitest';
import { addGo, goesShown, resetGoes } from './place-go';

test("a tap shows at once on top of the server's number", () => {
  resetGoes();
  expect(goesShown("a", 5)).toBe(5);
  addGo("a", 5);
  expect(goesShown("a", 5)).toBe(6);
  addGo("a", 5);
  expect(goesShown("a", 5)).toBe(7);
});

test("every card of the place agrees, other places are untouched", () => {
  resetGoes();
  addGo("a", 10);
  expect(goesShown("a", 10)).toBe(11);
  expect(goesShown("a", 10)).toBe(11); // a second card
  expect(goesShown("b", 10)).toBe(10);
});

test("when the server's refreshed number already holds the taps nothing is counted twice", () => {
  resetGoes();
  addGo("a", 5);
  addGo("a", 5);
  expect(goesShown("a", 7)).toBe(7); // server caught up
  expect(goesShown("a", 9)).toBe(9); // plus other people's taps
  expect(goesShown("a", 6)).toBe(7); // a stale card still shows ours
});

test("an unknown count stays unknown, never 0", () => {
  resetGoes();
  addGo("a", null);
  expect(goesShown("a", null)).toBe(null);
});
