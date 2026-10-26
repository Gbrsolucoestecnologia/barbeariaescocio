import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Lock } from 'lucide-react';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { brl, maskPhone } from '../../lib/format';
import { useSiteData } from '../../lib/site';
import { useToast } from '../../lib/toast';
import { Container } from '../components/Section';
import { Totals } from './CartPage';

type Mode = 'online' | 'whatsapp' | 'loja';

export default function CheckoutPage() {
  const { store, content } = useSiteData();
  const { cart, refresh } = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [delivery, setDelivery] = useState<'retirada' | 'entrega'>(store.pickupEnabled ? 'retirada' : 'entrega');
  const modes: { key: Mode; label: string; desc: string }[] = [
    ...(store.onlinePaymentAvailable ? [{ key: 'online' as Mode, label: 'Pix ou cartão (online)', desc: 'Pagamento seguro no Mercado Pago. Não armazenamos dados de cartão.' }] : []),
    ...(store.whatsappSalesEnabled && content.contact.whatsapp ? [{ key: 'whatsapp' as Mode, label: 'Combinar pelo WhatsApp', desc: 'Enviamos o resumo do pedido para combinar pagamento e entrega.' }] : []),
    ...(store.payInStoreEnabled ? [{ key: 'loja' as Mode, label: 'Pagar na barbearia', desc: 'Reserve agora e pague na retirada.' }] : []),
  ];
  const [mode, setMode] = useState<Mode | null>(modes[0]?.key ?? null);
  const [f, setF] = useState({ name: '', phone: '', email: '', notes: '', consent: false, zip: '', street: '', number: '', complement: '', neighborhood: '', city: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void refresh(delivery);
  }, [delivery, refresh]);

  if (!cart) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="size-6 animate-spin text-ash" /></div>;
  if (cart.items.length === 0) {
    return (
      <section className="min-h-screen pt-40 text-center">
        <p className="text-ash">Seu carrinho está vazio.</p>
        <Link to="/shop" className="btn-ghost mt-6">Ir para a loja</Link>
      </section>
    );
  }

  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1.5 block text-xs uppercase tracking-[0.15em] text-ash">{label}</span>
      <input className="public-input" value={f[k] as string} aria-invalid={!!errors[k]} onChange={(e) => setF({ ...f, [k]: k === 'phone' ? maskPhone(e.target.value) : e.target.value })} {...props} />
      {errors[k] && <span className="mt-1 block text-xs text-danger">{errors[k]}</span>}
    </label>
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (f.name.trim().length < 2) err.name = 'Informe seu nome.';
    if (f.phone.replace(/\D/g, '').length < 10) err.phone = 'Telefone inválido.';
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) err.email = 'E-mail inválido.';
    if (delivery === 'entrega') {
      if (f.zip.replace(/\D/g, '').length !== 8) err.zip = 'CEP inválido.';
      for (const k of ['street', 'number', 'neighborhood', 'city'] as const) if (!f[k].trim()) err[k] = 'Obrigatório.';
    }
    if (!f.consent) err.consent = 'É necessário aceitar.';
    if (!mode) err.mode = 'Escolha a forma de pagamento.';
    setErrors(err);
    if (Object.keys(err).length) return;
    setSending(true);
    try {
      const r = await api.post<{ code: string; checkoutUrl: string | null; paymentError: string | null }>('/api/public/checkout', {
        name: f.name, phone: f.phone, email: f.email, delivery_method: delivery, payment_mode: mode, notes: f.notes, consent: true,
        address: delivery === 'entrega' ? { zip: f.zip, street: f.street, number: f.number, complement: f.complement, neighborhood: f.neighborhood, city: f.city } : null,
      });
      await refresh();
      if (r.checkoutUrl) window.location.href = r.checkoutUrl;
      else {
        if (r.paymentError) toast('error', r.paymentError);
        nav(`/pedido/${r.code}?novo=1`);
      }
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-5xl">
        <h1 className="font-display text-5xl font-black uppercase sm:text-6xl">Finalizar pedido</h1>
        <form onSubmit={submit} noValidate className="mt-10 grid gap-10 lg:grid-cols-3">
          <div className="space-y-10 lg:col-span-2">
            <fieldset>
              <legend className="eyebrow mb-4">Seus dados</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                {input('name', 'Nome completo *', { autoComplete: 'name' })}
                {input('phone', 'Telefone / WhatsApp *', { inputMode: 'tel', autoComplete: 'tel-national' })}
                {input('email', 'E-mail (opcional)', { type: 'email', autoComplete: 'email' })}
                {input('notes', 'Observações (opcional)', { maxLength: 300 })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="eyebrow mb-4">Entrega</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {store.pickupEnabled && <Choice checked={delivery === 'retirada'} onClick={() => setDelivery('retirada')} title="Retirar na barbearia" desc="Sem custo." />}
                {store.deliveryEnabled && (
                  <Choice checked={delivery === 'entrega'} onClick={() => setDelivery('entrega')} title="Entrega"
                    desc={`${store.deliveryFeeCents ? brl(store.deliveryFeeCents) : 'Grátis'}${store.freeShippingAboveCents ? ` · grátis acima de ${brl(store.freeShippingAboveCents)}` : ''}. ${store.deliveryNote}`} />
                )}
              </div>
              {delivery === 'entrega' && (
                <div className="mt-4 grid gap-4 sm:grid-cols-6">
                  <div className="sm:col-span-2">{input('zip', 'CEP *', { inputMode: 'numeric', autoComplete: 'postal-code' })}</div>
                  <div className="sm:col-span-4">{input('street', 'Rua *', { autoComplete: 'address-line1' })}</div>
                  <div className="sm:col-span-2">{input('number', 'Número *')}</div>
                  <div className="sm:col-span-4">{input('complement', 'Complemento')}</div>
                  <div className="sm:col-span-3">{input('neighborhood', 'Bairro *')}</div>
                  <div className="sm:col-span-3">{input('city', 'Cidade *', { autoComplete: 'address-level2' })}</div>
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend className="eyebrow mb-4">Pagamento</legend>
              {modes.length === 0 ? (
                <p className="border border-warn/40 bg-warn/10 p-4 text-sm">Nenhuma forma de pagamento está disponível no momento. Entre em contato com a barbearia.</p>
              ) : (
                <div className="grid gap-3">
                  {modes.map((m) => <Choice key={m.key} checked={mode === m.key} onClick={() => setMode(m.key)} title={m.label} desc={m.desc} />)}
                </div>
              )}
              {errors.mode && <p className="mt-1 text-xs text-danger">{errors.mode}</p>}
            </fieldset>

            <label className="flex items-start gap-3 text-sm text-ash">
              <input type="checkbox" className="mt-1 size-4 accent-[var(--color-accent)]" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
              <span>Concordo com o uso dos meus dados para processar o pedido, conforme a <Link to="/privacidade" target="_blank" className="text-bone underline">Política de Privacidade</Link>.</span>
            </label>
            {errors.consent && <p className="-mt-8 text-xs text-danger">{errors.consent}</p>}
          </div>

          <aside className="h-fit border border-white/10 bg-coal p-6 lg:sticky lg:top-28">
            <ul className="mb-5 space-y-3 border-b border-white/10 pb-5 text-sm">
              {cart.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3"><span className="text-ash">{i.qty}× {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}</span><span>{brl(i.unit_price_cents * i.qty)}</span></li>
              ))}
            </ul>
            <Totals t={cart.totals} />
            <button type="submit" disabled={sending || !mode} className="btn-razor mt-6 w-full">
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} {mode === 'online' ? 'Ir para pagamento' : 'Confirmar pedido'}
            </button>
          </aside>
        </form>
      </Container>
    </section>
  );
}

function Choice({ checked, onClick, title, desc }: { checked: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick} className={`flex items-start gap-3 border p-4 text-left transition ${checked ? 'border-accent bg-accent/[0.05]' : 'border-white/10 hover:border-white/30'}`}>
      <span className={`mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border ${checked ? 'border-accent' : 'border-white/30'}`}>{checked && <span className="size-2 rounded-full bg-accent" />}</span>
      <span><span className="block font-semibold text-bone">{title}</span><span className="text-xs text-ash">{desc}</span></span>
    </button>
  );
}
