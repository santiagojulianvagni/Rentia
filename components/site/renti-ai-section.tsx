// Sección de la portada: Renti con IA. A la izquierda, una pregunta y su respuesta con los números
// de la tienda; a la derecha, los avisos que Renti arma una vez por día. Abajo, lo que conviene saber:
// cupo de preguntas, chat guardado, avisos solo en planes pagos y prueba, y que Rentia solo lee los datos.
import { ArrowUp, Check, Megaphone, Package, Sparkles } from 'lucide-react';
import type { Lang } from '../../lib/landing-i18n';

const COPY = {
  es: {
    tag: 'Renti con IA', isNew: 'Nuevo',
    h2a: 'Una IA que conoce tu negocio,', h2b: 'porque tiene tus números.',
    lede: 'Preguntale a Renti lo que quieras sobre tu tienda y te contesta con tus números reales. Y todos los días te marca lo más importante: qué pierde plata y qué conviene empujar.',
    chatTitle: 'Preguntale a Renti', chatBadge: 'Tu analista',
    question: '¿Cuánto gané en noviembre y qué me comió el margen?',
    answer: ['Ganaste ', '$\u00a08,2\u00a0M', ', un 16,8 % de lo que vendiste. Lo que más pesó:'],
    rows: [['Costo de productos', '34,6 %'], ['Publicidad', '23,5 %'], ['Envíos', '8,1 %']],
    insight: 'La publicidad subió 4 puntos contra octubre: la campaña «Prueba · Estáticos» se llevó $\u00a0410.000 con un ROAS de 1,30x, abajo de tu punto de equilibrio.',
    placeholder: 'Preguntale lo que quieras',
    alertsTitle: 'Renti te avisa', alertsBadge: '3 para hoy',
    alerts: [
      { area: 'Publicidad', icon: 'ads', title: 'Pausá «Prueba · Estáticos»', text: 'ROAS 1,30x, abajo de tu punto de equilibrio de 2,05x. Perdió $\u00a0184.000 esta semana.', action: 'Ver campaña', tone: 'bad' },
      { area: 'Publicidad', icon: 'ads', title: 'Subí 20 % «Spark Ads · UGC»', text: 'ROAS 3,60x estable hace 14 días, con lugar para escalar.', action: 'Ver campaña', tone: 'good' },
      { area: 'Productos', icon: 'product', title: 'Empujá la Crema niacinamida', text: 'Deja 41,2 % de margen y no tiene campaña propia.', action: 'Ver producto', tone: 'good' },
    ],
    facts: ['Desde 3 preguntas por día en el plan gratis', 'Cada persona tiene su chat guardado', 'Avisos diarios en planes pagos y en la prueba', 'Solo lee tus números: los cambios los hacés vos'],
  },
  en: {
    tag: 'Renti with AI', isNew: 'New',
    h2a: 'An AI that knows your store,', h2b: 'because it has your numbers.',
    lede: 'Ask Renti anything about your store and it answers with your real numbers. And every day it flags what matters most: what is losing money and what is worth pushing.',
    chatTitle: 'Ask Renti', chatBadge: 'Your analyst',
    question: 'How much did I make in November, and what ate my margin?',
    answer: ['You made ', '$\u00a08.2\u00a0M', ', 16.8% of what you sold. What weighed the most:'],
    rows: [['Product cost', '34.6%'], ['Advertising', '23.5%'], ['Shipping', '8.1%']],
    insight: 'Advertising rose 4 points vs. October: the «Test · Statics» campaign spent $\u00a0410,000 at a 1.30x ROAS, below your break-even.',
    placeholder: 'Ask anything',
    alertsTitle: 'Renti lets you know', alertsBadge: '3 for today',
    alerts: [
      { area: 'Advertising', icon: 'ads', title: 'Pause «Test · Statics»', text: 'ROAS 1.30x, below your 2.05x break-even. Lost $\u00a0184,000 this week.', action: 'See campaign', tone: 'bad' },
      { area: 'Advertising', icon: 'ads', title: 'Raise «Spark Ads · UGC» 20%', text: 'ROAS 3.60x, steady for 14 days, with room to scale.', action: 'See campaign', tone: 'good' },
      { area: 'Products', icon: 'product', title: 'Push the Niacinamide cream', text: 'Leaves a 41.2% margin and has no campaign of its own.', action: 'See product', tone: 'good' },
    ],
    facts: ['From 3 questions a day on the free plan', 'Each person keeps their own chat', 'Daily alerts on paid plans and the trial', 'It only reads your numbers: you make the changes'],
  },
  pt: {
    tag: 'Renti com IA', isNew: 'Novo',
    h2a: 'Uma IA que conhece sua loja,', h2b: 'porque tem os seus números.',
    lede: 'Pergunte à Renti o que quiser sobre sua loja e ela responde com seus números reais. E todos os dias ela aponta o mais importante: o que perde dinheiro e o que vale impulsionar.',
    chatTitle: 'Pergunte à Renti', chatBadge: 'Seu analista',
    question: 'Quanto lucrei em novembro e o que comeu minha margem?',
    answer: ['Você lucrou ', '$\u00a08,2\u00a0M', ', 16,8 % do que vendeu. O que mais pesou:'],
    rows: [['Custo dos produtos', '34,6 %'], ['Publicidade', '23,5 %'], ['Frete', '8,1 %']],
    insight: 'A publicidade subiu 4 pontos frente a outubro: a campanha «Teste · Estáticos» gastou $\u00a0410.000 com ROAS de 1,30x, abaixo do seu ponto de equilíbrio.',
    placeholder: 'Pergunte o que quiser',
    alertsTitle: 'A Renti avisa', alertsBadge: '3 para hoje',
    alerts: [
      { area: 'Publicidade', icon: 'ads', title: 'Pause «Teste · Estáticos»', text: 'ROAS 1,30x, abaixo do seu ponto de equilíbrio de 2,05x. Perdeu $\u00a0184.000 nesta semana.', action: 'Ver campanha', tone: 'bad' },
      { area: 'Publicidade', icon: 'ads', title: 'Aumente 20 % «Spark Ads · UGC»', text: 'ROAS 3,60x estável há 14 dias, com espaço para escalar.', action: 'Ver campanha', tone: 'good' },
      { area: 'Produtos', icon: 'product', title: 'Impulsione o Creme de niacinamida', text: 'Deixa 41,2 % de margem e não tem campanha própria.', action: 'Ver produto', tone: 'good' },
    ],
    facts: ['A partir de 3 perguntas por dia no plano grátis', 'Cada pessoa tem seu chat salvo', 'Alertas diários nos planos pagos e no teste', 'Só lê seus números: as mudanças você faz'],
  },
} as const;

export default function RentiAiSection({ lang }: { lang: Lang }) {
  const c = COPY[lang] ?? COPY.es;
  return <section className="section aiSection" id="renti-ia">
    <div className="shell">
      <div className="sectionHead center" data-reveal><span className="tag">{c.tag} <b className="ivNew">{c.isNew}</b></span><h2>{c.h2a}<br/><em>{c.h2b}</em></h2><p className="lede">{c.lede}</p></div>

      <div className="aiStage" data-reveal>
        <div className="aiChat">
          <div className="aiHead"><img className="aiAvatar" src="/mascota/canguro-saluda-oscuro.svg" alt=""/><b>{c.chatTitle}</b><span className="aiBadge">{c.chatBadge}</span></div>
          <p className="aiQ">{c.question}</p>
          <div className="aiA">
            <p>{c.answer[0]}<b>{c.answer[1]}</b>{c.answer[2]}</p>
            <ul>{c.rows.map(([label, value]) => <li key={label}><span>{label}</span><b>{value}</b><i style={{ width: value.replace(/[^\d,.]/g, '').replace(',', '.') + '%' }}/></li>)}</ul>
            <p className="aiInsight"><Sparkles aria-hidden="true"/>{c.insight}</p>
          </div>
          <div className="aiInput"><span>{c.placeholder}</span><i aria-hidden="true"><ArrowUp/></i></div>
        </div>

        <div className="aiAlerts">
          <div className="aiHead"><Sparkles className="aiSpark" aria-hidden="true"/><b>{c.alertsTitle}</b><span className="aiBadge">{c.alertsBadge}</span></div>
          {c.alerts.map(alert => <div key={alert.title} className={`aiAlert ${alert.tone}`}>
            <span className="aiArea">{alert.icon === 'ads' ? <Megaphone aria-hidden="true"/> : <Package aria-hidden="true"/>}{alert.area}</span>
            <b>{alert.title}</b><small>{alert.text}</small>
            <span className="aiAction">{alert.action}</span>
          </div>)}
        </div>
      </div>
      <ul className="aiFacts">{c.facts.map(fact => <li key={fact}><Check aria-hidden="true"/>{fact}</li>)}</ul>
    </div>
  </section>;
}
