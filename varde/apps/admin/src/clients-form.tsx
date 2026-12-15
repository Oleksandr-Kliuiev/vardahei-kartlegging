import type { FormEvent } from 'react';
import { useFormDraft } from './form-draft.js';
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
  const draft = useFormDraft(
    client ? null : 'client',
    { name: client?.name ?? '', tags: client?.tags ?? [] },
    action.isPending,
    undefined,
    'client',
  );
  const { tags, name } = draft.value;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget,
      data = new FormData(element);
    action.mutate(
      async () => {
        const saved = await mutate<Client>(
          client ? `/api/admin/clients/${client.id}` : '/api/admin/clients',
          client ? 'PUT' : 'POST',
          {
            name: data.get('name'),
            tags,
          },
        );
        // The write is complete even while the client lists are refreshing.
        draft.finish();
        return saved;
      },
      {
        onSuccess: (saved) => {
          if (!client) {
            element.reset();
          }
          onSaved?.(saved as Client);
        },
      },
    );
  }
  return (
    <form className="editor-form" onSubmit={submit}>
      {draft.notice}
      <label>
        Kundenamn
        <input
          name="name"
          onChange={(e) => draft.field('name')(e.target.value)}
          required
          maxLength={200}
          value={name}
        />
      </label>
      <MerkelappFelt
        value={tags}
        known={tagsOf(clients.data ?? [])}
        onChange={draft.field('tags')}
      />
      <button disabled={action.isPending}>{client ? 'Lagre kunde' : 'Opprett kunde'}</button>
      <ErrorMessage error={action.error} />
    </form>
  );
}
