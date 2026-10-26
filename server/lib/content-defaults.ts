// Conteúdo inicial editável da landing page. Nada aqui é fixo: tudo pode ser alterado em "Editar Site".
// Imagens começam vazias de propósito — o site usa fundos gráficos até o administrador enviar as fotos reais.

export const DEFAULT_CONTENT = {
  brand: {
    name: 'Escossio',
    tagline: 'Barbearia premium',
    logoUrl: '',
    accent: '#e3132c',
    accentSoft: '#8c0b1a',
  },
  seo: {
    title: 'Escossio — Barbearia premium | Corte, barba e sobrancelha',
    description:
      'Barbearia premium com corte, barba e sobrancelha. Agende online em poucos cliques e conheça nossa Barber Shop e loja de acessórios.',
    keywords: 'barbearia, corte masculino, barba, sobrancelha, agendamento online',
    ogImage: '',
  },
  hero: {
    eyebrow: 'Barbearia premium',
    title: 'Corte de respeito.\nEstilo que fala por você.',
    description:
      'Técnica, precisão e atendimento sem pressa. Reserve seu horário online e chegue só para ficar no ponto.',
    bgImage: '',
    bgVideo: '',
    primaryLabel: 'Agendar agora',
    primaryHref: '/agendar',
    secondaryLabel: 'Conheça nossos serviços',
    secondaryHref: '/#servicos',
  },
  about: {
    eyebrow: 'Conheça nossa barbearia',
    title: 'Mais que um corte: uma experiência',
    history:
      'Escreva aqui a história da barbearia: como começou, o que inspira o trabalho e o que o cliente encontra ao sentar na cadeira.',
    experience:
      'Descreva como é o atendimento: tempo dedicado a cada cliente, cuidados com higiene, bebidas, ambiente e música.',
    differentials: [
      { title: 'Precisão no acabamento', text: 'Navalha, máquina e tesoura no ponto certo para cada estilo.' },
      { title: 'Horário respeitado', text: 'Agenda online com horários reais — sem fila e sem espera.' },
      { title: 'Ambiente exclusivo', text: 'Um espaço pensado para você relaxar enquanto cuidamos do visual.' },
    ],
    photos: [] as string[],
  },
  sections: {
    teamTitle: 'Quem cuida do seu estilo',
    servicesEyebrow: 'Serviços e planos',
    servicesTitle: 'Escolha o seu ritual',
    servicesSubtitle: 'Valores e durações atualizados em tempo real.',
    bookingEyebrow: 'Agendamento online',
    bookingTitle: 'Reserve seu horário',
    bookingSubtitle: 'Escolha o serviço, o dia e o horário. Só mostramos horários realmente disponíveis.',
    galleryEyebrow: 'Galeria',
    galleryTitle: 'Trabalhos, ambiente e bastidores',
    barberEyebrow: 'Barber Shop',
    barberTitle: 'Equipamento de quem leva a profissão a sério',
    barberSubtitle: 'Máquinas, tesouras, navalhas e cosméticos profissionais para barbeiros.',
    barberBanner: '',
    shopEyebrow: 'Shop',
    shopTitle: 'Estilo além da cadeira',
    shopSubtitle: 'Roupas, cordões, relógios e acessórios selecionados pela casa.',
    shopBanner: '',
    locationEyebrow: 'Localização',
    locationTitle: 'Venha nos visitar',
    contactEyebrow: 'Contato',
    contactTitle: 'Fale com a gente',
  },
  location: {
    street: 'Rua Exemplo, 123',
    neighborhood: 'Centro',
    city: 'Sua cidade',
    state: 'UF',
    zip: '00000-000',
    reference: 'Informe um ponto de referência',
    mapsEmbedUrl: '',
    mapsLink: '',
  },
  contact: {
    phone: '',
    whatsapp: '',
    whatsappMessage:
      'Olá! Conheci a barbearia pelo site e gostaria de mais informações sobre os serviços e agendamentos.',
    instagramUser: '',
    instagramUrl: '',
    email: '',
  },
  footer: {
    text: 'Barbearia premium. Corte, barba e estilo com hora marcada.',
    copyright: 'Todos os direitos reservados.',
  },
  animations: {
    introEnabled: true,
    introLogoUrl: '',
    introPhrase: 'A arte do corte perfeito',
    introDurationMs: 2600,
    introFrequency: 'session' as 'session' | 'always',
    sectionAnimations: true,
    parallax: true,
    intensity: 'moderada' as 'suave' | 'moderada' | 'cinematografica',
    hoverEffects: true,
    glowColor: '#ff2a3d',
  },
};

export type SiteContent = typeof DEFAULT_CONTENT;
export type ContentKey = keyof SiteContent;
export const CONTENT_KEYS = Object.keys(DEFAULT_CONTENT) as ContentKey[];

export const DEFAULT_SETTINGS = {
  business: {
    timezone: 'America/Sao_Paulo',
    currency: 'BRL',
    cancellationPolicy:
      'Cancelamentos e reagendamentos devem ser feitos com pelo menos 2 horas de antecedência pelo WhatsApp.',
    servicePolicy: 'Tolerância de 10 minutos de atraso. Após esse prazo o horário pode ser remarcado.',
    notifyEmail: '',
    notifyOnBooking: false,
    notifyOnOrder: false,
  },
  booking: {
    windowDays: 30,
    minNoticeMin: 60,
    suspended: false,
    suspendedMessage: 'No momento não estamos aceitando novos agendamentos online.',
    autoConfirm: false,
  },
  store: {
    pickupEnabled: true,
    deliveryEnabled: false,
    deliveryFeeCents: 0,
    freeShippingAboveCents: 0,
    deliveryNote: 'Entrega apenas na cidade.',
    whatsappSalesEnabled: true,
    payInStoreEnabled: true,
    onlinePaymentEnabled: true,
  },
  finance: {
    openingBalanceCents: 0,
  },
};
