import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SectionsPage, type SectionSpec } from '../SectionEditor';
import { PageHeader, Tabs } from '../ui';

const URL_HINT = 'Use /agendar, /#servicos, /shop… ou um link completo https://';

const GROUPS: Record<string, { label: string; specs: SectionSpec[] }> = {
  identidade: {
    label: 'Identidade',
    specs: [{
      key: 'brand', title: 'Marca e cores', description: 'Logotipo, nome e cores aplicados em todo o site (cabeçalho, rodapé, abertura e botões).',
      fields: [
        { key: 'name', label: 'Nome da barbearia', type: 'text' },
        { key: 'tagline', label: 'Frase curta', type: 'text' },
        { key: 'logoUrl', label: 'Logotipo', type: 'image', hint: 'Preferencialmente PNG com fundo transparente.' },
        { key: 'accent', label: 'Cor de destaque', type: 'color', hint: 'Botões, linhas e detalhes.' },
        { key: 'accentSoft', label: 'Cor de destaque (tom escuro)', type: 'color', hint: 'Usada nos degradês dos botões.' },
      ],
    }],
  },
  banner: {
    label: 'Banner principal',
    specs: [{
      key: 'hero', title: 'Banner principal', description: 'Primeira tela do site. Quebre o título em linhas com Enter.',
      fields: [
        { key: 'eyebrow', label: 'Chamada acima do título', type: 'text' },
        { key: 'title', label: 'Título (frase de apresentação)', type: 'textarea' },
        { key: 'description', label: 'Descrição curta', type: 'textarea' },
        { key: 'bgImage', label: 'Imagem de fundo', type: 'image', hint: 'Também usada como capa do vídeo.' },
        { key: 'bgVideo', label: 'Vídeo de fundo (opcional, sem áudio)', type: 'video', hint: 'MP4 leve (até ~10 MB recomendado). Reproduz sem som.' },
        { key: 'primaryLabel', label: 'Botão principal — texto', type: 'text' },
        { key: 'primaryHref', label: 'Botão principal — destino', type: 'url', hint: URL_HINT },
        { key: 'secondaryLabel', label: 'Botão secundário — texto', type: 'text' },
        { key: 'secondaryHref', label: 'Botão secundário — destino', type: 'url', hint: URL_HINT },
      ],
    }],
  },
  sobre: {
    label: 'Sobre',
    specs: [{
      key: 'about', title: 'Seção sobre a barbearia',
      fields: [
        { key: 'eyebrow', label: 'Chamada', type: 'text' },
        { key: 'title', label: 'Título', type: 'text' },
        { key: 'history', label: 'História da barbearia', type: 'textarea' },
        { key: 'experience', label: 'Atendimento e experiência', type: 'textarea' },
        { key: 'differentials', label: 'Diferenciais', type: 'pairs' },
        { key: 'photos', label: 'Fotos do ambiente (até 4 exibidas)', type: 'images' },
      ],
    }],
  },
  secoes: {
    label: 'Títulos das seções',
    specs: [{
      key: 'sections', title: 'Títulos e textos das seções', description: 'Os profissionais exibidos na Equipe são gerenciados em Profissionais; serviços e preços em Serviços.',
      fields: [
        { key: 'teamTitle', label: 'Equipe — título', type: 'text' },
        { key: 'servicesEyebrow', label: 'Serviços — chamada', type: 'text' },
        { key: 'servicesTitle', label: 'Serviços — título', type: 'text' },
        { key: 'servicesSubtitle', label: 'Serviços — subtítulo', type: 'text', wide: true },
        { key: 'bookingEyebrow', label: 'Agendamento — chamada', type: 'text' },
        { key: 'bookingTitle', label: 'Agendamento — título', type: 'text' },
        { key: 'bookingSubtitle', label: 'Agendamento — subtítulo', type: 'text', wide: true },
        { key: 'galleryEyebrow', label: 'Galeria — chamada', type: 'text' },
        { key: 'galleryTitle', label: 'Galeria — título', type: 'text' },
        { key: 'barberEyebrow', label: 'Barber Shop — chamada', type: 'text' },
        { key: 'barberTitle', label: 'Barber Shop — título', type: 'text' },
        { key: 'barberSubtitle', label: 'Barber Shop — subtítulo', type: 'text', wide: true },
        { key: 'barberBanner', label: 'Barber Shop — banner', type: 'image' },
        { key: 'shopBanner', label: 'Shop — banner', type: 'image' },
        { key: 'shopEyebrow', label: 'Shop — chamada', type: 'text' },
        { key: 'shopTitle', label: 'Shop — título', type: 'text' },
        { key: 'shopSubtitle', label: 'Shop — subtítulo', type: 'text', wide: true },
        { key: 'locationEyebrow', label: 'Localização — chamada', type: 'text' },
        { key: 'locationTitle', label: 'Localização — título', type: 'text' },
        { key: 'contactEyebrow', label: 'Contato — chamada', type: 'text' },
        { key: 'contactTitle', label: 'Contato — título', type: 'text' },
      ],
    }],
  },
  local: {
    label: 'Localização',
    specs: [{
      key: 'location', title: 'Endereço e mapa',
      description: 'No Google Maps: Compartilhar → Incorporar um mapa → copie o código HTML e cole no campo do mapa (aceitamos o código <iframe> inteiro).',
      fields: [
        { key: 'street', label: 'Rua e número', type: 'text' },
        { key: 'neighborhood', label: 'Bairro', type: 'text' },
        { key: 'city', label: 'Cidade', type: 'text' },
        { key: 'state', label: 'UF', type: 'text' },
        { key: 'zip', label: 'CEP', type: 'text' },
        { key: 'reference', label: 'Ponto de referência', type: 'text' },
        { key: 'mapsEmbedUrl', label: 'Mapa incorporado (Google Maps)', type: 'url', wide: true, placeholder: 'https://www.google.com/maps/embed?pb=...' },
        { key: 'mapsLink', label: 'Link "Como chegar" (opcional)', type: 'url', wide: true, hint: 'Se vazio, a rota é gerada a partir do endereço.' },
      ],
    }],
  },
  contato: {
    label: 'Contato e redes',
    specs: [{
      key: 'contact', title: 'Instagram, WhatsApp e contato',
      fields: [
        { key: 'whatsapp', label: 'WhatsApp (com DDD)', type: 'text', placeholder: '(11) 99999-9999' },
        { key: 'phone', label: 'Telefone de contato', type: 'text' },
        { key: 'whatsappMessage', label: 'Mensagem inicial automática do WhatsApp', type: 'textarea' },
        { key: 'instagramUser', label: 'Instagram — usuário', type: 'text', placeholder: '@escossio' },
        { key: 'instagramUrl', label: 'Instagram — link do perfil', type: 'url', placeholder: 'https://instagram.com/...' },
        { key: 'email', label: 'E-mail', type: 'text' },
      ],
    }],
  },
  rodape: {
    label: 'Rodapé e SEO',
    specs: [
      { key: 'footer', title: 'Rodapé', fields: [{ key: 'text', label: 'Texto do rodapé', type: 'textarea' }, { key: 'copyright', label: 'Direitos autorais', type: 'text' }] },
      {
        key: 'seo', title: 'SEO e compartilhamento', description: 'Título e descrição usados pelo Google e nas prévias de links (WhatsApp, Instagram, Facebook).',
        fields: [
          { key: 'title', label: 'Título da página (até ~60 caracteres)', type: 'text', wide: true },
          { key: 'description', label: 'Descrição (até ~160 caracteres)', type: 'textarea' },
          { key: 'keywords', label: 'Palavras-chave', type: 'text', wide: true },
          { key: 'ogImage', label: 'Imagem de compartilhamento (1200×630)', type: 'image' },
        ],
      },
    ],
  },
};

export default function SiteEditor() {
  const [tab, setTab] = useState('identidade');
  return (
    <>
      <PageHeader title="Editar Site" subtitle="Altere o conteúdo público sem programação: salve o rascunho, pré-visualize e publique." />
      <Tabs tabs={Object.entries(GROUPS).map(([key, g]) => ({ key, label: g.label }))} value={tab} onChange={setTab} />
      <p className="mb-4 text-xs text-smoke">
        Serviços e preços: <Link className="text-accent" to="/admin/servicos">Serviços</Link> · Fotos e vídeos: <Link className="text-accent" to="/admin/galeria">Galeria</Link> · Abertura e efeitos: <Link className="text-accent" to="/admin/animacoes">Animações</Link> · Equipe: <Link className="text-accent" to="/admin/profissionais">Profissionais</Link>
      </p>
      <SectionsPage key={tab} specs={GROUPS[tab].specs} />
    </>
  );
}
