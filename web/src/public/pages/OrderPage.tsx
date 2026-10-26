import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { api } from '../../lib/api';
import { ORDER_STATUS, PAYMENT_STATUS, brl, fmtDateTime, waLink } from '../../lib/format';
import { useSiteData } from '../../lib/site';
import { useToast } from '../../lib/toast';
import { WhatsAppIcon } from '../components/Icons';
import { Container } from '../components/Section';

export default function OrderPage() {
  const { code = '' } = useParams();
  const [params] = useSearchParams();
  const { content } = useSiteData();
  const toast = useToast();
  const [o, setO] = useState<any>(null);
  const [err, setErr] = useState('');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    api.get(`/api/public/orders/${encodeURIComponent(code)}`).then(setO).catch((e) => setErr(e.message));
  }, [code]);

  if (err) return <section className="min-h-screen pt-40 text-center text-ash">{err}</section>;
  if (!o) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="size-6 animate-spin text-ash" /></div>;

  const summary = `Olá! Fiz o pedido ${o.code} pelo site:\n${o.items.map((i: any) => `• ${i.qty}x ${i.name}${i.variant_name ? ` (${i.variant_name})` : ''}`).join('\n')}\nTotal: ${brl(o.total_cents)} (${o.delivery_method === 'entrega' ? 'entrega' : 'retirada'}).`;
  const pay = async () => {
    setPaying(true);
    try {
      const r = await api.post<{ checkoutUrl: string }>(`/api/public/orders/${o.code}/pay`);
      window.location.href = r.checkoutUrl;
    } catch (e: any) {
      toast('error', e.message);
      setPaying(false);
    }
  };

  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-2xl">
        {params.get('novo') && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 15 }} className="mb-6 flex size-16 items-center justify-center rounded-full border border-accent text-accent">
            <Check className="size-8" />
          </motion.div>
        )}
        <p className="eyebrow">Pedido {o.code}</p>
        <h1 className="font-display mt-3 text-5xl font-black uppercase">{params.get('novo') ? `Pedido recebido, ${o.customer_first_name}!` : 'Acompanhe seu pedido'}</h1>
        <div className="mt-6 flex flex-wrap gap-3 text-xs uppercase tracking-widest">
          <span className="border border-white/15 px-3 py-1.5">{ORDER_STATUS[o.status]?.label}</span>
          <span className={`border px-3 py-1.5 ${o.payment_status === 'aprovado' ? 'border-ok/50 text-ok' : 'border-warn/50 text-warn'}`}>{PAYMENT_STATUS[o.payment_status]?.label}</span>
        </div>
        <p className="mt-2 text-xs text-smoke">Realizado em {fmtDateTime(o.created_at)}</p>

        <ul className="mt-8 divide-y divide-white/[0.06] border-y border-white/[0.06] text-sm">
          {o.items.map((i: any, k: number) => (
            <li key={k} className="flex justify-between py-3"><span>{i.qty}× {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}</span><span>{brl(i.unit_price_cents * i.qty)}</span></li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1 text-sm">
          {o.discount_cents > 0 && <div className="flex justify-between text-ok"><dt>Descontos</dt><dd>− {brl(o.discount_cents)}</dd></div>}
          {o.shipping_cents > 0 && <div className="flex justify-between"><dt className="text-ash">Entrega</dt><dd>{brl(o.shipping_cents)}</dd></div>}
          <div className="flex justify-between pt-2 text-base"><dt>Total</dt><dd className="font-display text-3xl font-black text-accent">{brl(o.total_cents)}</dd></div>
        </dl>

        <div className="mt-8 space-y-3">
          {o.payment_mode === 'online' && o.payment_status === 'pendente' && o.status !== 'cancelado' && (
            o.onlinePaymentAvailable
              ? <button onClick={pay} disabled={paying} className="btn-razor w-full">{paying && <Loader2 className="size-4 animate-spin" />} Pagar agora</button>
              : <p className="text-sm text-warn">Pagamento online indisponível no momento. Fale com a barbearia.</p>
          )}
          {o.payment_mode === 'online' && o.payment_status === 'pendente' && (
            <p className="text-xs text-smoke">A confirmação do pagamento é feita automaticamente pelo provedor e pode levar alguns minutos. Atualize esta página depois.</p>
          )}
          {o.payment_mode === 'whatsapp' && content.contact.whatsapp && o.status !== 'cancelado' && (
            <a href={waLink(content.contact.whatsapp, summary)} target="_blank" rel="noopener noreferrer" className="btn-razor w-full"><WhatsAppIcon className="size-4" /> Enviar pedido pelo WhatsApp</a>
          )}
          {o.payment_mode === 'loja' && o.status !== 'cancelado' && <p className="text-sm text-ash">Pagamento na retirada, na barbearia. Guarde o código <strong className="text-bone">{o.code}</strong>.</p>}
          <Link to="/" className="btn-ghost w-full">Voltar ao site</Link>
        </div>
      </Container>
    </section>
  );
}
