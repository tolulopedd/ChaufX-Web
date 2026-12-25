"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Panel } from "../../components/admin-shell";
import { adminFilterButtonActiveClass, adminFilterButtonClass, adminInputClass, adminPrimaryButtonClass, adminSecondaryButtonClass } from "../../components/admin-primitives";
import { adminFetch } from "../../lib/api";

const labels = { DRIVER: "Approved drivers", CUSTOMER: "Registered customers" };
type Audience = keyof typeof labels;
type Person = { id: string; fullName: string; email: string; snapshot: string };
const displayPerson = (person: Pick<Person, "fullName" | "email">) => person.fullName + " · " + person.email;
type Group = { province: string; city: string; count: number; snapshot: string };
type Draft = { audience: Audience; province: string; city: string; subject: string; body: string };
type RecordItem = { id: string; createdAt: string; actor: { fullName: string } | null; details: Draft & { person?: Pick<Person, "fullName" | "email">; count: number; accepted: number } };
type Overview = { groups: Group[]; history: RecordItem[] };
const path = "/admin/audience-email";
const area = (g: Pick<Group, "province" | "city">) => [g.city, g.province].filter(Boolean).join(", ") || "All locations";
const blank = { province: "", city: "", subject: "", body: "" };
const field = "grid gap-1.5 text-sm font-medium text-slate-700";

type TemplateDraft = Pick<Draft, "audience" | "subject" | "body"> & { name: string };
type Template = TemplateDraft & { id: string; updatedAt: string };
const templatesPath = path + "/templates";

function PersonSearch({ audience, onSelect }: { audience: Audience; onSelect: (person: Person) => void }) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ matches: Person[]; more: boolean }>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!query.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await adminFetch<{ matches: Person[]; more: boolean }>(path + "/recipients", {
          method: "POST", body: JSON.stringify({ audience, query: query.trim() })
        });
        if (active) setResult(data);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Search failed.");
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [audience, query]);

  return <div className="grid min-w-0 gap-2">
    <label className={field}>Find a {audience === "DRIVER" ? "driver" : "customer"}
      <input type="search" className={adminInputClass} value={query} maxLength={254} autoComplete="off"
        placeholder="Name or email" onChange={e => {
          setQuery(e.target.value); setError(""); setResult(undefined);
        }} />
    </label>
    <div role="status" className="text-sm text-slate-500 empty:hidden">
      {error || (query.trim() && (!result ? "Searching…" : !result.matches.length ? "No eligible accounts found."
        : result.more ? "First 20 matches" : null))}
    </div>
    {result && result.matches.length > 0 && <div className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200">
      {result.matches.map(person => <button key={person.id} type="button" onClick={() => onSelect(person)}
        className="block w-full break-words px-3 py-2 text-left text-sm hover:bg-blue-50 focus:bg-blue-50">
        <span className="block font-semibold">{person.fullName}</span>
        <span className="block text-slate-600">{person.email}</span>
      </button>)}
    </div>}
  </div>;
}

export default function MailWorkspace({ children }: { children: ReactNode }) {
  const [view, setView] = useState<"inbox" | "mail" | "templates">("inbox");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateError, setTemplateError] = useState("");
  const [editor, setEditor] = useState<TemplateDraft | Template>();
  const [saving, setSaving] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [audience, setAudience] = useState<Audience>("DRIVER");
  const [individual, setIndividual] = useState(false);
  const [person, setPerson] = useState<Person>();
  const [drafts, setDrafts] = useState({ DRIVER: blank, CUSTOMER: blank });
  const draft = drafts[audience];
  const edit = (patch: Partial<typeof blank>) => setDrafts(prev => ({ ...prev, [audience]: { ...prev[audience], ...patch } }));
  const [overview, setOverview] = useState<Overview>();
  const [refresh, setRefresh] = useState(0);
  const [review, setReview] = useState<string>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (view === "inbox") return;
    let active = true;
    setLoadingTemplates(true);
    setTemplateError("");
    adminFetch<Template[]>(templatesPath)
      .then(rows => { if (active) setTemplates(rows); })
      .catch(err => { if (active) setTemplateError(err.message); })
      .finally(() => { if (active) setLoadingTemplates(false); });
    return () => { active = false; };
  }, [view]);

  useEffect(() => {
    if (view !== "mail") return;
    let active = true;
    setLoadError("");
    adminFetch<Overview>(path + "?audience=" + audience)
      .then(data => { if (active) setOverview(data); })
      .catch(reason => { if (active) setLoadError(reason.message); });
    return () => { active = false; };
  }, [audience, refresh, view]);

  const groups = overview?.groups ?? [];
  const provinces = groups.filter(g => g.province && !g.city).sort((a,b) => a.province.localeCompare(b.province));
  const cities = groups.filter(g => g.province === draft.province && g.city).sort((a,b) => a.city.localeCompare(b.city));
  const selected = individual ? (person && { snapshot: person.snapshot, count: 1 }) : groups.find(g => g.province === draft.province && g.city === draft.city);
  const destination = individual ? (person ? displayPerson(person) : "Choose one recipient") : labels[audience] + " · " + area(draft);
  const count = selected?.count ?? 0;
  const recipients = count + (count === 1 ? " recipient" : " recipients");

  async function send() {
    if (!review || !selected || sending || (individual && !person)) return;
    setSending(true);
    setError("");
    try {
      const result = await adminFetch<{ accepted: number }>(path, {
        method: "POST", body: JSON.stringify({
          ...draft, audience, snapshot: selected.snapshot, requestId: review,
          ...(individual ? { recipientId: person!.id, province: "", city: "" } : {})
        })
      });
      setNotice(`Email provider accepted ${result.accepted} of ${count} emails for ${destination}.`);
      setPerson(undefined);
      edit(blank);
      setReview(undefined);
      setOverview(undefined);
      setRefresh(n => n + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to confirm the send. Check recent emails.");
    } finally {
      setSending(false);
    }
  }

  function navigate(next: typeof view) {
    if (sending || saving || (editor && !window.confirm("Discard unsaved template changes?"))) return false;
    setEditor(undefined);
    setNotice("");
    setError("");
    setTemplateError("");
    setReview(undefined);
    setView(next);
    return true;
  }

  function applyTemplate(item: Template) {
    const current = drafts[item.audience];
    if ((current.subject || current.body) && !window.confirm("Replace the subject and message in this draft?")) return;
    if (!navigate("mail")) return;
    if (item.audience !== audience) { setOverview(undefined); setPerson(undefined); }
    setAudience(item.audience);
    setDrafts(prev => ({ ...prev, [item.audience]: { ...current, subject: item.subject, body: item.body } }));
  }

  function newTemplate(fromDraft = false) {
    if (navigate("templates")) setEditor({
      name: "", audience, subject: fromDraft ? draft.subject : "", body: fromDraft ? draft.body : ""
    });
  }

  async function saveTemplate(item: TemplateDraft | Template) {
    setSaving(true);
    setTemplateError("");
    const { name, subject, body, audience } = item;
    try {
      const saved = await adminFetch<Template>("id" in item ? templatesPath + "/" + item.id : templatesPath, {
        method: "id" in item ? "PUT" : "POST",
        body: JSON.stringify({ name, subject, body, audience, updatedAt: "updatedAt" in item ? item.updatedAt : undefined })
      });
      setTemplates(prev => [...prev.filter(t => t.id !== saved.id), saved].sort((a,b) => a.name.localeCompare(b.name)));
      setEditor(undefined);
      setNotice("Template saved.");
    } catch (err) {
      setTemplateError(err instanceof Error ? err.message : "Could not save the template.");
    } finally {
      setSaving(false);
    }
  }

  async function removeTemplate(item: Template) {
    if (!window.confirm("Delete “" + item.name + "” for all admins?")) return;
    setSaving(true);
    setTemplateError("");
    setNotice("");
    try {
      await adminFetch(templatesPath + "/" + item.id + "?updatedAt=" + encodeURIComponent(item.updatedAt), { method: "DELETE" });
      setTemplates(prev => prev.filter(t => t.id !== item.id));
      setNotice("Template deleted.");
    } catch (err) {
      setTemplateError(err instanceof Error ? err.message : "Could not delete the template.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        <button disabled={sending || saving} aria-pressed={view === "inbox"} className={view === "inbox" ? adminFilterButtonActiveClass : adminFilterButtonClass} onClick={() => navigate("inbox")}>Inbox</button>
        <button disabled={sending || saving} aria-pressed={view === "templates"} className={view === "templates" ? adminFilterButtonActiveClass : adminFilterButtonClass} onClick={() => navigate("templates")}>Email templates</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button disabled={sending || saving} className={adminSecondaryButtonClass} onClick={() => newTemplate()}>+ Add email template</button>
        <button disabled={sending || saving} className={adminPrimaryButtonClass + " inline-flex items-center gap-2"} aria-pressed={view === "mail"} onClick={() => navigate("mail")}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></svg>
          Send Mail
        </button>
      </div>
    </div>
    <div hidden={view !== "inbox"}>{children}</div>
    {templateError && <p role="alert" className="text-sm text-rose-700">{templateError}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {view === "templates" && (editor ? (
      <Panel title={"id" in editor ? "Edit email template" : "Add email template"}>
        <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void saveTemplate(editor); }}>
          <fieldset disabled={saving} className="grid min-w-0 gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={field}>Template name
                <input required autoFocus maxLength={80} className={adminInputClass} value={editor.name} onChange={e => setEditor({ ...editor, name: e.target.value })} />
              </label>
              <label className={field}>Audience
                <select className={adminInputClass} value={editor.audience} onChange={e => setEditor({ ...editor, audience: e.target.value as Audience })}>
                  <option value="DRIVER">Approved drivers</option>
                  <option value="CUSTOMER">Registered customers</option>
                </select>
              </label>
            </div>
            <label className={field}>Subject
              <input required maxLength={150} className={adminInputClass} value={editor.subject} onChange={e => setEditor({ ...editor, subject: e.target.value })} />
            </label>
            <label className={field}>Message
              <textarea required rows={9} maxLength={5000} className={adminInputClass} value={editor.body} onChange={e => setEditor({ ...editor, body: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={adminSecondaryButtonClass} onClick={() => { setEditor(undefined); setTemplateError(""); }}>Cancel</button>
              <button className={adminPrimaryButtonClass} disabled={loadingTemplates || !editor.name.trim() || !editor.subject.trim() || !editor.body.trim()}>{saving ? "Saving…" : "Save template"}</button>
            </div>
          </fieldset>
        </form>
      </Panel>
    ) : (
      <Panel title="Email templates">
        {loadingTemplates ? <p role="status">Loading templates…</p> : templates.length ? templates.map(item => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-4 first:pt-0 last:border-0">
            <div className="min-w-0 flex-1 basis-64 break-words">
              <span className="text-xs font-semibold text-indigo-700">{labels[item.audience]}</span>
              <h3 className="font-semibold">{item.name}</h3>
              <p className="text-sm text-slate-500">{item.subject}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button disabled={saving} className={adminSecondaryButtonClass} onClick={() => applyTemplate(item)}>Use template</button>
              <button disabled={saving} className={adminSecondaryButtonClass} onClick={() => { setNotice(""); setEditor(item); }}>Edit</button>
              <button disabled={saving} className="px-2 py-2 text-sm font-medium text-rose-700" onClick={() => removeTemplate(item)}>Delete</button>
            </div>
          </div>
        )) : !templateError && <p className="text-sm text-slate-500">No templates yet.</p>}
      </Panel>
    ))}
    {view === "mail" && <>
    {loadError && <p role="alert" className="mb-4 text-sm text-rose-700">{loadError}</p>}
    {review ? (
      <Panel title="Review email">
        <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
          <strong>{recipients}</strong> · <span className="break-all">{destination}</span>
        </div>
        <div className="my-5 break-words rounded-xl border border-slate-200 p-5">
          <h3 className="border-b border-slate-100 pb-3 text-lg font-semibold">{draft.subject.trim()}</h3>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6">{draft.body.trim()}</p>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button className={adminSecondaryButtonClass} disabled={sending} onClick={() => {
            setReview(undefined);
            if (error) { setPerson(undefined); setOverview(undefined); setRefresh(n => n + 1); }
          }}>{error ? "Refresh audience and edit" : "Edit email"}</button>
          <button className={adminPrimaryButtonClass} disabled={sending} onClick={send}>
            {sending ? "Sending…" : `Send to ${recipients}`}
          </button>
        </div>
      </Panel>
    ) : (
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(280px,2fr)_minmax(0,3fr)]">
        <Panel title="Recipients">
          <div className="grid gap-4">
            <label className={field}>Audience
              <select className={adminInputClass} value={audience} onChange={e => {
                setOverview(undefined); setPerson(undefined); setAudience(e.target.value as Audience); setNotice(""); setError("");
              }}>
                <option value="DRIVER">Approved drivers</option>
                <option value="CUSTOMER">Registered customers</option>
              </select>
            </label>
            <fieldset className="grid min-w-0 gap-2">
              <legend className="mb-1.5 text-sm font-medium text-slate-700">Send to</legend>
              <div className="grid grid-cols-2 gap-2">
                {["Group", "Individual"].map(option => {
                  const single = option === "Individual";
                  return <button key={option} type="button" aria-pressed={single === individual}
                    className={single === individual ? adminFilterButtonActiveClass : adminFilterButtonClass}
                    onClick={() => { if (single !== individual) { setIndividual(single); setPerson(undefined); setNotice(""); } }}>
                    {option}
                  </button>;
                })}
              </div>
            </fieldset>
            {individual ? (person ? (
              <div className="min-w-0 rounded-xl bg-blue-50 p-3 text-sm text-blue-950">
                <div className="flex items-center justify-between gap-2">
                  <strong>1 recipient</strong>
                  <button className="font-semibold underline" onClick={() => setPerson(undefined)}>Change</button>
                </div>
                <p className="mt-2 break-words font-medium">{person.fullName}</p>
                <p className="break-all">{person.email}</p>
              </div>
            ) : <PersonSearch key={audience} audience={audience} onSelect={setPerson} />) : <>
            <label className={field}>Province or territory
              <select className={adminInputClass} value={draft.province} onChange={e => edit({ province: e.target.value, city: "" })}>
                <option value="">All provinces and territories</option>
                {draft.province && !provinces.some(g => g.province === draft.province) && <option>{draft.province}</option>}
                {provinces.map(g => <option key={g.province} value={g.province}>{g.province} ({g.count})</option>)}
              </select>
            </label>
            <label className={field}>City
              <select className={adminInputClass} disabled={!draft.province} value={draft.city} onChange={e => edit({ city: e.target.value })}>
                <option value="">All cities</option>
                {draft.city && !cities.some(g => g.city === draft.city) && <option>{draft.city}</option>}
                {cities.map(g => <option key={g.city} value={g.city}>{g.city} ({g.count})</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between rounded-xl bg-blue-50 p-3 text-blue-900">
              <strong aria-live="polite">{overview ? recipients : loadError ? "Unavailable" : "Loading…"}</strong>
              <button className="text-sm font-semibold underline" onClick={() => { setOverview(undefined); setRefresh(n => n + 1); }}>Refresh</button>
            </div>
            </>}
          </div>
        </Panel>
        <Panel title="Compose email">
          <div className="grid gap-4">
            <label className={field}>Email template
              <select className={adminInputClass} value="" disabled={loadingTemplates || Boolean(templateError)} onChange={e => {
                const item = templates.find(t => t.id === e.target.value && t.audience === audience);
                if (item) applyTemplate(item);
              }}>
                <option value="">{loadingTemplates ? "Loading templates…" : "No template"}</option>
                {templates.filter(t => t.audience === audience).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className={field}>Subject
              <input className={adminInputClass} maxLength={150} value={draft.subject} onChange={e => edit({ subject: e.target.value })} />
            </label>
            <label className={field}>Message
              <textarea className={adminInputClass} rows={9} maxLength={5000} value={draft.body} onChange={e => edit({ body: e.target.value })} />
            </label>
            <div className="flex items-center justify-between gap-2">
              <button disabled={!draft.subject.trim() || !draft.body.trim()} className="text-sm font-medium text-blue-700 disabled:text-slate-400" onClick={() => newTemplate(true)}>Save as template</button>
              <button className={adminPrimaryButtonClass} disabled={!count || !draft.subject.trim() || !draft.body.trim()} onClick={() => {
                setReview(crypto.randomUUID()); setError(""); setNotice("");
              }}>Review email</button>
            </div>
          </div>
        </Panel>
      </div>
    )}
    <div className="mt-4">
      <Panel title="Recent emails">
        {!overview?.history.length && <p className="text-sm text-slate-500">{overview ? "No emails sent yet." : "History unavailable"}</p>}
        {overview?.history.map(({ id, details: d, createdAt, actor }) => <details key={id} className="border-b border-slate-100 py-3 last:border-0">
          <summary className="cursor-pointer break-words text-sm font-semibold">
            {d.subject} · {d.accepted}/{d.count} accepted
            <span className="mt-1 block text-xs font-normal text-slate-500">{labels[d.audience]} · {d.person ? displayPerson(d.person) : area(d)} · {actor?.fullName} · {new Date(createdAt).toLocaleString()}</span>
          </summary>
          <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm">{d.body}</p>
        </details>)}
      </Panel>
    </div>
    </>}
  </>;
}
