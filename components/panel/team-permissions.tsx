'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeDollarSign, Check, Mail, Megaphone, PackageSearch, PlugZap, Receipt, ShoppingCart, Trash2, UserPlus, UsersRound, type LucideIcon } from 'lucide-react';
import { AREA_IDS, AREA_LABELS, PROFILES, profileOf, type Access, type AreaId, type Permissions } from '../../lib/team-permissions';
import type { TeamCapacity } from '../../lib/team-capacity';
import { confirmDialog } from './rp-confirm';
import './team-permissions.css';

// Equipo con permisos por área: cada persona ve en el menú solo las áreas que tiene, y en cada una
// puede "ver" o "editar". Se arranca con un perfil (Socio, Marketing…) y se ajusta área por área.
// El servidor vuelve a revisar cada pedido: lo que no ve, no lo puede pedir.

const ICONS: Record<AreaId, LucideIcon> = { ventas: ShoppingCart, publicidad: Megaphone, productos: PackageSearch, finanzas: BadgeDollarSign, facturacion: Receipt, configuracion: PlugZap, equipo: UsersRound };
const ACCESS_LABEL: Record<Access, string> = { none: 'No ve', view: 'Ve', edit: 'Edita' };
const summary = (permissions: Permissions) => {
  const seen = AREA_IDS.filter(area => permissions[area] !== 'none').length;
  const edits = AREA_IDS.filter(area => permissions[area] === 'edit').length;
  return seen === AREA_IDS.length && edits === AREA_IDS.length ? 'Todo' : `${seen} ${seen === 1 ? 'área' : 'áreas'} · edita ${edits}`;
};
const profileName = (permissions: Permissions) => PROFILES.find(profile => profile.id === profileOf(permissions))?.label ?? 'A medida';
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

type Member = { userId: string; name: string; email: string; imageUrl?: string; owner: boolean; permissions: Permissions };
type Invitation = { id: string; email: string; expiresAt: number; permissions: Permissions };
type TeamData = { members: Member[]; invitations: Invitation[]; canManage: boolean; currentUserId?: string; transition?: boolean; capacity: TeamCapacity };
type Target = { kind: 'member'; id: string } | { kind: 'invitation'; id: string } | { kind: 'new' };

const ERRORS: Record<string, string> = {
  forbidden: 'Tu acceso no permite gestionar el equipo.',
  area_forbidden: 'Tu acceso no permite gestionar el equipo.',
  team_limit_reached: 'El cupo está completo. Cancelá una invitación pendiente o revisá los planes.',
  team_provider_limit: 'Por ahora cada tienda puede tener hasta 5 personas. Cancelá una invitación pendiente para sumar a alguien.',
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

export function TeamSection({ onPlans }: { onPlans: () => void }) {
  const [data, setData] = useState<TeamData | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [draft, setDraft] = useState<Permissions>(PROFILES[1].permissions);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const response = await fetch('/api/team', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('load');
    const next = await response.json() as TeamData;
    setData(next); setFailed(false);
    return next;
  }, []);
  useEffect(() => { queueMicrotask(() => { load().then(next => {
    const first = next.members.find(member => !member.owner && member.userId !== next.currentUserId);
    if (first) { setTarget({ kind: 'member', id: first.userId }); setDraft(first.permissions); }
  }).catch(() => setFailed(true)); }); }, [load]);

  const selected = useMemo(() => {
    if (!data || !target || target.kind === 'new') return null;
    return target.kind === 'member' ? data.members.find(member => member.userId === target.id) ?? null : data.invitations.find(invitation => invitation.id === target.id) ?? null;
  }, [data, target]);
  const original = selected?.permissions ?? null;
  const changed = target?.kind === 'new' || Boolean(original && AREA_IDS.some(area => draft[area] !== original[area]));
  const current = profileOf(draft);
  const used = data ? data.members.length + data.invitations.length : 0;
  const full = Boolean(data && (data.capacity.limit === null || data.capacity.remaining === 0));
  const canEdit = Boolean(data?.canManage && !data.transition);
  const editable = canEdit && (target?.kind !== 'member' || (target.id !== data?.currentUserId && !data?.members.find(member => member.userId === target.id)?.owner));

  function choose(next: Target, permissions: Permissions) { setTarget(next); setDraft(permissions); setMessage(''); }
  async function send(method: string, body: Record<string, unknown>, success: string) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/team', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      setMessage(response.ok ? success : ERRORS[result.error || ''] || 'No pudimos confirmar el cambio. Actualizá la página antes de reintentar.');
      await load();
      return response.ok;
    } catch { setMessage('No pudimos confirmar la operación. Revisá el equipo antes de reintentar.'); await load().catch(() => undefined); return false; }
    finally { setBusy(false); }
  }
  async function save() {
    if (!target) return;
    if (target.kind === 'new') {
      if (!validEmail(email)) { setMessage(ERRORS.invalid_email); return; }
      const ok = await send('POST', { email: email.trim(), permissions: draft }, 'Invitación enviada. Le reservamos el lugar durante 14 días.');
      if (ok) setEmail('');
      return;
    }
    if (target.kind === 'member') await send('PATCH', { userId: target.id, permissions: draft }, 'Guardado. Ya ve solo lo que le diste.');
    else await send('PATCH', { email: (selected as Invitation).email, permissions: draft }, 'Guardado. Cuando entre, va a ver solo lo que le diste.');
  }
  async function remove() {
    if (!target || target.kind === 'new' || !selected) return;
    const isMember = target.kind === 'member';
    const ok = await confirmDialog({ title: isMember ? `¿Quitar a ${(selected as Member).name}?` : '¿Cancelar la invitación?', message: isMember ? 'Va a dejar de entrar a la tienda. Podés volver a invitarla cuando quieras.' : 'El link que le llegó por mail deja de funcionar.', confirmLabel: isMember ? 'Quitar acceso' : 'Cancelar invitación', danger: true });
    if (!ok) return;
    const done = await send('DELETE', isMember ? { userId: target.id } : { invitationId: target.id, email: (selected as Invitation).email }, isMember ? 'Acceso quitado.' : 'Invitación cancelada.');
    if (done) setTarget(null);
  }

  if (failed && !data) return <div className="p-card p-empty">No pudimos cargar el equipo. Recargá la página.</div>;
  if (!data) return <div className="p-card p-empty">Cargando equipo…</div>;

  return <section className="p-tp">
    <div className="p-head"><div><div className="p-eyebrow">ORGANIZACIÓN</div><h1>Equipo y <em>accesos</em></h1><p>Sumá a tu socio, tu equipo y tu contador. Cada uno ve y hace solo lo que le toca.</p></div></div>
    {data.transition && <div className="p-note" style={{ marginBottom: 14 }}>Ingresá con email o Google para vincular tu acceso y habilitar el equipo, sin perder los datos de esta tienda.</div>}
    {full && !data.transition && <div className="p-note p-warn" style={{ marginBottom: 14 }}><b>{data.capacity.limit === null ? 'Cupo a medida.' : 'Cupo de equipo completo.'}</b> {data.capacity.limit === null ? 'En Enterprise la cantidad de personas se acuerda con Rentia: escribinos a hola@rentiaapp.com.' : 'Para sumar a alguien, cancelá una invitación pendiente o pasá a un plan con más lugares.'} {data.capacity.limit !== null && <button type="button" className="p-btn p-small" onClick={onPlans}>Ver planes</button>}</div>}
    {message && <div className="p-note" role="status" style={{ marginBottom: 14 }}>{message}</div>}
    <div className="p-tpGrid">
      <div className="p-card p-tpList">
        <div className="p-tpListHead"><h3>Quién entra a tu cuenta</h3><div className="p-tpCap"><b>{used}</b> de {data.capacity.limit ?? '—'}<span className="p-tpCapBar"><i style={{ width: `${data.capacity.limit ? Math.min(100, used / data.capacity.limit * 100) : 0}%` }}/></span></div></div>
        {data.members.map(member => {
          const self = member.userId === data.currentUserId;
          return <button type="button" key={member.userId} className={`p-tpMember ${target?.kind === 'member' && target.id === member.userId ? 'p-on' : ''}`} onClick={() => choose({ kind: 'member', id: member.userId }, member.permissions)}>
            <span className="p-tpAvatar" data-tone={member.email.length % 4} style={member.imageUrl ? { backgroundImage: `url(${member.imageUrl})`, backgroundSize: 'cover' } : undefined}>{member.imageUrl ? '' : member.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
            <span className="p-tpWho"><b>{member.name}{self ? ' (vos)' : ''}</b><small>{member.email}</small></span>
            <span className="p-tpRole"><b>{member.owner ? 'Dueño' : profileName(member.permissions)}</b><small>{member.owner ? 'Todo' : summary(member.permissions)}</small></span>
          </button>;
        })}
        {data.invitations.map(invitation => <button type="button" key={invitation.id} className={`p-tpMember ${target?.kind === 'invitation' && target.id === invitation.id ? 'p-on' : ''}`} onClick={() => choose({ kind: 'invitation', id: invitation.id }, invitation.permissions)}>
          <span className="p-tpAvatar p-tpPending"><Mail aria-hidden="true"/></span>
          <span className="p-tpWho"><b>{invitation.email}</b><small>Invitación enviada</small></span>
          <span className="p-tpRole"><b>{profileName(invitation.permissions)}</b><small>{summary(invitation.permissions)}</small></span>
        </button>)}
        {canEdit && <button type="button" className="p-btn p-primary p-tpInvite" onClick={() => { choose({ kind: 'new' }, PROFILES[1].permissions); setEmail(''); }} disabled={full}><UserPlus className="p-i" aria-hidden="true"/>Invitar persona</button>}
      </div>

      <div className="p-card p-tpEditor">
        {!target ? <p className="p-sub">Elegí una persona para ver su acceso.</p> : <>
          <div className="p-tpEditorHead">
            {target.kind === 'new' ? <div className="p-tpEmail"><span className="p-eyebrowS">NUEVA INVITACIÓN</span><input value={email} onChange={event => setEmail(event.target.value)} placeholder="nombre@tumarca.com" aria-label="Correo" type="email"/></div>
              : <div><span className="p-eyebrowS">{target.kind === 'invitation' ? 'INVITACIÓN PENDIENTE' : 'ACCESO DE'}</span><h3>{target.kind === 'member' ? (selected as Member | null)?.name : (selected as Invitation | null)?.email}</h3>{target.kind === 'member' && <small className="p-sub">{(selected as Member | null)?.email}</small>}</div>}
            {target.kind !== 'new' && editable && <button type="button" className="p-btn p-small p-ghost" onClick={() => void remove()} disabled={busy}><Trash2 className="p-i" aria-hidden="true"/>{target.kind === 'member' ? 'Quitar acceso' : 'Cancelar invitación'}</button>}
          </div>
          {editable && <><p className="p-sub p-tpHint">Empezá con un perfil y ajustá lo que quieras.</p>
            <div className="p-tpProfiles">{PROFILES.map(profile => <button type="button" key={profile.id} className={current === profile.id ? 'p-on' : undefined} onClick={() => setDraft(profile.permissions)}><b>{profile.label}</b><small>{profile.hint}</small></button>)}
              {!current && <span className="p-tpCustom">A medida</span>}</div></>}
          <div className="p-tpAreas">{AREA_IDS.map(area => {
            const Icon = ICONS[area], value = draft[area];
            return <div className={`p-tpArea p-tpA-${value}`} key={area}>
              <i><Icon aria-hidden="true"/></i>
              <span><b>{AREA_LABELS[area].label}</b><small>{AREA_LABELS[area].sections}</small></span>
              {editable ? <div className="p-tpSeg" role="radiogroup" aria-label={AREA_LABELS[area].label}>{(['none', 'view', 'edit'] as Access[]).map(access => <button type="button" role="radio" aria-checked={value === access} key={access} className={value === access ? 'p-on' : undefined} onClick={() => setDraft({ ...draft, [area]: access })}>{ACCESS_LABEL[access]}</button>)}</div>
                : <span className="p-tpValue">{ACCESS_LABEL[value]}</span>}
            </div>;
          })}</div>
          {editable && <div className="p-tpFoot">
            <span className="p-sub">Lo que no ve, no aparece en su menú y el servidor lo bloquea.</span>
            <button type="button" className="p-btn p-primary" onClick={() => void save()} disabled={busy || !changed || (target.kind === 'new' && !validEmail(email))}>{busy ? 'Guardando…' : target.kind === 'new' ? 'Enviar invitación' : <><Check className="p-i" aria-hidden="true"/>Guardar acceso</>}</button>
          </div>}
          {!editable && target.kind === 'member' && <p className="p-sub" style={{ marginTop: 12 }}>{(selected as Member | null)?.owner ? 'El dueño tiene acceso a todo y no se puede modificar.' : target.id === data.currentUserId ? 'Tu propio acceso lo cambia otra persona con permiso para gestionar el equipo.' : 'Solo quien puede editar el equipo cambia estos accesos.'}</p>}
        </>}
      </div>
    </div>
  </section>;
}
