import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import { api } from '../../lib/api';
import { APPT_STATUS, brl, fmtDate } from '../../lib/format';
import { Container } from '../components/Section';

export default function AppointmentPage() {
  const { code = '' } = useParams();
  const [a, setA] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get(`/api/public/appointments/${encodeURIComponent(code)}`).then(setA).catch((e) => setErr(e.message));
  }, [code]);
  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-xl">
        <p className="eyebrow">Comprovante de agendamento</p>
        {err && <p className="mt-6 text-ash">{err} <Link to="/agendar" className="text-accent underline">Fazer um agendamento</Link></p>}
        {a && (
          <div className="mt-6 border border-white/10 bg-coal p-6 sm:p-8">
            <h1 className="font-display text-4xl font-black uppercase">{a.service_name}</h1>
            <p className="mt-1 text-sm text-ash">Status: <span className="text-bone">{APPT_STATUS[a.status]?.label}</span></p>
            <dl className="mt-6 space-y-3 text-sm">
              {[['Data', fmtDate(a.date, 'weekday')], ['Horário', `${a.start} – ${a.end}`], ['Profissional', a.professional_name], ['Valor', brl(a.price_cents)], ['Código', a.code]].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-white/5 pb-2"><dt className="text-ash">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
            {['aguardando', 'confirmado'].includes(a.status) && (
              <a href={`/api/public/appointments/${a.code}/ics`} className="btn-ghost mt-8 w-full"><CalendarPlus className="size-4" /> Adicionar ao calendário</a>
            )}
          </div>
        )}
      </Container>
    </section>
  );
}
