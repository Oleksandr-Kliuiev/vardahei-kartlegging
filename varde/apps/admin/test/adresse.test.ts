// An address typed or pasted with the id in capitals opens the same workshop as the link Varde gives (15.12).
import type { ReactElement } from 'react';
import { expect, it } from 'vitest';
import { moved, resolve } from '../src/routes.js';

it('the workshop knows a version by its id in small letters, also from an address in capitals', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const element = resolve(`/admin/surveys/${id.toUpperCase()}`, '').element as ReactElement<{
    id: string;
  }>;
  expect([element.key, element.props.id]).toEqual([id, id]);
});

it('every address there has been leads to where its page is now (2.36)', () => {
  const r = '0f8fad5b-d9cb-469f-a165-70867728950e',
    c = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const round = `/admin/rounds/${r}`;
  for (const [from, to] of [
    ['/admin/samtalar', '/admin/rounds?slag=samtalar'],
    [`/admin/samtalar?ny=1&kundar=${c}`, `/admin/rounds?slag=samtalar&ny=1&kundar=${c}`],
    [`/admin/samtalar?runde=${r}`, `/admin/samtalar/runde/${r}`],
    [`/admin/samtalar/runde/${r}/innstillingar`, `/admin/samtalar/runde/${r}/kundar`],
    ['/admin/tiltak', '/admin?vis=kjem'],
    ['/admin/tiltak?ny=1', '/admin?vis=kjem&ny=1'],
    ['/admin/settings/sjekklister', '/admin/surveys/sjekklister'],
    ['/admin/surveys?ny=interview', '/admin/surveys/guidar?ny=1'],
    ['/admin/findings?rule=tryggleik.f8', '/admin/surveys/funn?rule=tryggleik.f8'],
    // The tabs of a round: the client is marked, and the text that was asked for is in the panel.
    [`${round}/framdrift`, `${round}/kundar?vis=framdrift`],
    [`${round}/framdrift?vald=${c}`, `${round}/kundar?vald=${c}&vis=framdrift`],
    [`${round}/utsending`, `${round}/kundar`],
    [`${round}/utsending?vald=${c}`, `${round}/kundar?vald=${c}`],
    [`${round}/utsending?kunde=${c}`, `${round}/kundar?vald=${c}&gjer=paminning`],
    [`${round}/utsending?kunde=${c}&tekst=invitasjon`, `${round}/kundar?vald=${c}&gjer=invitasjon`],
    [`${round}/utsending?oppgave=opne&kunde=${c}`, `${round}/kundar?vald=${c}`],
    [`${round}/rapportar`, `${round}/kundar`],
    [`${round}/rapportar?vald=${c}`, `${round}/kundar?vald=${c}`],
  ] as const) {
    const [path, search] = from.split('?');
    expect(moved(path!, search ? `?${search}` : ''), from).toBe(to);
    // And nowhere further: one step, never in circles.
    const [there, asks] = to.split('?');
    expect(moved(there!, asks ? `?${asks}` : ''), to).toBeNull();
  }
  // What has its page still, stays.
  for (const stays of [round, `${round}/rapportar/${c}`, `/admin/samtalar/${r}`, '/admin/surveys'])
    expect(moved(stays, '')).toBeNull();
});
