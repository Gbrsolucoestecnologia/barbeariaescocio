import { Container } from '../components/Section';
import { useSiteData } from '../../lib/site';

export default function PrivacyPage() {
  const { content, policies } = useSiteData();
  const name = content.brand.name;
  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-3xl">
        <p className="eyebrow">LGPD</p>
        <h1 className="font-display mt-3 text-5xl font-black uppercase">Política de privacidade</h1>
        <div className="mt-8 space-y-5 leading-relaxed text-ash [&_h2]:font-display [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:uppercase [&_h2]:text-bone">
          <p>Esta política explica como a {name} trata os dados pessoais informados neste site, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
          <h2>Dados coletados</h2>
          <p>Nome, telefone/WhatsApp e, opcionalmente, e-mail e observações informados no agendamento ou na compra; endereço de entrega quando aplicável; histórico de atendimentos e pedidos.</p>
          <h2>Finalidade</h2>
          <p>Gerenciar agendamentos e pedidos, entrar em contato sobre o atendimento, emitir comprovantes e cumprir obrigações legais e fiscais. Não vendemos nem compartilhamos seus dados para fins de marketing de terceiros.</p>
          <h2>Pagamentos</h2>
          <p>Pagamentos online são processados pelo provedor de pagamento em ambiente seguro. Não armazenamos dados de cartão.</p>
          <h2>Seus direitos</h2>
          <p>Você pode solicitar acesso, correção ou exclusão dos seus dados pelos nossos canais de contato{content.contact.email ? ` (${content.contact.email})` : ''}. Registros financeiros obrigatórios são mantidos de forma anonimizada.</p>
          <h2>Políticas de atendimento</h2>
          <p>{policies.cancellation}</p>
          <p>{policies.service}</p>
        </div>
      </Container>
    </section>
  );
}
