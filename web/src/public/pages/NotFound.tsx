import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="font-display text-metal text-[9rem] font-black leading-none">404</p>
      <h1 className="font-display mt-2 text-3xl font-black uppercase">Página não encontrada</h1>
      <p className="mt-3 text-ash">O endereço acessado não existe ou foi removido.</p>
      <div className="mt-8 flex gap-3">
        <Link to="/" className="btn-ghost">Início</Link>
        <Link to="/agendar" className="btn-razor">Agendar</Link>
      </div>
    </section>
  );
}
