import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Loader2, User } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { MONTHS, WEEKDAYS_SHORT, brl, fmtDate, maskPhone, waLink } from '../../lib/format';
import { useFx } from '../../lib/motion';
import { useSiteData, type Service } from '../../lib/site';
import { WhatsAppIcon } from './Icons';

interface Day { date: string; available: boolean; count: number }
interface DaysResp { today: string; windowDays: number; suspended: boolean; suspendedMessage: string; days: Day[] }
interface Slot { start: number; label: string; professionalIds: number[] }
interface Booked { code: string; service_name: string; date: string; start: string; end: string; price_cents: number; professional_name: string; client_first_name: string; status: string }

const STEPS = ['Serviço', 'Data e horário', 'Seus dados', 'Confirmação'];
const finalPrice = (s: Service) => (s.promo_price_cents != null && s.promo_price_cents < s.price_cents ? s.promo_price_cents : s.price_cents);

export default function BookingWidget({ initialServiceId }: { initialServiceId?: number }) {
  const { services, professionals: sitePros, content, booking } = useSiteData();
  const fx = useFx();
  const [step, setStep] = useState(initialServiceId && services.some((s) => s.id === initialServiceId) ? 1 : 0);
  const [dir, setDir] = useState(1);
  const [serviceId, setServiceId] = useState<number | null>(initialServiceId && services.some((s) => s.id === initialServiceId) ? initialServiceId : services.length === 1 ? services[0].id : null);
  const [proId, setProId] = useState<number | 'any'>('any');
  const [days, setDays] = useState<DaysResp | null>(null);
  const [month, setMonth] = useState(0);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotReason, setSlotReason] = useState<string>('');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '', consent: false, website: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Booked | null>(null);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const pros = service?.professionals ?? [];
  const proName = (id: number) => pros.find((p) => p.id === id)?.name ?? sitePros.find((p) => p.id === id)?.name ?? '';

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
    setError('');
  };

  // Dias com disponibilidade real (consulta o servidor)
  useEffect(() => {
    if (!serviceId) return;
    setDays(null);
    setDate(null);
    setSlots(null);
    setSlot(null);
    api.get<DaysResp>(`/api/public/availability/days?service=${serviceId}&professional=${proId}`).then((d) => {
      setDays(d);
      setMonth(0);
    }).catch((e) => setError(e.message));
  }, [serviceId, proId]);

  useEffect(() => {
    if (!serviceId || !date) return;
    setSlots(null);
    setSlot(null);
    api.get<{ slots: Slot[]; reason?: string }>(`/api/public/availability?service=${serviceId}&date=${date}&professional=${proId}`)
      .then((r) => { setSlots(r.slots); setSlotReason(r.reason ?? ''); })
      .catch((e) => setError(e.message));
  }, [serviceId, date, proId]);

  const months = useMemo(() => {
    if (!days) return [];
    const keys = [...new Set(days.days.map((d) => d.date.slice(0, 7)))];
    return keys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1));
      const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const cells: (string | null)[] = Array(first.getUTCDay()).fill(null);
      for (let d = 1; d <= total; d++) cells.push(`${k}-${String(d).padStart(2, '0')}`);
      return { key: k, label: `${MONTHS[m - 1]} ${y}`, cells };
    });
  }, [days]);
  const dayMap = useMemo(() => new Map(days?.days.map((d) => [d.date, d]) ?? []), [days]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Informe seu nome.';
    const digits = form.phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) e.phone = 'Informe DDD + número.';
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) e.email = 'E-mail inválido.';
    if (!form.consent) e.consent = 'É necessário aceitar para continuar.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const confirm = async () => {
    if (!service || !date || !slot) return;
    setLoading(true);
    setError('');
    try {
      const r = await api.post<Booked>('/api/public/appointments', {
        service_id: service.id, professional_id: proId === 'any' ? null : proId, date, start_min: slot.start,
        name: form.name.trim(), phone: form.phone, email: form.email.trim(), notes: form.notes.trim(), consent: form.consent, website: form.website,
      });
      setDone(r);
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      if (err.status === 409) {
        // horário foi ocupado: recarrega os horários e volta para a escolha
        setSlot(null);
        const r = await api.get<{ slots: Slot[]; reason?: string }>(`/api/public/availability?service=${service.id}&date=${date}&professional=${proId}`).catch(() => null);
        if (r) setSlots(r.slots);
        go(1);
      }
    } finally {
      setLoading(false);
    }
  };

  const variants = {
    enter: (d: number) => (fx.reduced ? { opacity: 0 } : { opacity: 0, x: 40 * d }),
    center: { opacity: 1, x: 0 },
  };

  if (done) {
    const startCompact = done.date.replace(/-/g, '') + 'T' + done.start.replace(':', '') + '00';
    const endCompact = done.date.replace(/-/g, '') + 'T' + done.end.replace(':', '') + '00';
    const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${done.service_name} — ${content.brand.name}`)}&dates=${startCompact}/${endCompact}&details=${encodeURIComponent(`Código: ${done.code}`)}&location=${encodeURIComponent(`${content.location.street}, ${content.location.city}`)}`;
    const wa = content.contact.whatsapp
      ? waLink(content.contact.whatsapp, `Olá! Acabei de agendar pelo site: ${done.service_name} em ${fmtDate(done.date)} às ${done.start}. Código ${done.code}.`)
      : null;
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mx-auto max-w-2xl border border-accent/40 bg-coal p-6 text-center sm:p-12" role="status">
        <motion.div initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.15 }} className="mx-auto flex size-20 items-center justify-center rounded-full border border-accent text-accent shadow-[0_0_40px_-6px_var(--color-glow)]">
          <Check className="size-9" strokeWidth={2.5} />
        </motion.div>
        <p className="eyebrow mt-8">{done.status === 'confirmado' ? 'Agendamento confirmado' : 'Agendamento recebido'}</p>
        <h3 className="font-display mt-3 text-4xl font-black uppercase text-bone sm:text-5xl">Tudo certo, {done.client_first_name}!</h3>
        <dl className="mx-auto mt-8 grid max-w-md grid-cols-2 gap-px overflow-hidden border border-white/10 bg-white/10 text-left text-sm">
          {[
            ['Serviço', done.service_name], ['Valor', brl(done.price_cents)], ['Data', fmtDate(done.date, 'weekday')], ['Horário', `${done.start} – ${done.end}`],
            ['Profissional', done.professional_name], ['Código', done.code],
          ].map(([k, v]) => (
            <div key={k} className="bg-ink p-4"><dt className="text-[0.62rem] uppercase tracking-[0.2em] text-smoke">{k}</dt><dd className={`mt-1 text-bone ${k === 'Código' ? 'font-mono tracking-widest text-accent' : ''}`}>{v}</dd></div>
          ))}
        </dl>
        {done.status !== 'confirmado' && <p className="mt-6 text-sm text-ash">Seu horário está reservado. A barbearia poderá confirmar pelo WhatsApp informado.</p>}
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <a href={`/api/public/appointments/${done.code}/ics`} className="btn-ghost"><CalendarPlus className="size-4" /> Adicionar ao calendário</a>
          <a href={gcal} target="_blank" rel="noopener noreferrer" className="btn-ghost">Google Agenda</a>
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-razor"><WhatsAppIcon className="size-4" /> WhatsApp</a>}
        </div>
        <p className="mt-6 text-xs text-smoke">Guarde o código. <Link to={`/agendamento/${done.code}`} className="underline hover:text-bone">Ver comprovante</Link></p>
      </motion.div>
    );
  }

  if (booking.suspended) {
    return (
      <div className="border border-white/10 bg-coal p-8 text-center sm:p-12">
        <p className="font-display text-3xl font-black uppercase">Agenda indisponível</p>
        <p className="mt-3 text-ash">{booking.suspendedMessage || 'No momento não há horários disponíveis para agendamento online.'}</p>
        {content.contact.whatsapp && <a href={waLink(content.contact.whatsapp, content.contact.whatsappMessage)} target="_blank" rel="noopener noreferrer" className="btn-razor mt-6"><WhatsAppIcon className="size-4" /> Falar no WhatsApp</a>}
      </div>
    );
  }

  return (
    <div className="border border-white/[0.08] bg-coal">
      {/* indicador de etapas */}
      <ol className="grid grid-cols-4 border-b border-white/[0.08]" aria-label="Etapas do agendamento">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className="relative px-2 py-4 text-center">
            <span className={`font-display text-lg font-black ${i <= step ? 'text-accent' : 'text-smoke'}`}>0{i + 1}</span>
            <span className={`hidden text-[0.62rem] uppercase tracking-[0.18em] sm:block ${i === step ? 'text-bone' : 'text-smoke'}`}>{s}</span>
            {i === step && <motion.span layoutId="step-bar" className="absolute inset-x-0 -bottom-px h-0.5 bg-accent shadow-[0_0_12px_var(--color-glow)]" />}
          </li>
        ))}
      </ol>

      <div className="relative overflow-hidden p-5 sm:p-10">
        {error && <p role="alert" className="mb-6 border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-bone">{error}</p>}
        {/* animação só de entrada: o conteúdo da etapa nunca depende do fim de uma animação */}
        <div>
          <motion.div key={step} custom={dir} variants={variants} initial="enter" animate="center" transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
            {step === 0 && (
              <div>
                <h3 className="font-display text-3xl font-black uppercase">Escolha o serviço</h3>
                {services.length === 0 && <p className="mt-4 text-ash">Nenhum serviço disponível para agendamento no momento.</p>}
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                  {services.map((s) => (
                    <li key={s.id}>
                      <button
                        onClick={() => { setServiceId(s.id); setProId('any'); go(1); }}
                        aria-pressed={serviceId === s.id}
                        className={`flex w-full items-start justify-between gap-4 border p-5 text-left transition duration-300 ${serviceId === s.id ? 'border-accent bg-accent/[0.06] shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'border-white/10 hover:border-white/30'}`}
                      >
                        <span>
                          <span className="font-display block text-2xl font-extrabold uppercase leading-none text-bone">{s.name}</span>
                          {s.includes.length > 0 && <span className="mt-2 block text-xs text-ash">{s.includes.join(' · ')}</span>}
                          <span className="mt-3 flex items-center gap-1.5 text-xs text-smoke"><Clock className="size-3.5" /> {s.duration_min} min</span>
                        </span>
                        <span className="text-right">
                          {finalPrice(s) < s.price_cents && <span className="block text-xs text-smoke line-through">{brl(s.price_cents)}</span>}
                          <span className="font-display text-2xl font-black text-accent">{brl(finalPrice(s))}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {step === 1 && service && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-smoke">Serviço</p>
                    <p className="font-display text-2xl font-extrabold uppercase">{service.name} · <span className="text-accent">{brl(finalPrice(service))}</span> <span className="text-base text-ash">({service.duration_min} min)</span></p>
                  </div>
                  <button onClick={() => go(0)} className="text-xs uppercase tracking-[0.2em] text-ash underline-offset-4 hover:text-accent hover:underline">Trocar</button>
                </div>

                {pros.length > 1 && (
                  <div className="mt-6">
                    <p className="mb-2 text-xs uppercase tracking-[0.2em] text-smoke">Profissional</p>
                    <div className="flex flex-wrap gap-2">
                      {[{ id: 'any' as const, name: 'Sem preferência' }, ...pros].map((p) => (
                        <button key={p.id} onClick={() => setProId(p.id)} aria-pressed={proId === p.id} className={`flex items-center gap-2 border px-4 py-2 text-sm transition ${proId === p.id ? 'border-accent text-bone' : 'border-white/10 text-ash hover:border-white/30'}`}>
                          <User className="size-3.5" /> {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-8 grid gap-8 lg:grid-cols-2">
                  <div>
                    {!days ? (
                      <div className="flex h-72 items-center justify-center text-ash"><Loader2 className="size-5 animate-spin" /></div>
                    ) : !days.days.some((d) => d.available) ? (
                      <p className="border border-white/10 p-6 text-ash">Não existem horários disponíveis nos próximos {days.windowDays} dias. {content.contact.whatsapp && 'Fale conosco pelo WhatsApp.'}</p>
                    ) : (
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <button aria-label="Mês anterior" disabled={month === 0} onClick={() => setMonth((m) => m - 1)} className="p-2 text-ash hover:text-accent disabled:opacity-20"><ChevronLeft className="size-5" /></button>
                          <motion.p key={month} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="font-display text-xl font-bold uppercase tracking-wide">{months[month]?.label}</motion.p>
                          <button aria-label="Próximo mês" disabled={month >= months.length - 1} onClick={() => setMonth((m) => m + 1)} className="p-2 text-ash hover:text-accent disabled:opacity-20"><ChevronRight className="size-5" /></button>
                        </div>
                        <div className="grid grid-cols-7 text-center text-[0.62rem] uppercase tracking-wider text-smoke">
                          {WEEKDAYS_SHORT.map((w) => <span key={w} className="py-2">{w}</span>)}
                        </div>
                        <motion.div key={month} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }} className="grid grid-cols-7 gap-1">
                            {months[month]?.cells.map((c, i) => {
                              if (!c) return <span key={'e' + i} />;
                              const d = dayMap.get(c);
                              const ok = !!d?.available;
                              return (
                                <button
                                  key={c}
                                  disabled={!ok}
                                  onClick={() => setDate(c)}
                                  aria-pressed={date === c}
                                  aria-label={`${fmtDate(c, 'weekday')}${ok ? `, ${d!.count} horários` : ', indisponível'}`}
                                  className={`relative aspect-square text-sm transition ${date === c ? 'bg-accent font-bold text-white' : ok ? 'border border-white/10 text-bone hover:border-accent' : 'text-white/15'} ${c === days.today && date !== c ? 'ring-1 ring-white/30' : ''}`}
                                >
                                  {Number(c.slice(8))}
                                  {ok && date !== c && <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />}
                                </button>
                              );
                            })}
                          </motion.div>
                        <p className="mt-3 text-xs text-smoke">Agendamentos disponíveis para os próximos {days.windowDays} dias.</p>
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="mb-3 text-xs uppercase tracking-[0.2em] text-smoke">{date ? fmtDate(date, 'weekday') : 'Selecione uma data'}</p>
                    {date && !slots && <div className="flex h-40 items-center justify-center text-ash"><Loader2 className="size-5 animate-spin" /></div>}
                    {date && slots && slots.length === 0 && <p className="border border-white/10 p-5 text-sm text-ash">{slotReason || 'Sem horários disponíveis nesta data.'}</p>}
                    {slots && slots.length > 0 && (
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {slots.map((s, i) => (
                          <motion.li key={s.start} initial={fx.reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.025, 0.4) }}>
                            <button onClick={() => setSlot(s)} aria-pressed={slot?.start === s.start} className={`w-full border py-3 text-sm font-semibold tabular-nums transition ${slot?.start === s.start ? 'border-accent bg-accent text-white' : 'border-white/10 text-bone hover:border-accent'}`}>
                              {s.label}
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="mt-10 flex justify-between">
                  <button onClick={() => go(0)} className="btn-ghost">Voltar</button>
                  <button disabled={!slot} onClick={() => go(2)} className="btn-razor">Continuar</button>
                </div>
              </div>
            )}

            {step === 2 && (
              <form onSubmit={(e) => { e.preventDefault(); if (validate()) go(3); }} noValidate>
                <h3 className="font-display text-3xl font-black uppercase">Seus dados</h3>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <Field label="Nome completo *" error={errors.name}>
                    <input className="public-input" autoComplete="name" value={form.name} aria-invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </Field>
                  <Field label="Telefone / WhatsApp *" error={errors.phone}>
                    <input className="public-input" inputMode="tel" autoComplete="tel-national" placeholder="(00) 00000-0000" value={form.phone} aria-invalid={!!errors.phone} onChange={(e) => setForm({ ...form, phone: maskPhone(e.target.value) })} />
                  </Field>
                  <Field label="E-mail (opcional)" error={errors.email}>
                    <input className="public-input" type="email" autoComplete="email" value={form.email} aria-invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                  </Field>
                  <Field label="Observações (opcional)">
                    <input className="public-input" maxLength={300} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                  </Field>
                  <input type="text" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                </div>
                <label className="mt-6 flex items-start gap-3 text-sm text-ash">
                  <input type="checkbox" className="mt-1 size-4 accent-[var(--color-accent)]" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
                  <span>Concordo com o uso dos meus dados para gestão do agendamento, conforme a <Link to="/privacidade" target="_blank" className="text-bone underline">Política de Privacidade</Link>.</span>
                </label>
                {errors.consent && <p className="mt-1 text-xs text-danger">{errors.consent}</p>}
                <div className="mt-10 flex justify-between">
                  <button type="button" onClick={() => go(1)} className="btn-ghost">Voltar</button>
                  <button type="submit" className="btn-razor">Revisar</button>
                </div>
              </form>
            )}

            {step === 3 && service && date && slot && (
              <div>
                <h3 className="font-display text-3xl font-black uppercase">Confirme seu horário</h3>
                <dl className="mt-6 divide-y divide-white/[0.06] border border-white/10">
                  {[
                    ['Serviço', service.name], ['Duração', `${service.duration_min} min`], ['Valor', brl(finalPrice(service))],
                    ['Data', fmtDate(date, 'weekday')], ['Horário', slot.label],
                    ['Profissional', proId === 'any' ? (slot.professionalIds.length === 1 ? proName(slot.professionalIds[0]) || 'Primeiro disponível' : 'Primeiro disponível') : proName(proId)],
                    ['Nome', form.name], ['WhatsApp', form.phone],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 px-5 py-3 text-sm"><dt className="text-ash">{k}</dt><dd className="text-right text-bone">{v}</dd></div>
                  ))}
                </dl>
                {content.contact && <p className="mt-4 text-xs text-smoke">O pagamento é realizado na barbearia, no dia do atendimento.</p>}
                <div className="mt-10 flex justify-between">
                  <button onClick={() => go(2)} className="btn-ghost" disabled={loading}>Voltar</button>
                  <button onClick={confirm} disabled={loading} className="btn-razor">
                    {loading ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirmar agendamento
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs uppercase tracking-[0.15em] text-ash">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}
