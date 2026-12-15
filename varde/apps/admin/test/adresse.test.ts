// An address typed or pasted with the id in capitals opens the same workshop as the link Varde gives (15.12).
import type { ReactElement } from 'react';
import { expect, it } from 'vitest';
import { resolve } from '../src/routes.js';

it('the workshop knows a version by its id in small letters, also from an address in capitals', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const element = resolve(`/admin/surveys/${id.toUpperCase()}`, '').element as ReactElement<{
    id: string;
  }>;
  expect([element.key, element.props.id]).toEqual([id, id]);
});
