import { useState, type FormEvent } from 'react';
import { mutate } from './api.js';
import { MerkelappFelt, tagsOf } from './merkelappar.js';
import type { Client } from './models.js';
import { ErrorMessage, useAction, useClients } from './queries.js';

/** A new client, or the name and tags of one (2.17: on the client's own page). No head count
 * (01.12): the clients seldom know it exactly, so the answers that come are the whole. */
export function ClientForm({
  client,
  onSaved,
}: {
  client?: Client;
  onSaved?: (saved: Client) => void;
}) {
  const action = useAction();
  const clients = useClients();
  const [tags, setTags] = useState<string[]>(client?.tags ?? []);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget,
      data = new FormData(element);
    action.mutate(
      () =>
        mutate<Client>(
          client ? `/api/admin/clients/${client.id}` : '/api/admin/clients',
          client ? 'PUT' : 'POST',
          {
            name: data.get('name'),
            tags,
          },
        ),
      {
        onSuccess: (saved) => {
          if (!client) {
            element.reset();
            setTags([]);
          }
          onSaved?.(saved as Client);
        },
      },
    );
  }
  return (
    <form className="editor-form" onSubmit={submit}>
      <label>
        Kundenamn
        <input name="name" required maxLength={200} defaultValue={client?.name ?? ''} />
      </label>
      <MerkelappFelt value={tags} known={tagsOf(clients.data ?? [])} onChange={setTags} />
      <button disabled={action.isPending}>{client ? 'Lagre kunde' : 'Opprett kunde'}</button>
      <ErrorMessage error={action.error} />
    </form>
  );
}
