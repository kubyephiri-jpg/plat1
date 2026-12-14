import { useEffect, useMemo, useState } from 'react';
import './phase-two.css';
import type { User } from 'firebase/auth';
import { getIdToken } from 'firebase/auth';
import {
  collection, doc, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import { BACKEND_BASE_URL } from '@/lib/backend';
import {
  AlertTriangle, Check, CheckCheck, ChevronLeft, ChevronRight, CircleHelp, Clock3,
  Eye, MessageSquare, RefreshCw, Send, ShieldCheck, Store, Truck, Users, X,
} from 'lucide-react';

type RecordData = Record<string, any> & { id: string };
type PhaseProps = { user: User; db: Firestore; path: string; navigate: (path: string) => void };

const DRIVER_FIELDS = [
  ['Profile', ['firstName', 'lastName', 'dob', 'phone', 'email', 'place', 'role']],
  ['Documents', ['idNumber', 'licenseNumber', 'licenseExpiry']],
  ['Vehicle', ['brand', 'model', 'productionYear', 'color', 'plateNumber', 'type', 'maxSeats', 'tonnage', 'refrigerationType', 'cargoType']],
  ['Services & categories', ['services', 'pricingCategory', 'vehicleCategory']],
];
const DRIVER_IMAGES = ['profilePicture', 'idFront', 'idBack', 'licenseImage', 'selfieWithLicense', 'carImage', 'registrationCertificate', 'vehicleLicense'];
const STORE_FIELDS = ['storeName', 'firstName', 'surname', 'phone', 'email', 'category', 'address', 'location', 'openingHours'];
const REJECT_REASONS = ['ID photo unclear', 'Licence expired', 'Vehicle photo missing', 'Details do not match documents'];
const AUDIENCES = [
  ['clients_all', 'All clients'], ['drivers_all', 'All drivers'], ['drivers_bicycle', 'Bicycle drivers'],
  ['drivers_women', 'Women drivers'], ['drivers_motorbike', 'Motorbike drivers'], ['drivers_bus', 'Bus drivers'],
  ['drivers_refrigerated', 'Refrigerated vehicles'], ['drivers_open_truck', 'Open trucks'], ['drivers_closed_truck', 'Closed trucks'],
  ['drivers_car', 'Car drivers'], ['drivers_tuktuk', 'Tuk-tuk drivers'], ['stores_all', 'All stores'],
  ['stores_food', 'Food stores'], ['stores_clothes', 'Clothing stores'], ['stores_hardware', 'Hardware stores'],
  ['stores_market', 'Market stores'], ['stores_small_shop', 'Small shops'], ['drivers_score_below_20', 'Score below 20'],
  ['drivers_score_below_40', 'Score below 40'], ['drivers_score_below_50', 'Score below 50'],
  ['drivers_score_below_60', 'Score below 60'], ['drivers_score_below_80', 'Score below 80'], ['drivers_score_below_90', 'Score below 90'],
];

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  return /permission-denied|Missing or insufficient permissions/i.test(message)
    ? 'Access denied. Your admin account may not have permission for this collection.'
    : message;
}
function dateText(value: any) {
  if (!value) return '—';
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function display(value: any) {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (value instanceof Date || typeof value?.toDate === 'function') return dateText(value);
  if (typeof value === 'object') return Object.entries(value).map(([k, v]) => `${k}: ${String(v ?? '')}`).join(' · ') || '—';
  return String(value);
}
function maskedAccount(value: unknown) {
  const source = value && typeof value === 'object'
    ? (value as Record<string, unknown>).accountNumber ?? (value as Record<string, unknown>).accountNo ?? (value as Record<string, unknown>).number ?? (value as Record<string, unknown>).value ?? ''
    : value;
  const digits = String(source ?? '').replace(/\D/g, '');
  return digits ? `${'•'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}` : '—';
}
function useLiveCollection(db: Firestore, collectionName: string, constraints: any[] = [], key = collectionName) {
  const [rows, setRows] = useState<RecordData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    setLoading(true); setError('');
    const q = query(collection(db, collectionName), ...constraints);
    return onSnapshot(q, snap => {
      setRows(snap.docs.map(item => ({ id: item.id, ...item.data() })));
      setLoading(false); setError('');
    }, err => { setError(errorText(err)); setLoading(false); });
  }, [db, collectionName, key]);
  return { rows, loading, error };
}
function Notice({ text, kind = 'error' }: { text: string; kind?: 'error' | 'success' }) {
  return <div className={`p2-notice ${kind}`} role="status">{kind === 'success' ? <Check size={15} /> : <AlertTriangle size={15} />}{text}</div>;
}
function LoadState({ loading, error, retry }: { loading: boolean; error: string; retry?: () => void }) {
  if (loading) return <div className="p2-skeleton-stack" aria-label="Loading"><div /><div /><div /></div>;
  if (error) return <div className="p2-empty error"><AlertTriangle /><h3>Could not load this view</h3><p>{error}</p>{retry && <button className="secondary-btn" onClick={retry}><RefreshCw size={14} /> Retry</button>}</div>;
  return null;
}
function Heading({ eyebrow, title, subtitle, right }: { eyebrow: string; title: string; subtitle: string; right?: React.ReactNode }) {
  return <div className="page-heading p2-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="page-subtitle">{subtitle}</p></div>{right}</div>;
}
function Empty({ title, text }: { title: string; text: string }) {
  return <div className="p2-empty"><CircleHelp /><h3>{title}</h3><p>{text}</p></div>;
}
function StatusPill({ status }: { status: string }) {
  return <span className={`p2-status ${status?.toLowerCase() || 'unknown'}`}>{status || 'unknown'}</span>;
}
function DataField({ label, value }: { label: string; value: any }) {
  return <div className="p2-data-field"><span>{label}</span><strong>{display(value)}</strong></div>;
}
function recordValue(record: RecordData, field: string) {
  if (record[field] !== undefined) return record[field];
  for (const section of ['profile', 'documents', 'vehicle']) {
    const value = record[section]?.[field];
    if (value !== undefined) return value;
  }
  return undefined;
}
function imageUrl(value: unknown) {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
  if (value && typeof value === 'object') {
    const candidate = (value as Record<string, unknown>).url ?? (value as Record<string, unknown>).secure_url;
    return typeof candidate === 'string' && /^https?:\/\//i.test(candidate) ? candidate : '';
  }
  return '';
}
function Photos({ record, fields, onOpen }: { record: RecordData; fields: string[]; onOpen: (images: { label: string; url: string }[], index: number) => void }) {
  const images = fields.map(field => ({ label: field, url: imageUrl(recordValue(record, field)) })).filter(image => image.url);
  if (!images.length) return <div className="p2-no-photo">No images provided</div>;
  return <div className="p2-photo-grid">{images.map((image, i) => <button className="p2-photo" key={image.label} onClick={() => onOpen(images, i)} aria-label={`View ${image.label}`}><img src={image.url} alt={image.label} /><span>{image.label}</span></button>)}</div>;
}
function ImageViewer({ images, index, close, setIndex }: { images: { label: string; url: string }[]; index: number; close: () => void; setIndex: (i: number) => void }) {
  const [zoom, setZoom] = useState(false);
  useEffect(() => setZoom(false), [index]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowRight') setIndex((index + 1) % images.length);
      if (event.key === 'ArrowLeft') setIndex((index - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [close, images.length, index, setIndex]);
  return <div className="p2-viewer" role="dialog" aria-modal="true" aria-label="Image viewer"><button className="p2-viewer-close" onClick={close} aria-label="Close"><X /></button><button className="p2-viewer-nav prev" onClick={() => setIndex((index - 1 + images.length) % images.length)} aria-label="Previous image"><ChevronLeft /></button><div className="p2-viewer-content"><img className={zoom ? 'zoom' : ''} onClick={() => setZoom(!zoom)} src={images[index].url} alt={images[index].label} /><div>{images[index].label} · {index + 1} of {images.length} · click image to {zoom ? 'fit' : 'zoom'}</div></div><button className="p2-viewer-nav next" onClick={() => setIndex((index + 1) % images.length)} aria-label="Next image"><ChevronRight /></button></div>;
}

export function PhaseTwoSection({ user, db, path, navigate }: PhaseProps) {
  if (path === '/overview') return <Overview db={db} />;
  if (path === '/approvals/drivers' || path === '/approvals/stores') return <Approvals key={path} db={db} user={user} kind={path.endsWith('drivers') ? 'driver' : 'store'} navigate={navigate} />;
  if (path === '/flags') return <Flags db={db} user={user} navigate={navigate} />;
  if (path === '/messages/one') return <SendOne db={db} user={user} />;
  if (path === '/messages/broadcast') return <Broadcast db={db} user={user} />;
  if (path === '/messages/replies') return <Replies db={db} />;
  if (path === '/support') return <Support db={db} user={user} />;
  return <Empty title="Section unavailable" text="Choose an operations section from the sidebar." />;
}

function Overview({ db }: { db: Firestore }) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    Promise.all([
      getCountFromServer(query(collection(db, 'drivers'), where('verificationStatus', '==', 'pending'))),
      getCountFromServer(query(collection(db, 'stores'), where('verificationStatus', '==', 'pending'))),
      getCountFromServer(query(collection(db, 'platformFlags'), where('status', '==', 'open'))),
      getCountFromServer(query(collection(db, 'supportThreads'), where('status', '==', 'unread'))),
      getCountFromServer(query(collection(db, 'notifications'), where('createdAt', '>=', start))),
    ]).then(results => {
      if (active) { setCounts({ drivers: results[0].data().count, stores: results[1].data().count, flags: results[2].data().count, support: results[3].data().count, notifications: results[4].data().count }); setError(''); }
    }).catch(err => active && setError(errorText(err))).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [db, refresh]);
  const cards = [
    { key: 'drivers', label: 'Pending drivers', icon: Truck, href: '/approvals/drivers', note: 'Verification queue' },
    { key: 'stores', label: 'Pending stores', icon: Store, href: '/approvals/stores', note: 'Verification queue' },
    { key: 'flags', label: 'Open flags', icon: AlertTriangle, href: '/flags', note: 'Needs review' },
    { key: 'support', label: 'Unread support', icon: MessageSquare, href: '/support', note: 'Customer conversations' },
    { key: 'notifications', label: 'Notifications sent today', icon: Send, href: '/messages/broadcast', note: 'Since local midnight' },
  ];
  return <div className="content-wrap p2-wrap"><Heading eyebrow="Operations / Live overview" title="Good work starts with a clear queue." subtitle="Live operational counts from Aletwende collections." right={<button className="secondary-btn" onClick={() => { setLoading(true); setRefresh(v => v + 1); }} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} />{loading ? 'Refreshing…' : 'Refresh'}</button>} />
    {error && <Notice text={error} />}
    {loading && !counts ? <div className="p2-metric-grid">{cards.map(card => <div className="p2-metric skeleton" key={card.key} />)}</div> : <div className="p2-metric-grid">{cards.map((card, index) => <a className={`p2-metric metric-${index}`} href={card.href} key={card.key}><div className="p2-metric-icon"><card.icon size={18} /></div><span>{card.label}</span><strong>{counts?.[card.key] ?? '—'}</strong><small>{card.note}</small></a>)}</div>}
    <section className="p2-panel p2-overview-note"><div className="p2-panel-heading"><div><span className="eyebrow">Today’s operations</span><h2>Keep the queue moving</h2></div><ShieldCheck size={21} /></div><div className="p2-quick-links"><a href="/approvals/drivers">Review drivers <ChevronRight size={15} /></a><a href="/flags">Resolve account flags <ChevronRight size={15} /></a><a href="/support">Open support inbox <ChevronRight size={15} /></a></div></section>
  </div>;
}

function Approvals({ db, user, kind, navigate }: { db: Firestore; user: User; kind: 'driver' | 'store'; navigate: (path: string) => void }) {
  const source = kind === 'driver' ? 'drivers' : 'stores';
  const [tab, setTab] = useState('pending');
  const { rows, loading, error } = useLiveCollection(db, source, [where('verificationStatus', '==', tab)], tab);
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; kind: 'error' | 'success' } | null>(null);
  const [viewer, setViewer] = useState<{ images: { label: string; url: string }[]; index: number } | null>(null);
  const filtered = rows.filter(row => row.verificationStatus === tab);
  const review = async (decision: 'approved' | 'rejected') => {
    if (!selected || (decision === 'rejected' && !reason.trim())) return;
    setBusy(true); setFeedback(null);
    try {
      const token = await getIdToken(user, true);
      const response = await fetch(`${BACKEND_BASE_URL}/admin/review`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, uid: selected.uid || selected.id, decision, reason: decision === 'rejected' ? reason.trim() : '' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || result.message || `Request failed (${response.status})`);
      setFeedback({ text: `${kind === 'driver' ? 'Driver' : 'Store'} ${decision}.`, kind: 'success' }); setSelected(null); setReason('');
    } catch (err) { setFeedback({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  const messagePerson = () => selected && navigate(`/messages/one?uid=${encodeURIComponent(selected.uid || selected.id)}&app=${kind}`);
  return <div className="content-wrap p2-wrap"><Heading eyebrow={`Operations / ${kind} verification`} title={kind === 'driver' ? 'Driver approvals' : 'Store approvals'} subtitle="Review submitted details and supporting documents before making a decision." right={<div className="p2-live"><i /> Live queue</div>} />
    <div className="p2-tabs" role="tablist">{['pending', 'approved', 'rejected'].map(status => <button key={status} className={tab === status ? 'selected' : ''} onClick={() => { setTab(status); setSelected(null); }}>{status}</button>)}</div>
    {feedback && <Notice text={feedback.text} kind={feedback.kind} />}
    <LoadState loading={loading} error={error} />
    {!loading && !error && filtered.length === 0 && <Empty title={`No ${tab} ${kind === 'driver' ? 'drivers' : 'stores'}`} text="New submissions will appear here as they come in." />}
    {!loading && filtered.length > 0 && <div className="p2-approval-layout"><div className="p2-queue">{filtered.map(item => <button className={`p2-queue-row ${selected?.id === item.id ? 'active' : ''}`} key={item.id} onClick={() => { setSelected(item); setReason(''); setFeedback(null); }}><span className="p2-initial">{String(recordValue(item, 'firstName') || item.storeName || 'A').slice(0, 1).toUpperCase()}</span><span className="p2-queue-copy"><strong>{kind === 'driver' ? `${recordValue(item, 'firstName') || ''} ${recordValue(item, 'lastName') || ''}`.trim() || 'Unnamed driver' : item.storeName || 'Unnamed store'}</strong><small>{recordValue(item, 'email') || recordValue(item, 'phone') || item.uid || item.id}</small></span><StatusPill status={item.verificationStatus} /></button>)}</div>
      {selected ? <div className="p2-panel p2-profile"><div className="p2-panel-heading"><div><span className="eyebrow">Submitted profile</span><h2>{kind === 'driver' ? `${recordValue(selected, 'firstName') || ''} ${recordValue(selected, 'lastName') || ''}`.trim() : selected.storeName}</h2><small>{selected.uid || selected.id}</small></div><button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close details"><X size={16} /></button></div>
        {kind === 'driver' ? <><Photos record={selected} fields={DRIVER_IMAGES} onOpen={(images, index) => setViewer({ images, index })} />{DRIVER_FIELDS.map(([title, fields]) => <section className="p2-data-section" key={title as string}><h3>{title}</h3><div className="p2-data-grid">{(fields as string[]).map(field => <DataField key={field} label={field} value={recordValue(selected, field)} />)}</div></section>)}</> :
          <><Photos record={selected} fields={['logo', 'businessLicense']} onOpen={(images, index) => setViewer({ images, index })} /><section className="p2-data-section"><h3>Store details</h3><div className="p2-data-grid">{STORE_FIELDS.map(field => <DataField key={field} label={field} value={recordValue(selected, field)} />)}{!imageUrl(recordValue(selected, 'logo')) && <DataField label="logo" value={recordValue(selected, 'logo')} />}{!imageUrl(recordValue(selected, 'businessLicense')) && <DataField label="businessLicense" value={recordValue(selected, 'businessLicense')} />}<DataField label="bankAccount" value={maskedAccount(recordValue(selected, 'bankAccount'))} />{selected.productsCount !== undefined && selected.productsCount !== null && <DataField label="product count" value={selected.productsCount} />}{selected.productCount !== undefined && selected.productsCount == null && <DataField label="product count" value={selected.productCount} />}</div></section></>}
        {kind === 'store' && selected.productsCount == null && selected.productCount == null && <StoreProductCount db={db} storeId={selected.id} />}
        <div className="p2-review-actions">{tab === 'pending' && <><button className="primary-btn" onClick={() => review('approved')} disabled={busy}><Check size={15} />{busy ? 'Submitting…' : 'Approve'}</button><button className="danger-btn" onClick={() => review('rejected')} disabled={busy || !reason.trim()}><X size={14} />Reject</button></>}
          <button className="secondary-btn" onClick={messagePerson}><MessageSquare size={14} />Message this person</button></div>
        {tab === 'pending' && <div className="p2-reject"><label className="field-label" htmlFor="reject-reason">Rejection reason <span>Required to reject</span></label><select className="input" id="reject-reason" value={reason} onChange={event => setReason(event.target.value)}><option value="">Choose a reason</option>{REJECT_REASONS.map(value => <option key={value}>{value}</option>)}</select><textarea className="textarea" rows={2} placeholder="Or add a specific reason" value={reason && !REJECT_REASONS.includes(reason) ? reason : ''} onChange={event => setReason(event.target.value)} /></div>}</div> : <div className="p2-profile-placeholder"><Users /><h3>Select a {kind}</h3><p>Choose a record to inspect its details and documents.</p></div>}</div>}
    {viewer && <ImageViewer images={viewer.images} index={viewer.index} setIndex={index => setViewer(prev => prev ? { ...prev, index } : null)} close={() => setViewer(null)} />}
  </div>;
}
function StoreProductCount({ db, storeId }: { db: Firestore; storeId: string }) {
  const [count, setCount] = useState<number | null>(null); const [error, setError] = useState('');
  useEffect(() => { getCountFromServer(collection(db, 'stores', storeId, 'products')).then(result => setCount(result.data().count)).catch(err => setError(errorText(err))); }, [db, storeId]);
  return <div className="p2-product-count">{error ? `Product count unavailable: ${error}` : count === null ? 'Counting products…' : `Products in store: ${count}`}</div>;
}

function Flags({ db, user, navigate }: { db: Firestore; user: User; navigate: (path: string) => void }) {
  const { rows, loading, error } = useLiveCollection(db, 'platformFlags', [orderBy('createdAt', 'desc')]);
  const [app, setApp] = useState('all'); const [kind, setKind] = useState('all'); const [severity, setSeverity] = useState('all'); const [status, setStatus] = useState('open');
  const [selected, setSelected] = useState<RecordData | null>(null); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'success' } | null>(null);
  const filtered = rows.filter(row => (app === 'all' || row.app === app) && (kind === 'all' || row.kind === kind) && (severity === 'all' || row.severity === severity) && (status === 'all' || row.status === status));
  const resolveFlag = async () => {
    if (!selected) return;
    setBusy(true); setNotice(null);
    try {
      await updateDoc(doc(db, 'platformFlags', selected.id), { status: 'resolved', resolvedAt: serverTimestamp(), resolvedBy: user.uid });
      setNotice({ text: 'Flag marked resolved.', kind: 'success' }); setSelected(null);
    } catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  return <div className="content-wrap p2-wrap"><Heading eyebrow="Operations / Account safety" title="Flags inbox" subtitle="Review recent reports, inspect context and resolve verified cases." />
    {notice && <Notice text={notice.text} kind={notice.kind} />}
    <div className="p2-filterbar">{[['App', app, setApp, ['all', 'client', 'driver', 'store']], ['Kind', kind, setKind, [...new Set(['all', ...rows.map(row => row.kind).filter(Boolean)])]], ['Severity', severity, setSeverity, [...new Set(['all', ...rows.map(row => row.severity).filter(Boolean)])]], ['Status', status, setStatus, ['all', 'open', 'resolved']]].map(([label, value, setter, choices]: any) => <label key={label}>{label}<select className="input" value={value} onChange={event => setter(event.target.value)}>{choices.map((choice: string) => <option value={choice} key={choice}>{choice === 'all' ? 'All' : choice}</option>)}</select></label>)}</div>
    <LoadState loading={loading} error={error} />
    {!loading && !error && !filtered.length && <Empty title="No flags match these filters" text="Try another status or broaden the filters." />}
    {!loading && filtered.length > 0 && <div className="p2-table-wrap"><table className="p2-table"><thead><tr><th>Flag</th><th>App / type</th><th>Severity</th><th>Status</th><th>Received</th><th /></tr></thead><tbody>{filtered.map(row => <tr key={row.id} onClick={() => setSelected(row)}><td><strong>{row.summary || 'Flag report'}</strong><small>{row.uid || row.id}</small></td><td>{row.app || '—'} / {row.kind || '—'}</td><td><span className={`p2-severity ${row.severity}`}>{row.severity || '—'}</span></td><td><StatusPill status={row.status} /></td><td>{dateText(row.createdAt)}</td><td><button className="icon-btn" aria-label="Open flag" onClick={event => { event.stopPropagation(); setSelected(row); }}><ChevronRight size={16} /></button></td></tr>)}</tbody></table></div>}
    {selected && <div className="p2-drawer-scrim" onClick={() => setSelected(null)}><aside className="p2-drawer" onClick={event => event.stopPropagation()}><div className="p2-panel-heading"><div><span className="eyebrow">Flag detail</span><h2>{selected.summary || selected.kind || 'Account flag'}</h2></div><button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close"><X size={16} /></button></div><div className="p2-data-grid"><DataField label="App" value={selected.app} /><DataField label="Kind" value={selected.kind} /><DataField label="Severity" value={selected.severity} /><DataField label="Status" value={selected.status} /><DataField label="User ID" value={selected.uid} /><DataField label="Created" value={dateText(selected.createdAt)} /></div><h3 className="p2-subhead">Snapshot</h3><pre className="p2-json">{JSON.stringify(selected.snapshot ?? {}, null, 2)}</pre><div className="p2-review-actions"><button className="secondary-btn" onClick={() => navigate(`/messages/one?uid=${encodeURIComponent(selected.uid || '')}&app=${selected.app || 'client'}`)} disabled={!selected.uid}><MessageSquare size={14} />Message this person</button>{selected.status !== 'resolved' && <button className="primary-btn" onClick={resolveFlag} disabled={busy}><CheckCheck size={15} />{busy ? 'Resolving…' : 'Mark resolved'}</button>}</div></aside></div>}
  </div>;
}
function useBackendPost(user: User) {
  return async (endpoint: string, payload: unknown) => {
    const token = await getIdToken(user, true);
    const response = await fetch(`${BACKEND_BASE_URL}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || result.message || `Request failed (${response.status})`);
    return result;
  };
}
function SendOne({ db, user }: { db: Firestore; user: User }) {
  const params = new URLSearchParams(window.location.search);
  const initialUid = params.get('uid') || '';
  const appParam = params.get('app') || 'client';
  const initialApp = ['client', 'driver', 'store'].includes(appParam) ? appParam : 'client';
  const [app, setApp] = useState(initialApp); const [search, setSearch] = useState(''); const [recipient, setRecipient] = useState<RecordData | null>(null); const [matches, setMatches] = useState<RecordData[]>([]);
  const [searching, setSearching] = useState(false);
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [replyAllowed, setReplyAllowed] = useState(false);
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'success' } | null>(null);
  const post = useBackendPost(user);
  useEffect(() => {
    if (!initialUid) return;
    let active = true;
    const source = initialApp === 'client' ? 'users' : initialApp === 'driver' ? 'drivers' : 'stores';
    getDoc(doc(db, source, initialUid)).then(snapshot => {
      if (!active) return;
      if (!snapshot.exists()) throw new Error('That person could not be found. Search for them to choose another recipient.');
      const found = { id: snapshot.id, ...snapshot.data(), app: initialApp } as RecordData;
      setRecipient(found); setSearch(recipientName(found));
    }).catch(err => active && setNotice({ text: errorText(err), kind: 'error' }));
    return () => { active = false; };
  }, [db, initialUid, initialApp]);
  useEffect(() => {
    let active = true;
    const term = search.trim();
    if (term.length < 2 || recipient) { setMatches([]); setSearching(false); return; }
    const source = app === 'client' ? 'users' : app === 'driver' ? 'drivers' : 'stores';
    const fields = app === 'client' ? ['name', 'displayName', 'firstName', 'phone', 'email']
      : app === 'driver' ? ['firstName', 'lastName', 'phone', 'email']
        : ['storeName', 'firstName', 'surname', 'phone', 'email'];
    const prefixes = term.includes(' ') ? [...new Set([term, term.split(/\s+/)[0]])] : [term];
    setSearching(true); setMatches([]); setNotice(null);
    const timer = window.setTimeout(() => {
      Promise.all(fields.flatMap(field => prefixes.map(prefix => getDocs(query(
        collection(db, source),
        where(field, '>=', prefix),
        where(field, '<=', `${prefix}\uf8ff`),
        limit(5),
      ))))).then(groups => {
        if (!active) return;
        const unique = new Map<string, RecordData>();
        groups.forEach(group => group.docs.forEach(snapshot => unique.set(snapshot.id, { id: snapshot.id, ...snapshot.data(), app } as RecordData)));
        const normalized = term.toLowerCase();
        const matching = [...unique.values()].filter(row => `${recipientName(row)} ${row.phone || ''} ${row.email || ''}`.toLowerCase().includes(normalized) || `${recipientName(row)} ${row.phone || ''} ${row.email || ''}`.toLowerCase().startsWith(prefixes[1]?.toLowerCase() || normalized));
        setMatches(matching.slice(0, 8));
      }).catch(err => active && setNotice({ text: errorText(err), kind: 'error' })).finally(() => active && setSearching(false));
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [app, db, search, recipient]);
  const send = async () => {
    if (!recipient || !title.trim() || !body.trim()) return;
    setBusy(true); setNotice(null);
    try { await post('/admin/message', { app, uid: recipient.uid || recipient.id, title: title.trim(), body: body.trim(), replyAllowed }); setNotice({ text: 'Message sent successfully.', kind: 'success' }); setTitle(''); setBody(''); }
    catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  return <div className="content-wrap p2-wrap p2-composer-page"><Heading eyebrow="Operations / Messages" title="Send to one person" subtitle="Compose a direct message with a clear preview before it reaches the app." />
    {notice && <Notice text={notice.text} kind={notice.kind} />}
    <div className="p2-composer-grid"><section className="p2-panel"><div className="p2-panel-heading"><div><span className="eyebrow">Compose</span><h2>Direct message</h2></div><MessageSquare /></div><div className="p2-form">
      <label>App<select className="input" value={app} onChange={event => { setApp(event.target.value); setRecipient(null); setMatches([]); setSearch(''); }}><option value="client">Client</option><option value="driver">Driver</option><option value="store">Store</option></select></label>
      <label>Recipient search<input className="input" value={recipient ? recipientName(recipient) : search} onChange={event => { setRecipient(null); setSearch(event.target.value); }} placeholder="Name, phone or email" /></label>
      {searching && <div className="helper" role="status">Searching accounts…</div>}
      {matches.length > 0 && <div className="p2-search-results">{matches.map(row => <button key={row.id} onClick={() => { setRecipient(row); setSearch(recipientName(row)); setMatches([]); }}><strong>{recipientName(row)}</strong><span>{row.phone || row.email || row.id}</span></button>)}</div>}
      {!searching && !recipient && search.trim().length >= 2 && !matches.length && <div className="helper" role="status">No matching accounts found. Check the selected app and search terms.</div>}
      {recipient && <div className="p2-selected-person"><span className="p2-initial">{recipientName(recipient).slice(0, 1).toUpperCase()}</span><div><strong>{recipientName(recipient)}</strong><small>{recipient.phone || recipient.email || recipient.id}</small></div><button className="icon-btn" onClick={() => { setRecipient(null); setSearch(''); }} aria-label="Remove recipient"><X size={15} /></button></div>}
      <label>Title<input className="input" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder="A short, useful subject" /></label>
      <label>Message<textarea className="textarea" rows={7} maxLength={3000} value={body} onChange={event => setBody(event.target.value)} placeholder="Write the message body. A greeting is shown in the preview only." /></label>
      <label className="p2-check"><input type="checkbox" checked={replyAllowed} onChange={event => setReplyAllowed(event.target.checked)} />Allow one reply</label>
      <button className="primary-btn" onClick={send} disabled={busy || !recipient || !title.trim() || !body.trim()}><Send size={15} />{busy ? 'Sending…' : 'Send message'}</button>
    </div></section><aside className="p2-preview"><div className="eyebrow">Recipient preview</div><h3>{recipient ? recipientName(recipient) : 'Choose a recipient'}</h3><div className="p2-message-card"><span className="p2-message-kicker">ALEtWENDE MESSAGE</span><strong>{title || 'Your title appears here'}</strong><p>{recipient ? `Hi ${recipientName(recipient)},` : 'Hi there,'}</p><p>{body || 'Your message body appears here. The greeting is preview-only and is not added to the body sent to the endpoint.'}</p><small>{replyAllowed ? 'Replies allowed' : 'Replies turned off'}</small></div></aside></div>
  </div>;
}
function recipientName(row: RecordData) {
  return row.storeName || [row.firstName, row.lastName || row.surname].filter(Boolean).join(' ') || row.name || row.email || row.phone || 'Unnamed account';
}

function Broadcast({ db, user }: { db: Firestore; user: User }) {
  const [audience, setAudience] = useState(AUDIENCES[0][0]); const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState<{ count: number; payload: any } | null>(null);
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'success' } | null>(null); const post = useBackendPost(user);
  const { rows, loading, error } = useLiveCollection(db, 'notifications', [where('audience', '==', audience)], audience);
  const batches = useMemo(() => {
    const grouped = new Map<string, RecordData[]>();
    rows.forEach(row => { const id = row.batchId || row.id; grouped.set(id, [...(grouped.get(id) || []), row]); });
    const time = (value: any) => value?.toDate ? value.toDate().getTime() : new Date(value || 0).getTime();
    return [...grouped.entries()].map(([id, items]) => {
      items.sort((left, right) => time(right.createdAt) - time(left.createdAt));
      return { id, items, latest: items[0] };
    }).sort((a, b) => time(b.latest?.createdAt) - time(a.latest?.createdAt));
  }, [rows]);
  const scoreAudience = audience.startsWith('drivers_score');
  const dryRun = async () => {
    if (!title.trim() || !body.trim()) return;
    setBusy(true); setNotice(null);
    try {
      const payload = { audience, title: title.trim(), body: body.trim() };
      const result = await post('/admin/broadcast', { ...payload, dryRun: true });
      const count = Number(result.count);
      if (!Number.isFinite(count) || count < 0) throw new Error('The recipient estimate was missing or invalid. No message was sent.');
      setConfirm({ count, payload });
    }
    catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  const send = async () => {
    if (!confirm) return;
    setBusy(true); setNotice(null);
    try { const result = await post('/admin/broadcast', confirm.payload); setNotice({ text: `Broadcast sent. ${result.sentCount ?? result.count ?? confirm.count} recipient${(result.sentCount ?? result.count ?? confirm.count) === 1 ? '' : 's'} reached.`, kind: 'success' }); setConfirm(null); setTitle(''); setBody(''); }
    catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  return <div className="content-wrap p2-wrap"><Heading eyebrow="Operations / Messages" title="Broadcast message" subtitle="Send to a defined audience, with a server-side recipient estimate before confirmation." />
    {notice && <Notice text={notice.text} kind={notice.kind} />}
    <div className="p2-audience-layout"><section className="p2-panel p2-audience-panel"><div className="p2-panel-heading"><div><span className="eyebrow">Audience</span><h2>Choose who receives it</h2></div><Users /></div><div className="p2-audience-groups">{[['Clients', AUDIENCES.slice(0, 1)], ['Drivers', AUDIENCES.slice(1, 11)], ['Stores', AUDIENCES.slice(11, 17)], ['Current driver score', AUDIENCES.slice(17)]].map(([label, items]: any) => <section key={label}><h3>{label}</h3>{items.map(([value, name]: string[]) => <button key={value} className={audience === value ? 'active' : ''} onClick={() => setAudience(value)}>{name}{audience === value && <Check size={14} />}</button>)}</section>)}</div></section>
      <div className="p2-broadcast-work"><section className="p2-panel"><div className="p2-panel-heading"><div><span className="eyebrow">Compose</span><h2>{AUDIENCES.find(([value]) => value === audience)?.[1]}</h2></div><Send /></div><div className="p2-form">{scoreAudience && <div className="p2-info"><Clock3 size={15} />Sent only to drivers currently in this score band at send time.</div>}<label>Title<input className="input" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder="A short, useful subject" /></label><label>Message<textarea className="textarea" rows={6} value={body} onChange={event => setBody(event.target.value)} placeholder="Write your broadcast message." /></label><button className="primary-btn" onClick={dryRun} disabled={busy || !title.trim() || !body.trim()}><Eye size={15} />{busy ? 'Estimating…' : 'Review recipient count'}</button></div></section>
      <section className="p2-panel"><div className="p2-panel-heading"><div><span className="eyebrow">Audience history</span><h2>Previous sends</h2></div><span className="p2-history-count">{batches.length} batches</span></div><div className="p2-history">{loading ? <div className="p2-skeleton-stack"><div /><div /></div> : error ? <Notice text={error} /> : batches.length ? batches.map(batch => <article key={batch.id}><div><strong>{batch.latest.title || 'Untitled broadcast'}</strong><small>{dateText(batch.latest.createdAt)} · batch {batch.id}</small></div><span>{batch.items.length} sent</span></article>) : <Empty title="No sends for this audience" text="Broadcast history stays separate for each audience." />}</div></section></div></div>
    {confirm && <div className="p2-modal-scrim"><section className="p2-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><button className="icon-btn p2-modal-close" onClick={() => setConfirm(null)} aria-label="Close"><X size={16} /></button><div className="p2-confirm-icon"><Users /></div><span className="eyebrow">Final check</span><h2 id="confirm-title">Send to {confirm.count.toLocaleString()} recipients?</h2><p>This will send “{confirm.payload.title}” to <strong>{AUDIENCES.find(([value]) => value === audience)?.[1]}</strong>. This action cannot be undone.</p><div className="p2-modal-actions"><button className="secondary-btn" onClick={() => setConfirm(null)}>Keep editing</button><button className="primary-btn" onClick={send} disabled={busy}><Send size={14} />{busy ? 'Sending…' : 'Confirm broadcast'}</button></div></section></div>}
  </div>;
}

function Replies({ db }: { db: Firestore }) {
  const { rows, loading, error } = useLiveCollection(db, 'notifications', [where('replyAllowed', '==', true)]);
  const replied = rows.filter(row => row.reply && (typeof row.reply === 'string' || row.reply.text)).sort((a, b) => {
    const time = (value: any) => value?.toDate ? value.toDate().getTime() : new Date(value || 0).getTime();
    return time(b.reply?.createdAt || b.replyAt || b.createdAt) - time(a.reply?.createdAt || a.replyAt || a.createdAt);
  });
  return <div className="content-wrap p2-wrap"><Heading eyebrow="Operations / Messages" title="Replies" subtitle="Messages that allowed a response, with replies as they arrive." />
    <LoadState loading={loading} error={error} />
    {!loading && !error && !replied.length && <Empty title="No replies yet" text="Replies to messages with replies enabled will appear here." />}
    {!loading && replied.length > 0 && <div className="p2-table-wrap"><table className="p2-table"><thead><tr><th>Reply</th><th>App</th><th>Sent message</th><th>Received</th></tr></thead><tbody>{replied.map(row => <tr key={row.id}><td><strong>{typeof row.reply === 'string' ? row.reply : row.reply.text}</strong><small>{row.name || row.uid || 'Unknown user'}</small></td><td>{row.app || '—'}</td><td>{row.title || row.body || '—'}</td><td>{dateText(row.reply.createdAt || row.replyAt || row.createdAt)}</td></tr>)}</tbody></table></div>}
  </div>;
}

function Support({ db, user }: { db: Firestore; user: User }) {
  const { rows, loading, error } = useLiveCollection(db, 'supportThreads', [orderBy('lastMessageAt', 'desc')]);
  const [selected, setSelected] = useState<RecordData | null>(null); const [messages, setMessages] = useState<RecordData[]>([]);
  const [messageLoading, setMessageLoading] = useState(false); const [messageError, setMessageError] = useState('');
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'success' } | null>(null);
  const [filter, setFilter] = useState('all'); const [readBusy, setReadBusy] = useState(''); const [find, setFind] = useState(''); const [closeBusy, setCloseBusy] = useState(false);
  useEffect(() => {
    if (!selected) { setMessages([]); return; }
    setMessageLoading(true); setMessageError('');
    return onSnapshot(query(collection(db, 'supportThreads', selected.id, 'messages'), orderBy('createdAt', 'desc')), snap => { setMessages(snap.docs.map(item => ({ id: item.id, ...item.data() })).reverse()); setMessageLoading(false); }, err => { setMessageError(errorText(err)); setMessageLoading(false); });
  }, [db, selected?.id]);
  const term = find.trim().toLowerCase();
  const filtered = rows.filter(row => (filter === 'all' || row.status === filter) && (!term || [row.name, row.storeName, row.phone, row.uid, row.lastMessage].some((v: unknown) => String(v || '').toLowerCase().includes(term))));
  const closeThread = async () => {
    if (!selected) return; setCloseBusy(true); setNotice(null);
    try { await updateDoc(doc(db, 'supportThreads', selected.id), { status: 'closed' }); setSelected(current => current ? { ...current, status: 'closed' } : current); setNotice({ text: 'Thread closed.', kind: 'success' }); }
    catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setCloseBusy(false); }
  };
  const sendReply = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selected || !text.trim()) return;
    setBusy(true); setNotice(null);
    try {
      const batch = writeBatch(db);
      const messageRef = doc(collection(db, 'supportThreads', selected.id, 'messages'));
      batch.set(messageRef, { from: 'admin', text: text.trim(), createdAt: serverTimestamp() });
      batch.update(doc(db, 'supportThreads', selected.id), { lastMessageAt: serverTimestamp() });
      await batch.commit();
      setText(''); setNotice({ text: 'Reply sent.', kind: 'success' });
    } catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setBusy(false); }
  };
  const markRead = async (thread: RecordData) => {
    if (thread.status !== 'unread') return;
    setReadBusy(thread.id); setNotice(null);
    try { await updateDoc(doc(db, 'supportThreads', thread.id), { status: 'open' }); setSelected(current => current?.id === thread.id ? { ...current, status: 'open' } : current); setNotice({ text: 'Conversation marked as read.', kind: 'success' }); }
    catch (err) { setNotice({ text: errorText(err), kind: 'error' }); }
    finally { setReadBusy(''); }
  };
  const metadata = selected && [ ['User ID', selected.uid], ['Phone', selected.phone], ['App', selected.app], ['Store', selected.storeName], ['Address', selected.address], ['Vehicle', selected.vehicle ? `${selected.vehicle.type || ''} · ${selected.vehicle.plate || ''} · ${selected.vehicle.color || ''}` : '—'], ['Last message', dateText(selected.lastMessageAt)] ];
  return <div className="content-wrap p2-wrap"><Heading eyebrow="Operations / Customer care" title="Support inbox" subtitle="Live conversations with the account and vehicle context close at hand." right={<div className="p2-live"><i /> Live inbox</div>} />
    {notice && <Notice text={notice.text} kind={notice.kind} />}
    <div className="p2-support-layout"><aside className="p2-panel p2-thread-list"><div className="p2-thread-toolbar"><input className="input" placeholder="Search name, phone…" value={find} onChange={event => setFind(event.target.value)} /><select className="input" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All conversations</option><option value="unread">Unread</option><option value="open">Open</option><option value="closed">Closed</option><option value="resolved">Resolved</option></select><span>{filtered.length}</span></div><LoadState loading={loading} error={error} />{!loading && !error && !filtered.length && <Empty title="No conversations" text="Support messages will appear here." />}{filtered.map(thread => <button key={thread.id} className={`p2-thread-row ${selected?.id === thread.id ? 'active' : ''}`} onClick={() => { setSelected(thread); setNotice(null); markRead(thread); }} disabled={readBusy === thread.id}><span className="p2-initial">{(thread.name || thread.storeName || 'U').slice(0, 1).toUpperCase()}</span><span className="p2-thread-copy"><strong>{thread.name || thread.storeName || thread.uid || 'Customer'}</strong><small>{thread.lastMessage || thread.preview || `${thread.app || 'App'} conversation`}</small><time>{readBusy === thread.id ? 'Marking read…' : dateText(thread.lastMessageAt)}</time></span>{thread.status === 'unread' && <i className="p2-unread-dot" />}</button>)}</aside>
      <section className="p2-panel p2-chat"><div className="p2-chat-header">{selected ? <><div><span className="eyebrow">{selected.app || 'Support'} conversation</span><h2>{selected.name || selected.storeName || 'Customer'}</h2></div><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><StatusPill status={selected.status} />{selected.status !== 'closed' && <button className="secondary-btn" onClick={() => void closeThread()} disabled={closeBusy}>{closeBusy ? 'Closing…' : 'Close thread'}</button>}</div></> : <div><span className="eyebrow">Conversation</span><h2>Select a conversation</h2></div>}</div>
        {selected && <div className="p2-thread-meta">{metadata?.map(([label, value]) => <DataField key={label} label={label} value={value} />)}</div>}
        <div className="p2-chat-messages">{!selected ? <Empty title="Ready when you are" text="Select a thread to read the conversation and respond." /> : messageLoading ? <div className="p2-skeleton-stack"><div /><div /><div /></div> : messageError ? <Notice text={messageError} /> : messages.length ? messages.map(message => <article key={message.id} className={`p2-chat-bubble ${message.from === 'admin' ? 'admin' : ''}`}><p>{message.text}</p><small>{message.from === 'admin' ? 'Aletwende admin' : selected.name || 'Customer'} · {dateText(message.createdAt)}</small></article>) : <Empty title="No messages yet" text="This thread has no messages to display." />}</div>
        {selected && <form className="p2-chat-compose" onSubmit={sendReply}><textarea className="textarea" rows={2} value={text} onChange={event => setText(event.target.value)} placeholder="Write a reply…" /><button className="primary-btn" disabled={busy || !text.trim()}><Send size={15} />{busy ? 'Sending…' : 'Reply'}</button></form>}
      </section></div>
  </div>;
}
