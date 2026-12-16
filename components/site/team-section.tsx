// Sección de la portada: equipo con permisos por área (cada persona ve y hace solo lo suyo).
import { Calculator, Megaphone, Briefcase, UsersRound } from 'lucide-react';
import type { Lang } from '../../lib/landing-i18n';

const COPY = {
  es: {
    tag: 'Equipo', h2a: 'Todos trabajan sobre', h2b: 'el mismo negocio.',
    lede: 'Sumá a tu socio, tu equipo y tu contador. Cada uno ve y hace solo lo que le toca.',
    roles: [['Socios y dueños', 'Todo el negocio.'], ['Marketing', 'Publicidad, campañas y creativos.'], ['Administración', 'Caja, compras y facturación.'], ['Contador', 'Resultados, comprobantes y reportes.']],
    who: 'Quién entra a tu cuenta', seats: 'Usuarios', of: 'de 10',
    people: [['MR', 'Martina R.', 'Dueña', 'Todo'], ['JP', 'Juan P.', 'Marketing', '3 áreas'], ['LG', 'Lucía G.', 'Administración', '5 áreas'], ['EC', 'Estudio contable', 'Contador', 'Solo ver']],
    edit: 'Editar acceso', invite: 'Invitar persona',
    juan: 'Juan P.', juanRole: 'Marketing · juan@tumarca.com', what: 'Qué ve y qué puede hacer',
    areas: [['Ventas y clientes', 'view'], ['Publicidad y creativos', 'edit'], ['Productos y stock', 'view'], ['Finanzas y caja', 'none'], ['Facturación ARCA', 'none']],
    access: { none: 'No ve', view: 'Ve', edit: 'Edita' },
  },
  en: {
    tag: 'Team', h2a: 'Everyone works on', h2b: 'the same business.',
    lede: 'Add your partner, your team and your accountant. Each one sees and does only their part.',
    roles: [['Partners and owners', 'The whole business.'], ['Marketing', 'Ads, campaigns and creatives.'], ['Operations', 'Cash, purchasing and invoicing.'], ['Accountant', 'Results, invoices and reports.']],
    who: 'Who can access your account', seats: 'Users', of: 'of 10',
    people: [['MR', 'Martina R.', 'Owner', 'Everything'], ['JP', 'Juan P.', 'Marketing', '3 areas'], ['LG', 'Lucía G.', 'Operations', '5 areas'], ['EC', 'Accounting firm', 'Accountant', 'View only']],
    edit: 'Edit access', invite: 'Invite someone',
    juan: 'Juan P.', juanRole: 'Marketing · juan@yourbrand.com', what: 'What they see and can do',
    areas: [['Sales and customers', 'view'], ['Ads and creatives', 'edit'], ['Products and stock', 'view'], ['Finance and cash', 'none'], ['ARCA invoicing', 'none']],
    access: { none: 'Hidden', view: 'View', edit: 'Edit' },
  },
  pt: {
    tag: 'Equipe', h2a: 'Todos trabalham no', h2b: 'mesmo negócio.',
    lede: 'Adicione seu sócio, sua equipe e seu contador. Cada um vê e faz só o que é seu.',
    roles: [['Sócios e donos', 'O negócio todo.'], ['Marketing', 'Anúncios, campanhas e criativos.'], ['Administração', 'Caixa, compras e faturamento.'], ['Contador', 'Resultados, notas e relatórios.']],
    who: 'Quem acessa sua conta', seats: 'Usuários', of: 'de 10',
    people: [['MR', 'Martina R.', 'Dona', 'Tudo'], ['JP', 'Juan P.', 'Marketing', '3 áreas'], ['LG', 'Lucía G.', 'Administração', '5 áreas'], ['EC', 'Escritório contábil', 'Contador', 'Só ver']],
    edit: 'Editar acesso', invite: 'Convidar pessoa',
    juan: 'Juan P.', juanRole: 'Marketing · juan@suamarca.com', what: 'O que vê e o que pode fazer',
    areas: [['Vendas e clientes', 'view'], ['Anúncios e criativos', 'edit'], ['Produtos e estoque', 'view'], ['Finanças e caixa', 'none'], ['Faturamento ARCA', 'none']],
    access: { none: 'Não vê', view: 'Vê', edit: 'Edita' },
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
            <div className="tmCardHead"><b>{c.who}</b><span><small>{c.seats}</small><strong>4</strong> {c.of}<i className="tmDots">{Array.from({ length: 10 }, (_, index) => <em key={index} className={index < 4 ? 'on' : undefined}/>)}</i></span></div>
            {c.people.map(([initials, name, role, scope], index) => <div className="tmPerson" key={name}>
              <span className="tmAvatar" data-tone={index}>{initials}</span>
              <span className="tmName"><b>{name}</b><small>{scope}</small></span>
              <span className="tmRole">{role}</span>
              {index === 0 ? <span className="tmOwner">{role}</span> : <span className="tmEdit">{c.edit}</span>}
            </div>)}
            <div className="tmInvite">{c.invite}</div>
          </article>
          <article className="tmFloat">
            <div className="tmFloatHead"><span className="tmAvatar" data-tone={1}>JP</span><span><b>{c.juan}</b><small>{c.juanRole}</small></span></div>
            <small className="tmWhat">{c.what}</small>
            {c.areas.map(([area, access]) => <div className={`tmArea tm-${access}`} key={area}><span>{area}</span>
              <span className="tmSeg">{(['none', 'view', 'edit'] as AccessKey[]).map(key => <i key={key} className={key === access ? 'on' : undefined}>{c.access[key]}</i>)}</span></div>)}
          </article>
        </div>
      </div>
    </div>
  </section>;
}
