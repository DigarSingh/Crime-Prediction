import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, Plus, UserRound } from 'lucide-react';
import { normalizeContact, readContacts, saveContacts, temporaryContacts } from '../lib/trustedContacts';
import { Button, Card, PageHeader } from './ui';

const input = 'w-full rounded-lg bg-canvas border border-line-strong px-3 min-h-11 text-sm text-ink';

export function useContacts() {
  const [contacts, setContacts] = useState(() => {
    try { return readContacts(); } catch { return null; }
  });
  return [contacts, setContacts];
}

export function ContactList({ contacts, onChange }) {
  const [editing, setEditing] = useState(null);
  const [remove, setRemove] = useState(null);
  const [error, setError] = useState('');
  if (!contacts) return <p role="alert">Saved contacts are unavailable. Check device storage.</p>;

  function reset() {
    setEditing(null);
    setRemove(null);
    setError('');
  }
  function change(list) {
    try {
      saveContacts(list);
      onChange(list);
      reset();
    } catch { setError('Could not save the change. Check device storage.'); }
  }
  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const next = normalizeContact(data.get('label'), data.get('number'));
      if (contacts.some((item, index) => index !== editing && item.phone === next.phone)) {
        setError('That number is already saved.');
        return;
      }
      const list = contacts.slice();
      list[editing] = next;
      change(list);
    } catch (err) { setError(err.message); }
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-secondary leading-relaxed">
        {temporaryContacts
          ? 'On GitHub Pages, contacts last until you reload or close the page.'
          : 'Saved on this device only. Anyone with access to this app can see these contacts.'}
        {' '}Saving a contact never starts sharing.
      </p>
      {editing === null ? <>
        {contacts.map((person, index) => (
          <div key={person.phone} className="border-t border-line pt-3">
            <div className="flex items-center gap-3">
              <span className="grid place-items-center w-10 h-10 rounded-full bg-accent-soft text-accent shrink-0">
                <UserRound size={19} />
              </span>
              <div className="min-w-0 flex-1 break-words">
                <strong className="text-sm">{person.name}</strong>
                <p className="text-sm text-ink-secondary tabular-nums">{person.phone}</p>
              </div>
              <a href={`tel:${person.phone}`} aria-label={`Call ${person.name}`}
                className="grid place-items-center w-11 h-11 rounded-full border border-line text-accent shrink-0">
                <Phone size={17} />
              </a>
            </div>
            {remove === index ? (
              <div className="flex flex-wrap gap-2 items-center mt-2">
                <span className="text-sm">Remove this contact?</span>
                <Button variant="danger" size="sm" onClick={() => change(contacts.filter((_, i) => index !== i))}>Confirm removal</Button>
                <Button variant="secondary" size="sm" onClick={reset}>Cancel</Button>
              </div>
            ) : (
              <div className="flex gap-5 text-sm font-semibold pl-[52px]">
                <button type="button" className="min-h-10 text-accent" onClick={() => { reset(); setEditing(index); }}>Edit</button>
                <button type="button" className="min-h-10 text-risk-high" onClick={() => { reset(); setRemove(index); }}>Remove</button>
              </div>
            )}
          </div>
        ))}
        <Button className="w-full min-h-11" onClick={() => { reset(); setEditing(contacts.length); }}>
          <Plus size={16} /> Add trusted contact
        </Button>
      </> : (
        <form className="space-y-3" autoComplete="off" onSubmit={submit}>
          <label className="block text-sm font-semibold space-y-1">
            <span>Contact name</span>
            <input className={input} name="label" required maxLength={40} defaultValue={contacts[editing]?.name} />
          </label>
          <label className="block text-sm font-semibold space-y-1">
            <span>Phone number</span>
            <input className={input} name="number" type="tel" required maxLength={30} defaultValue={contacts[editing]?.phone} />
          </label>
          <div className="flex gap-2 flex-wrap">
            <Button type="submit" className="min-h-11">Save contact</Button>
            <Button variant="secondary" className="min-h-11" onClick={reset}>Cancel</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-risk-high text-sm">{error}</p>}
    </div>
  );
}

export default function TrustedContacts() {
  const [contacts, setContacts] = useContacts();
  return (
    <div className="max-w-xl mx-auto space-y-4">
      <PageHeader title="Trusted contacts" description="Call someone you trust or choose them for a journey SMS. You review every message before sending." />
      <Card><ContactList contacts={contacts} onChange={setContacts} /></Card>
      <Link to="/safe-route" className="block text-center text-sm text-accent font-semibold py-3">Plan a route →</Link>
    </div>
  );
}
