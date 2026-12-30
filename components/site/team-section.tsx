// Sección de la portada: equipo con permisos por área (cada persona ve y hace solo lo suyo). Sigue a Equipo del panel
// (components/panel/team-permissions.tsx y team-access.tsx): los perfiles y qué puede hacer cada uno salen de lib/team-permissions.ts.
import { Calculator, Megaphone, Briefcase, UsersRound } from 'lucide-react';
import type { Lang } from '../../lib/landing-i18n';

const COPY = {
  es: {
    tag: 'Equipo', h2a: 'Todos trabajan sobre', h2b: 'el mismo negocio.',
    lede: 'Sumá a tu socio, tu equipo y tu contador. Cada uno ve y hace solo lo que le toca. Y antes de darle el acceso, mirás Rentia como la va a ver.',
    roles: [['Socios y dueños', 'Todo el negocio.'], ['Marketing', 'Publicidad, campañas y creativos.'], ['Administración', 'Caja, compras y facturación.'], ['Contador', 'Comprobantes, impuestos y reportes.']],
    who: 'Quién entra a tu cuenta', seats: 'Te quedan 6 lugares', of: 'de 10',
    people: [['MR', 'Martina R.', 'Dueña', 'Ve y cambia todo.', 'Entró hoy'], ['JP', 'Juan P.', 'Marketing', 'Cambia publicidad. Mira ventas y stock. No ve tu ganancia.', 'Entró hoy'], ['LG', 'Lucía G.', 'Administración', 'Cambia stock, tu ganancia y facturas. Mira ventas y conexiones.', 'Entró ayer'], ['EC', 'Estudio contable', 'Contador', 'Mira ventas, tu ganancia y facturas.', 'Entró ayer']],
    invite: 'Invitar persona', mails: 'Mails: carritos abandonados', viewAs: 'Ver como',
    juan: 'Juan P.', juanRole: 'Marketing · juan@tumarca.com', what: 'Qué ve y qué puede hacer',
    areas: [['Ventas y clientes', 'view'], ['Publicidad y creativos', 'edit'], ['Productos y stock', 'view'], ['Ganancia y finanzas', 'none'], ['Facturación ARCA', 'none']],
    access: { none: 'No ve', view: 'Mira', edit: 'Cambia' },
  },
  en: {
    tag: 'Team', h2a: 'Everyone works on', h2b: 'the same business.',
    lede: 'Add your partner, your team and your accountant. Each one sees and does only their part. And before giving access, you view Rentia the way they will.',
    roles: [['Partners and owners', 'The whole business.'], ['Marketing', 'Ads, campaigns and creatives.'], ['Operations', 'Cash, purchasing and invoicing.'], ['Accountant', 'Invoices, taxes and reports.']],
    who: 'Who can access your account', seats: '6 seats left', of: 'of 10',
    people: [['MR', 'Martina R.', 'Owner', 'Sees and changes everything.', 'Active today'], ['JP', 'Juan P.', 'Marketing', 'Edits ads. Views sales and stock. Can’t see your profit.', 'Active today'], ['LG', 'Lucía G.', 'Operations', 'Edits stock, your profit and invoices. Views sales and connections.', 'Active yesterday'], ['EC', 'Accounting firm', 'Accountant', 'Views sales, your profit and invoices.', 'Active yesterday']],
    invite: 'Invite someone', mails: 'Emails: abandoned carts', viewAs: 'View as',
    juan: 'Juan P.', juanRole: 'Marketing · juan@yourbrand.com', what: 'What they see and can do',
    areas: [['Sales and customers', 'view'], ['Ads and creatives', 'edit'], ['Products and stock', 'view'], ['Profit and finances', 'none'], ['ARCA invoicing', 'none']],
    access: { none: 'Can’t see', view: 'Views', edit: 'Edits' },
  },
  pt: {
    tag: 'Equipe', h2a: 'Todos trabalham no', h2b: 'mesmo negócio.',
    lede: 'Adicione seu sócio, sua equipe e seu contador. Cada um vê e faz só o que é seu. E antes de dar o acesso, você olha a Rentia como a pessoa vai ver.',
    roles: [['Sócios e donos', 'O negócio todo.'], ['Marketing', 'Anúncios, campanhas e criativos.'], ['Administração', 'Caixa, compras e faturamento.'], ['Contador', 'Notas, impostos e relatórios.']],
    who: 'Quem acessa sua conta', seats: 'Restam 6 vagas', of: 'de 10',
    people: [['MR', 'Martina R.', 'Dona', 'Vê e altera tudo.', 'Entrou hoje'], ['JP', 'Juan P.', 'Marketing', 'Altera anúncios. Vê vendas e estoque. Não vê seu lucro.', 'Entrou hoje'], ['LG', 'Lucía G.', 'Administração', 'Altera estoque, seu lucro e notas. Vê vendas e conexões.', 'Entrou ontem'], ['EC', 'Escritório contábil', 'Contador', 'Vê vendas, seu lucro e notas.', 'Entrou ontem']],
    invite: 'Convidar pessoa', mails: 'E-mails: carrinhos', viewAs: 'Ver como',
    juan: 'Juan P.', juanRole: 'Marketing · juan@suamarca.com', what: 'O que vê e o que pode fazer',
    areas: [['Vendas e clientes', 'view'], ['Anúncios e criativos', 'edit'], ['Produtos e estoque', 'view'], ['Lucro e finanças', 'none'], ['Faturamento ARCA', 'none']],
    access: { none: 'Não vê', view: 'Vê', edit: 'Altera' },
  },
} as const;
const ROLE_ICONS = [UsersRound, Megaphone, Briefcase, Calculator];
type AccessKey = 'none' | 'view' | 'edit';

export default function TeamSection({ lang }: { lang: Lang }) {
  const c = COPY[lang] ?? COPY.es;
  return <section className="section tmSection" id="equipo">
    <div className="shell">
      <div className="sectionHead center" data-reveal><span className="tag">{c.tag}</span><h2>{c.h2a}<br/><em>{c.h2b}</em></h2><p className="lede">{c.lede}</p></div>
      <div className="tmGrid" data-reveal>
        <ul className="tmRoles">{c.roles.map(([title, text], index) => {
          const Icon = ROLE_ICONS[index];
          return <li key={title}><Icon aria-hidden="true"/><div><b>{title}</b><span>{text}</span></div></li>;
        })}</ul>
        <div className="tmStage">
          <article className="tmCard">
            <div className="tmCardHead"><b>{c.who}</b><span><span><strong>4</strong> {c.of}</span><small>{c.seats}</small><i className="tmDots">{Array.from({ length: 10 }, (_, index) => <em key={index} className={index < 4 ? 'on' : undefined}/>)}</i></span></div>
            {c.people.map(([initials, name, role, scope, entry], index) => <div className="tmPerson" key={name}>
              <span className="tmAvatar" data-tone={index}>{initials}</span>
              <span className="tmName"><b>{name}</b></span>
              <span className="tmRole">{entry}</span>
              <span className={index === 0 ? 'tmOwner' : 'tmEdit'}>{role}</span>
              <small style={{ gridColumn: '2 / -1', marginTop: -8, color: 'var(--dim)', fontSize: 12 }}>{scope}</small>
            </div>)}
            <div className="tmInvite">{c.invite}</div>
          </article>
          <article className="tmFloat">
            <div className="tmFloatHead"><span className="tmAvatar" data-tone={1}>JP</span><span><b>{c.juan}</b><small>{c.juanRole}</small></span></div>
            <small className="tmWhat">{c.what}</small>
            {c.areas.map(([area, access]) => <div className={`tmArea tm-${access}`} key={area}><span>{area}</span>
              <span className="tmSeg" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{(['none', 'view', 'edit'] as AccessKey[]).map(key => <i key={key} className={key === access ? 'on' : undefined}>{c.access[key]}</i>)}</span></div>)}
            <div className="tmArea"><span>{c.mails}</span><span className="tmEdit">{c.viewAs}</span></div>
          </article>
        </div>
      </div>
    </div>
  </section>;
}
