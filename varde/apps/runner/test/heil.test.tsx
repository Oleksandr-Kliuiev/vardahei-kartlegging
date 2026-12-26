// Names and amounts a line must not split, and what the survey's own parts say around them.
import { render } from 'preact';
import { describe, expect, it } from 'vitest';
import { ContactCard, VARDAHEI_CONTACT } from '../src/contact.js';
import { heil } from '../src/heil.js';

const parts = (text: string) => {
  const root = document.createElement('p');
  render(<>{heil(text)}</>, root);
  expect(root.textContent, 'the words themselves never change').toBe(text);
  return [...root.querySelectorAll('.heil')].map((e) => e.textContent);
};

describe('heil', () => {
  it('keeps a hyphenated name and a number with its word on one line', () => {
    expect(
      parts('Skriv inn initialane dine: 2 første og 3 siste. Eksempel: Ola Nordman = OLNOR'),
    ).toEqual(['2 første', '3 siste']);
    expect(parts('Kan dei tilsette bruke jobb-e-post og IT-utstyr?')).toEqual([
      'jobb-e-post',
      'IT-utstyr',
    ]);
    expect(parts('Ei verksemd med 10–30 tilsette kan tape 100 000–200 000 kr per dag')).toEqual([
      '10–30 tilsette',
      '100 000–200 000 kr',
    ]);
  });
  it('leaves alone what has nothing to keep, and what is longer than a narrow phone', () => {
    expect(parts('Kva rolle beskriv deg best?')).toEqual([]);
    expect(parts('sikkerheits- og programvareoppdateringar')).toEqual([]);
    expect(parts('IT-sikkerheitskulturundersøkinga')).toEqual([]);
  });
});

it('the contact card calls and writes, and still copies', () => {
  const root = document.createElement('div');
  render(<ContactCard contact={VARDAHEI_CONTACT} lang="nn" />, root);
  expect(
    [...root.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent]),
  ).toEqual([
    ['tel:+4793094567', '+47 930 94 567'],
    ['mailto:post@vardahei.no', 'post@vardahei.no'],
  ]);
  expect(root.querySelectorAll('button')).toHaveLength(2);
});
