'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Eye, Mail, MailX, Trash2, UserPlus } from 'lucide-react';
import { AREA_IDS, PROFILES, allAreas, profileOf, withinReach, type Permissions } from '../../lib/team-permissions';
import type { HistoryEntry } from '../../lib/team-history';
import { canReceive, type NoticeGroup } from '../../lib/team-notices';
import type { TeamCapacity } from '../../lib/team-capacity';
import { invitationDaysLeft, lastSignInText, nextSeatPlan, seatBoxes } from '../../lib/team-seats';
import { LEGAL } from '../../lib/legal';
import { confirmDialog } from './rp-confirm';
import { AccessGroups, AccessLine, AreaDetail, NoticePicker, ProfilePicker, TeamHistory } from './team-access';
import { startViewAs } from './view-as';
import './team-permissions.css';
import '../../app/panel/area-cuenta.css';
import '../../app/panel/area-equipo.css';

// Equipo: cada persona ve en el menú solo las áreas que tiene, y en cada una puede mirar o cambiar. Se arranca con un perfil
// (Socio, Marketing…) y se ajusta área por área. Nadie da más acceso que el suyo. El servidor vuelve a revisar cada pedido.
const profileName = (permissions: Permissions) => PROFILES.find(profile => profile.id === profileOf(permissions))?.label ?? 'Personalizado';
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const shortDate = (at: number) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(at));

type Access = { permissions: Permissions; notices: NoticeGroup[] };
type Member = Access & { userId: string; name: string; email: string; imageUrl?: string; owner: boolean; lastSignInAt?: number };
type Invitation = Access & { id: string; email: string; expiresAt: number };
export type TeamData = { members: Member[]; invitations: Invitation[]; expired: Invitation[]; history: HistoryEntry[]; mailsOff: NoticeGroup[]; canManage: boolean; currentUserId?: string; transition?: boolean; capacity: TeamCapacity };
type Target = { kind: 'member'; id: string } | { kind: 'invitation'; id: string } | { kind: 'new' };

const ERRORS: Record<string, string> = {
  forbidden: 'Tu acceso no permite gestionar el equipo.',
  area_forbidden: 'Tu acceso no permite gestionar el equipo.',
  over_reach: 'No podés dar más acceso que el tuyo.',
  above_you: 'Esa persona tiene más acceso que vos: solo la cambia el dueño.',
  view_as_read_only: 'Estás viendo Rentia como otra persona. Volvé a tu vista para hacer cambios.',
  invitation_changed: 'Esa invitación ya cambió. Mirá cómo quedó antes de reintentar.',
  member_not_found: 'Esa persona ya no está en el equipo.',
  team_limit_reached: 'El cupo está completo. Cancelá una invitación pendiente o revisá los planes.',
  team_provider_limit: 'Ahora no pudimos sumar más personas a tu tienda. Escribinos a hola@rentiaapp.com y lo resolvemos.',
  team_limit_unconfigured: 'El cupo de Enterprise debe acordarse antes de invitar.',
  team_busy: 'Hay otra invitación en proceso. Esperá un momento y volvé a intentar.',
  team_invite_rate_limited: 'Mandaste muchas invitaciones seguidas. Probá de nuevo más tarde.',
  already_invited: 'Ese correo ya pertenece al equipo o tiene una invitación pendiente.',
  invalid_data: 'Revisá el correo y los accesos.',
  invalid_email: 'Ingresá un correo electrónico válido.',
  invitation_status_unknown: 'No pudimos confirmar el envío. Revisá las invitaciones pendientes antes de volver a invitar.',
  owner_is_protected: 'El acceso del dueño no se puede modificar.',
  self_role_is_protected: 'Tu propio acceso lo tiene que cambiar otra persona con permiso.',
  self_removal_is_protected: 'No podés quitar tu propio acceso desde esta pantalla.',
};
// Lo que se estaba armando antes de «Ver como»: al volver sigue ahí.
const PENDING_KEY = 'rentia-equipo-en-curso';
type Pending = Access & { target: Target; email: string };

export function TeamSection({ onPlans }: { onPlans: () => void }) {
  const [data, setData] = useState<TeamData | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [draft, setDraft] = useState<Permissions>(PROFILES[1].permissions);
  const [notices, setNotices] = useState<NoticeGroup[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  // Lo bueno se avisa arriba; lo que falló al guardar, al lado del botón.
  const [message, setMessage] = useState<{ text: string; near: boolean } | null>(null);
  const [detail, setDetail] = useState(false), [allHistory, setAllHistory] = useState(false);
  // «Personalizado»: se elige área por área, aunque justo coincida con un perfil.
  const [custom, setCustom] = useState(false);
  // En el celular se ve la lista o una persona, no las dos.
  const [opened, setOpened] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch('/api/team', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('load');
    const next = await response.json() as TeamData;
    setData(next); setFailed(false);
    return next;
  }, []);
  function choose(next: Target, access: Access, open = true) {
    setTarget(next); setDraft(access.permissions); setNotices(access.notices); setMessage(null); setDetail(false); setCustom(profileOf(access.permissions) === null); setOpened(open);
    if (open && window.matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0 });
  }
  useEffect(() => { queueMicrotask(() => { load().then(next => {
    let pending: Pending | null = null;
    try { pending = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) || 'null') as Pending | null; window.sessionStorage.removeItem(PENDING_KEY); } catch { /* sin guardado */ }
    if (pending) { choose(pending.target, pending); setEmail(pending.email); return; }
    const first = next.members.find(member => !member.owner && member.userId !== next.currentUserId);
    if (first) choose({ kind: 'member', id: first.userId }, first, false);
  }).catch(() => setFailed(true)); }); }, [load]);

  const selected = useMemo(() => {
    if (!data || !target || target.kind === 'new') return null;
    return target.kind === 'member' ? data.members.find(member => member.userId === target.id) ?? null : data.invitations.find(invitation => invitation.id === target.id) ?? null;
  }, [data, target]);
  const mine = data?.members.find(member => member.userId === data.currentUserId)?.permissions ?? allAreas('none');
  const chosen = notices.filter(id => canReceive(draft, id));
  const changed = target?.kind === 'new' || Boolean(selected && (AREA_IDS.some(area => draft[area] !== selected.permissions[area]) || [...chosen].sort().join() !== [...selected.notices].sort().join()));
  const full = Boolean(data && (data.capacity.limit === null || data.capacity.remaining === 0));
  const canEdit = Boolean(data?.canManage && !data.transition);
  const isOwner = target?.kind === 'member' && Boolean((selected as Member | null)?.owner), isSelf = target?.kind === 'member' && target.id === data?.currentUserId;
  const above = Boolean(selected && !withinReach(mine, selected.permissions));
  const editable = canEdit && !isOwner && !isSelf && !above;
  const nothing = AREA_IDS.every(area => draft[area] === 'none');
  const back = () => { setOpened(false); window.scrollTo({ top: 0 }); };

  async function send(method: string, body: Record<string, unknown>, success: string, near = false) {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch('/api/team', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      setMessage(response.ok ? { text: success, near: false } : { text: ERRORS[result.error || ''] || 'No pudimos confirmar el cambio. Actualizá la página antes de reintentar.', near });
      await load();
      return response.ok;
    } catch { setMessage({ text: 'No pudimos confirmar la operación. Revisá el equipo antes de reintentar.', near }); await load().catch(() => undefined); return false; }
    finally { setBusy(false); }
  }
  async function save() {
    if (!target) return;
    if (target.kind === 'new') {
      if (!validEmail(email)) { setMessage({ text: ERRORS.invalid_email, near: true }); return; }
      const ok = await send('POST', { email: email.trim(), permissions: draft, notices: chosen }, 'Invitación enviada. Le reservamos el lugar durante 14 días.', true);
      if (ok) { setEmail(''); setTarget(null); back(); }
      return;
    }
    const ok = target.kind === 'member' ? await send('PATCH', { userId: target.id, permissions: draft, notices: chosen }, 'Guardado. Ya ve solo lo que le diste.', true)
      : await send('PATCH', { email: (selected as Invitation).email, permissions: draft, notices: chosen }, 'Guardado. Cuando entre, va a ver solo lo que le diste.', true);
    if (ok) back();
  }
  async function viewAs() {
    if (!target) return;
    const name = target.kind === 'member' ? (selected as Member).name : profileOf(draft) ? profileName(draft) : 'esa persona';
    try { window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ target, permissions: draft, notices, email } satisfies Pending)); } catch { /* sin guardado */ }
    setBusy(true);
    if (!await startViewAs(draft, name)) { setBusy(false); setMessage({ text: 'No pudimos abrir su vista. Probá de nuevo.', near: true }); }
  }
  // Un solo pedido: la anterior se cancela y sale otra con el mismo acceso.
  const resend = (invitation: Invitation) => send('POST', { email: invitation.email, permissions: invitation.permissions, notices: invitation.notices, replaces: invitation.id }, `Invitación reenviada a ${invitation.email}. Vence en 14 días.`);
  const again = (invitation: Invitation) => send('POST', { email: invitation.email, permissions: invitation.permissions, notices: invitation.notices, again: true }, `Invitación enviada a ${invitation.email}. Vence en 14 días.`);
  async function cancelInvitation(invitation: Invitation) {
    const ok = await confirmDialog({ title: '¿Cancelar la invitación?', message: 'El link que le llegó por mail deja de funcionar.', confirmLabel: 'Cancelar invitación', danger: true });
    if (!ok || !await send('DELETE', { invitationId: invitation.id }, 'Invitación cancelada.')) return;
    if (target?.kind === 'invitation' && target.id === invitation.id) { setTarget(null); back(); }
  }
  async function remove() {
    if (!target || target.kind === 'new' || !selected) return;
    if (target.kind === 'invitation') { await cancelInvitation(selected as Invitation); return; }
    const ok = await confirmDialog({ title: `¿Quitar a ${(selected as Member).name}?`, message: 'Va a dejar de entrar a la tienda y no le llegan más mails. Podés volver a invitarla cuando quieras.', confirmLabel: 'Quitar acceso', danger: true });
    if (ok && await send('DELETE', { userId: target.id }, 'Acceso quitado.', true)) { setTarget(null); back(); }
  }

  if (failed && !data) return <div className="p-card p-empty">No pudimos cargar el equipo. Recargá la página.</div>;
  if (!data) return <div className="p-card p-empty">Cargando equipo…</div>;

  return <section className={`p-tp ${opened && target ? 'is-open' : ''}`}>
    <div className="p-head"><div><div className="p-eyebrow">ORGANIZACIÓN</div><h1>Equipo y <em>accesos</em></h1><p>Sumá a tu socio, tu equipo y tu contador. Cada uno ve y hace solo lo que le toca.</p></div></div>
    {data.transition && <div className="p-note" style={{ marginBottom: 14 }}>Ingresá con email o Google para vincular tu acceso y habilitar el equipo, sin perder los datos de esta tienda.</div>}
    {message && !message.near && <div className="p-note" role="status" style={{ marginBottom: 14 }}>{message.text}</div>}
    <div className="p-tpGrid">
      <div className="p-eq-side"><div className="p-card p-tpList">
        <SeatHeader capacity={data.capacity}/>
        {data.members.map(member => {
          const self = member.userId === data.currentUserId;
          return <button type="button" key={member.userId} className={`p-tpMember ${target?.kind === 'member' && target.id === member.userId ? 'p-on' : ''}`} onClick={() => choose({ kind: 'member', id: member.userId }, member)}>
            <span className="p-tpAvatar" data-tone={member.email.length % 4} style={member.imageUrl ? { backgroundImage: `url(${member.imageUrl})`, backgroundSize: 'cover' } : undefined}>{member.imageUrl ? '' : member.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
            <span className="p-tpWho"><b><span translate="no">{member.name}</span>{self && <span> (vos)</span>}</b><small translate="no">{member.email}</small></span>
            <span className="p-tpRole"><b>{member.owner ? 'Dueño' : profileName(member.permissions)}</b>{member.lastSignInAt ? <small>{lastSignInText(member.lastSignInAt)}</small> : null}</span>
            <AccessLine permissions={member.permissions}/>
          </button>;
        })}
        {data.invitations.map(invitation => { const days = invitationDaysLeft(invitation.expiresAt); return <div key={invitation.id} className="p-cd-inv">
          <button type="button" className={`p-tpMember ${target?.kind === 'invitation' && target.id === invitation.id ? 'p-on' : ''}`} onClick={() => choose({ kind: 'invitation', id: invitation.id }, invitation)}>
            <span className="p-tpAvatar p-tpPending"><Mail aria-hidden="true"/></span>
            <span className="p-tpWho"><b translate="no">{invitation.email}</b><small>{days === 0 ? 'Invitación enviada: vence hoy' : days === 1 ? 'Invitación enviada: vence mañana' : `Invitación enviada: vence en ${days} días`}</small></span>
            <span className="p-tpRole"><b>{profileName(invitation.permissions)}</b></span>
            <AccessLine permissions={invitation.permissions}/>
          </button>
          {canEdit && withinReach(mine, invitation.permissions) && <div className="p-cd-invActions"><button type="button" className="p-btn p-small" disabled={busy} onClick={() => void resend(invitation)}>Reenviar</button><button type="button" className="p-btn p-small p-ghost" disabled={busy} onClick={() => void cancelInvitation(invitation)}>Cancelar</button></div>}
        </div>; })}
        {data.expired.map(invitation => <div key={invitation.id} className="p-cd-inv p-eq-expired">
          <div className="p-tpMember">
            <span className="p-tpAvatar p-tpPending"><MailX aria-hidden="true"/></span>
            <span className="p-tpWho"><b translate="no">{invitation.email}</b><small className="p-eq-late">{`Venció el ${shortDate(invitation.expiresAt)} sin que la aceptara`}</small></span>
            <span className="p-tpRole"><b>{profileName(invitation.permissions)}</b></span>
          </div>
          {canEdit && <div className="p-cd-invActions"><button type="button" className="p-btn p-small" disabled={busy || full || !withinReach(mine, invitation.permissions)} onClick={() => void again(invitation)}>Volver a invitar</button><button type="button" className="p-btn p-small p-ghost" disabled={busy} onClick={() => void send('DELETE', { dismiss: invitation.email }, 'La sacamos de la lista.')}>Sacar de la lista</button></div>}
        </div>)}
        {canEdit && full ? <SeatsFull capacity={data.capacity} onPlans={onPlans}/>
          : canEdit && <button type="button" className="p-btn p-primary p-tpInvite" onClick={() => { choose({ kind: 'new' }, { permissions: PROFILES.find(profile => profile.id === 'marketing' && withinReach(mine, profile.permissions))?.permissions ?? PROFILES.find(profile => withinReach(mine, profile.permissions))?.permissions ?? allAreas('none'), notices: [] }); setEmail(''); }}><UserPlus className="p-i" aria-hidden="true"/>Invitar persona</button>}
      </div>
      {data.canManage && <TeamHistory history={data.history} all={allHistory} onAll={() => setAllHistory(true)}/>}</div>

      <div className="p-card p-tpEditor">
        <button type="button" className="p-eq-back" onClick={back}><ChevronLeft aria-hidden="true"/><span>Equipo</span></button>
        {!target || (target.kind !== 'new' && !selected) ? <p className="p-sub">Elegí una persona para ver su acceso.</p> : <>
          <div className="p-tpEditorHead">
            {target.kind === 'new' ? <div className="p-tpEmail"><span className="p-eyebrowS">NUEVA INVITACIÓN</span><input value={email} onChange={event => setEmail(event.target.value)} placeholder="nombre@tumarca.com" aria-label="Correo" type="email"/></div>
              : <div><span className="p-eyebrowS">{target.kind === 'invitation' ? 'INVITACIÓN PENDIENTE' : 'ACCESO DE'}</span><h3 translate="no">{target.kind === 'member' ? (selected as Member).name : (selected as Invitation).email}</h3>{target.kind === 'member' && <small className="p-sub"><span translate="no">{(selected as Member).email}</span>{(selected as Member).lastSignInAt ? <> · <span>{lastSignInText((selected as Member).lastSignInAt!)}</span></> : null}</small>}</div>}
            {target.kind !== 'new' && editable && <button type="button" className="p-btn p-small p-ghost" onClick={() => void remove()} disabled={busy}><Trash2 className="p-i" aria-hidden="true"/>{target.kind === 'member' ? 'Quitar acceso' : 'Cancelar invitación'}</button>}
          </div>
          {editable && <><p className="p-sub p-tpHint">Elegí un perfil listo o armá uno personalizado.</p><ProfilePicker draft={draft} mine={mine} custom={custom} onPick={permissions => { setDraft(permissions); setDetail(false); setCustom(false); }} onCustom={() => setCustom(true)}/></>}
          {!(editable && custom) && <AccessGroups permissions={draft}/>}
          {!isOwner && <AreaDetail draft={draft} mine={mine} editable={editable} custom={editable && custom} open={detail} onOpen={() => setDetail(value => !value)} onChange={permissions => { setDraft(permissions); setCustom(true); }}/>}
          {!isOwner && <NoticePicker permissions={draft} chosen={chosen} off={data.mailsOff} editable={editable} onChange={setNotices}/>}
          {editable && <div className="p-tpFoot">
            {message?.near && <div className="p-note p-warn p-eq-near" role="alert">{message.text}</div>}
            {nothing && <p className="p-sub p-eq-near">Elegí al menos una cosa que pueda ver.</p>}
            <button type="button" className="p-btn" onClick={() => void viewAs()} disabled={busy || nothing}><Eye className="p-i" aria-hidden="true"/><span>Ver como</span><span className="p-eq-long">esta persona</span></button>
            <button type="button" className="p-btn p-primary" onClick={() => void save()} disabled={busy || !changed || nothing || (target.kind === 'new' && !validEmail(email))}>{busy ? 'Guardando…' : target.kind === 'new' ? 'Enviar invitación' : <><Check className="p-i" aria-hidden="true"/>Guardar acceso</>}</button>
          </div>}
          {!editable && <p className="p-sub" style={{ marginTop: 12 }}>{isOwner ? 'El dueño tiene acceso a todo y no se puede modificar.' : isSelf ? 'Tu propio acceso lo cambia otra persona con permiso para gestionar el equipo.' : above && canEdit ? 'Tiene más acceso que vos: solo lo cambia el dueño.' : 'Solo quien puede editar el equipo cambia estos accesos.'}</p>}
        </>}
      </div>
    </div>
  </section>;
}

// Cupo del equipo: cuántas personas incluye el plan y cómo están los lugares (casilleros).
function SeatHeader({ capacity }: { capacity: TeamCapacity }) {
  const limit = capacity.limit;
  const used = capacity.used;
  const boxes = seatBoxes(capacity);
  const trial = capacity.planName.startsWith('Prueba');
  return <>
    <div className="p-cd-seatHead">
      <div><h3>Quién entra a tu cuenta</h3>{limit !== null && <span className="p-sub">{trial ? `Tu prueba gratis incluye ${limit} ${limit === 1 ? 'persona' : 'personas'}, contándote a vos.` : `Tu plan ${capacity.planName} incluye ${limit} ${limit === 1 ? 'persona' : 'personas'}, contándote a vos.`}</span>}</div>
      <div className="p-cd-seatCount"><b>{used} <span>de {limit ?? '—'}</span></b>{limit !== null && <small>{capacity.remaining === 0 ? 'Sin lugares libres' : capacity.remaining === 1 ? 'Te queda 1 lugar' : `Te quedan ${capacity.remaining} lugares`}</small>}</div>
    </div>
    {boxes.length > 0 ? <>
      <div className="p-cd-seats" style={{ gridTemplateColumns: `repeat(${Math.min(boxes.length, 10)},1fr)` }} aria-hidden="true">{boxes.map((kind, index) => <span key={index} className={`p-cd-seat p-cd-${kind}`}/>)}</div>
      <div className="p-cd-seatLegend"><span><i className="p-cd-used"/>Ya entran</span><span><i className="p-cd-pending"/>Invitación enviada</span><span><i/>Libre</span></div>
    </> : limit !== null && <span className="p-tpCapBar p-cd-seatBar"><i style={{ width: `${Math.min(100, used / limit * 100)}%` }}/></span>}
  </>;
}

// Equipo completo: en vez de un error, qué plan deja sumar más gente.
function SeatsFull({ capacity, onPlans }: { capacity: TeamCapacity; onPlans: () => void }) {
  if (capacity.limit === null) return <div className="p-note p-warn p-cd-full"><b>Cupo a medida.</b> En Enterprise la cantidad de personas se acuerda con Rentia: escribinos a {LEGAL.email}.</div>;
  const next = nextSeatPlan(capacity.limit);
  return <div className="p-note p-warn p-cd-full">
    Llegaste a {capacity.limit === 1 ? 'la persona' : `las ${capacity.limit} personas`} de {capacity.planName.startsWith('Prueba') ? 'tu prueba gratis' : `tu plan ${capacity.planName}`}.
    {next ? <> Para sumar a alguien más, pasá a <b>{next.name}</b> ({next.users} personas) o sacale el acceso a alguien.</> : <> Si necesitás más lugares, escribinos y lo armamos a medida.</>}
    <div style={{ marginTop: 10 }}>{next ? <button type="button" className="p-btn p-small" onClick={onPlans}>Ver planes</button> : <a className="p-btn p-small" href={`mailto:${LEGAL.email}`}>Escribirnos</a>}</div>
  </div>;
}
